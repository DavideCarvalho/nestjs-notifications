// SQL behind sending to many recipients and reading an inbox, per store adapter, on Postgres.
// Usage: PG_URL=postgres://user:pw@host:port/db [BENCH_ROOT=/other/checkout] node bench/stores.mjs
// Use a throwaway server: every adapter gets a new database, and none is removed afterwards.
// Nothing is delivered to a provider: the only channel is the database one.
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { env } from 'node:process';
import { dep, pkg, report } from './lib.mjs';

if (!env.PG_URL) throw new Error('PG_URL is required (a throwaway Postgres server)');
const ROWS = 200_000; // 5,000 per user, 1,000 of them unread
const RECIPIENTS = 1_000;

dep('reflect-metadata', 'database');
const core = await pkg('core');
const { DatabaseChannel, NotificationsQueryService } = await pkg('database');
const pg = dep('pg', 'database-typeorm');
const { Logger } = dep('@nestjs/common', 'database');
Logger.overrideLogger(false);

let log = [];
let counting = false;
const watched = new WeakSet();
function watch(module) {
  const prototype = module.Client.prototype;
  if (watched.has(prototype)) return;
  watched.add(prototype);
  const query = prototype.query;
  prototype.query = function (...args) {
    const text = typeof args[0] === 'string' ? args[0] : args[0]?.text;
    if (counting && text) {
      const values = args[0]?.values ?? (Array.isArray(args[1]) ? args[1] : []);
      log.push({ text, values });
    }
    return query.apply(this, args);
  };
}

/** Pages and rows of the logged SELECTs, from EXPLAIN ANALYZE. */
async function explain(admin, entries) {
  let pages = 0;
  let rows = 0;
  for (const { text, values } of entries) {
    if (!/^\s*select/i.test(text)) continue;
    const result = await admin.query({
      text: `explain (analyze, buffers, format json) ${text}`,
      values: text.includes('$1') ? values : [],
    });
    const plan = result.rows[0]['QUERY PLAN'][0].Plan;
    pages += plan['Shared Hit Blocks'] + plan['Shared Read Blocks'];
    rows += plan['Actual Rows'];
  }
  return { pages, rows };
}

async function seed(admin, camel) {
  const c = (snake, name) => (camel ? `"${name}"` : snake);
  await admin.query(`insert into notifications (id, type, ${c('notifiable_type', 'notifiableType')},
      ${c('notifiable_id', 'notifiableId')}, ${c('tenant_id', 'tenantId')}, data,
      ${c('read_at', 'readAt')}, ${c('created_at', 'createdAt')}, ${c('updated_at', 'updatedAt')})
    select md5(i::text), 'InvoicePaid', 'User', (i % 40)::text,
      case i % 3 when 0 then 'acme' when 1 then 'globex' end,
      jsonb_build_object('text', repeat('x', 200)), case when i % 200 = i % 40 then null else now() end,
      now() - (i || ' seconds')::interval, now()
    from generate_series(1, ${ROWS}) i`);
  await admin.query('vacuum analyze notifications');
}

const adapters = {
  async typeorm(url) {
    watch(pg);
    const { TypeOrmNotificationStore, NotificationEntity } = await pkg('database-typeorm');
    const { DataSource } = dep('typeorm', 'database-typeorm');
    const source = new DataSource({ type: 'postgres', url, entities: [NotificationEntity] });
    await source.initialize();
    const store = new TypeOrmNotificationStore(source.getRepository(NotificationEntity));
    return { store, camel: true, close: () => source.destroy() };
  },
  async 'mikro-orm'(url) {
    const { MikroOrmNotificationStore, NotificationEntity } = await pkg('database-mikro-orm');
    watch(createRequire(dep.path('@mikro-orm/postgresql', 'database-mikro-orm'))('pg'));
    const { MikroORM } = dep('@mikro-orm/postgresql', 'database-mikro-orm');
    const orm = await MikroORM.init({
      clientUrl: url,
      entities: [NotificationEntity],
      allowGlobalContext: true,
    });
    return { store: new MikroOrmNotificationStore(orm.em), close: () => orm.close(true) };
  },
  async drizzle(url) {
    const { DrizzleNotificationStore } = await pkg('database-drizzle');
    const driver = dep('pg', 'database-drizzle');
    watch(driver);
    const { drizzle } = dep('drizzle-orm/node-postgres', 'database-drizzle');
    const pool = new driver.Pool({ connectionString: url, max: 10 });
    return { store: new DrizzleNotificationStore(drizzle(pool)), close: () => pool.end() };
  },
};

class InvoicePaid {
  via() {
    return ['database'];
  }
  toArray() {
    return { text: 'x'.repeat(200) };
  }
}
const recipients = Array.from({ length: RECIPIENTS }, (_, i) => ({
  toNotifiableRef: () => ({ type: 'Member', id: String(i) }),
}));

const table = [];
const server = new pg.Pool({ connectionString: env.PG_URL, max: 1 });
for (const [adapter, open] of Object.entries(adapters)) {
  const name = `bench_${randomBytes(5).toString('hex')}`;
  await server.query(`create database ${name}`);
  const url = new URL(env.PG_URL);
  url.pathname = `/${name}`;
  const admin = new pg.Pool({ connectionString: url.href, max: 1 });
  const { store, camel, close } = await open(url.href);
  await store.ensureSchema();
  await seed(admin, camel);

  const registry = new core.ChannelRegistry();
  registry.register(new DatabaseChannel(store));
  const runner = new core.ChannelRunner(registry, { emit() {} }, { get() {} }, {});
  const service = new core.NotificationService(
    runner,
    { async dispatch() {} },
    new core.DispatchGuards({}),
  );
  const inbox = new NotificationsQueryService(store);
  const tenant = {
    tenancy: () => ({ enabled: true, nullRows: 'shared' }),
    tenantFilter: () => ({ mode: 'tenant', tenant: { id: 'acme', kind: 'org' } }),
  };
  const shared = new NotificationsQueryService(store, undefined, tenant, { nullRows: 'shared' });
  const user = { type: 'User', id: '7' };
  let next = 0;
  const operations = {
    [`sendNow to ${RECIPIENTS} recipients`]: () => service.sendNow(recipients, new InvoicePaid()),
    'sendNow to one recipient': () => service.sendNow(recipients[0], new InvoicePaid()),
    'unread count, 1,000 unread of 5,000': () => inbox.unreadCount(user),
    'inbox page of 20': () => inbox.paginate(user, { size: 20 }),
    'inbox page of 20, tenant + shared rows': () => shared.paginate(user, { size: 20 }),
    'unread count, tenant + shared rows': () => shared.unreadCount(user),
    'mark one read': () => store.markAsRead(ids[next++ % ids.length]),
  };
  const ids = (await store.getUnread('User', '9')).map((row) => row.id);
  for (const [operation, run] of Object.entries(operations)) {
    await run();
    log = [];
    counting = true;
    await run();
    counting = false;
    const statements = log.length;
    const { pages, rows } = await explain(admin, log);
    const ms = [];
    for (let i = 0; i < (operation.includes(`${RECIPIENTS}`) ? 3 : 15); i += 1) {
      const start = performance.now();
      await run();
      ms.push(performance.now() - start);
    }
    table.push({ adapter, operation, statements, rows, pages, ms });
  }
  await close();
  await admin.end();
}
await server.end();
report(table);

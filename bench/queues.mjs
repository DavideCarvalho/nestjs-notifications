// The Redis dispatcher and worker, the SSE backplane, on a real Redis. Counts come from
// `INFO commandstats` (commands Redis ran) and from the client (round trips awaited one by one).
// Usage: REDIS_URL=redis://127.0.0.1:6379 [BENCH_ROOT=/other/checkout] node bench/queues.mjs
// Use a throwaway Redis: its statistics are reset, and keys starting with `bench:` are left there.
import { env } from 'node:process';
import { dep, pkg, report } from './lib.mjs';

if (!env.REDIS_URL) throw new Error('REDIS_URL is required (a throwaway Redis)');
dep('reflect-metadata', 'redis');
const core = await pkg('core');
const { RedisNotificationDispatcher, RedisNotificationWorker } = await pkg('redis');
const { SseHub, RedisSseBackplane } = await pkg('sse');
const { Redis } = dep('ioredis', 'redis');
const { Logger } = dep('@nestjs/common', 'redis');
Logger.overrideLogger(false);

const JOBS = 1_000;
const redis = new Redis(env.REDIS_URL);

async function commands() {
  const info = await redis.info('commandstats');
  const counts = {};
  for (const [, name, calls] of info.matchAll(/cmdstat_(\w+):calls=(\d+)/g)) {
    if (!['info', 'config|resetstat', 'config'].includes(name)) counts[name] = Number(calls);
  }
  return counts;
}

/** Runs `run` 5 times; reports commands of the last run, and time and CPU of each. */
async function measure(operation, setup, run) {
  const ms = [];
  const cpu = [];
  let counts;
  for (let i = 0; i < 5; i += 1) {
    const state = await setup?.();
    await redis.config('RESETSTAT');
    const used = process.cpuUsage();
    const start = performance.now();
    await run(state);
    ms.push(performance.now() - start);
    const { user, system } = process.cpuUsage(used);
    cpu.push((user + system) / 1000);
    counts = await commands();
  }
  const list = Object.entries(counts)
    .filter(([name]) => /push|zadd|zrem|zrange|eval|publish/.test(name))
    .map(([name, count]) => `${count} ${name}`)
    .join(', ');
  return { operation, 'redis commands': list || '0', ms, 'cpu ms': cpu };
}

class InvoicePaid {
  via() {
    return ['mail'];
  }
}
const options = { connection: env.REDIS_URL, key: 'bench:jobs', scheduledKey: 'bench:scheduled' };
const serializer = new core.NotificationSerializer({ notifications: [InvoicePaid] });
const dispatcher = new RedisNotificationDispatcher(redis, serializer, options);
const runner = new core.ChannelRunner(new core.ChannelRegistry(), { emit() {} }, { get() {} }, {});
const service = new core.NotificationService(runner, dispatcher, new core.DispatchGuards({}));
const recipients = Array.from({ length: JOBS }, (_, i) => ({
  toNotifiableRef: () => ({ type: 'User', id: String(i) }),
}));
const table = [];

table.push(
  await measure(`sendAsync to ${JOBS} recipients`, undefined, () =>
    service.sendAsync(recipients, new InvoicePaid()),
  ),
);

const worker = new RedisNotificationWorker(serializer, runner, options);
table.push(
  await measure(
    `promote ${JOBS} due jobs`,
    async () => {
      const members = recipients.flatMap((_, i) => [i + 1, JSON.stringify({ i })]);
      await redis.zadd(options.scheduledKey, ...members);
    },
    () => worker.promoteDue(redis),
  ),
);

// 5,000 messages reach a node where 1% of the users are connected.
const publisher = new Redis(env.REDIS_URL);
const subscriber = new Redis(env.REDIS_URL);
const hub = new SseHub(new RedisSseBackplane({ publisher, subscriber, channel: 'bench:sse' }));
await hub.onModuleInit();
let received = 0;
for (let i = 0; i < 50; i += 1) hub.stream(`user-${i * 100}`).subscribe(() => received++);
const data = {
  title: 'Invoice',
  lines: Array.from({ length: 40 }, (_, i) => ({ i, text: 'line' })),
};
const raw = Array.from({ length: 5_000 }, (_, i) =>
  JSON.stringify({ key: `user-${i}`, message: { data, event: 'notification' } }),
);
table.push(
  await measure('SSE node: 5,000 messages, 1% for its users', undefined, async () => {
    received = 0;
    for (let round = 0; round < 10; round += 1) {
      for (const message of raw) subscriber.emit('message', 'bench:sse', message);
    }
    if (received !== 500) throw new Error(`expected 500 deliveries, got ${received}`);
  }),
);

await hub.onModuleDestroy();
await redis.quit();
report(table);

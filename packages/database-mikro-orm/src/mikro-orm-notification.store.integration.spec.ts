import 'reflect-metadata';
import { MikroORM } from '@mikro-orm/core';
import { SqliteDriver } from '@mikro-orm/sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MikroOrmNotificationStore } from './mikro-orm-notification.store';
import { NotificationEntity } from './notification.entity';

describe('MikroOrmNotificationStore (integration, sqlite)', () => {
  let orm: MikroORM;
  let store: MikroOrmNotificationStore;

  beforeAll(async () => {
    orm = await MikroORM.init({
      driver: SqliteDriver,
      dbName: ':memory:',
      entities: [NotificationEntity],
    });
    await orm.schema.refresh();
    store = new MikroOrmNotificationStore(orm.em);
  });

  afterAll(async () => {
    await orm.close(true);
  });

  it('still reports inserts to a subscriber of the app', async () => {
    const seen: string[] = [];
    const watched = await MikroORM.init({
      driver: SqliteDriver,
      dbName: ':memory:',
      entities: [NotificationEntity],
      subscribers: [
        {
          getSubscribedEntities: () => [NotificationEntity],
          beforeCreate: async ({ entity }: { entity: object }) => {
            (entity as NotificationEntity).data = { n: 2 };
          },
          afterCreate: async ({ entity }: { entity: object }) => {
            seen.push((entity as NotificationEntity).type);
          },
        },
      ],
    });
    try {
      await watched.schema.refresh();
      const observed = new MikroOrmNotificationStore(watched.em);
      const input = { notifiableType: 'User', notifiableId: '1', data: { n: 1 } };
      const one = await observed.save({ ...input, type: 'one' });
      const at = new Date();
      const more = await observed.insertMany(
        ['two', 'three'].map((type) => ({
          ...input,
          type,
          id: type,
          createdAt: at,
          updatedAt: at,
        })),
      );
      expect(seen).toEqual(['one', 'two', 'three']);
      // What is returned is what was stored, the subscriber's change included.
      expect([one, ...more].map((row) => row.data)).toEqual([{ n: 2 }, { n: 2 }, { n: 2 }]);
      expect((await observed.findById('two'))?.data).toEqual({ n: 2 });
      expect(await observed.countUnread('User', '1')).toBe(3);
    } finally {
      await watched.close(true);
    }
  });

  it('runs the full lifecycle against a real database', async () => {
    // save (in order; createdAt drives DESC ordering)
    const a = await store.save({
      type: 'A',
      notifiableType: 'User',
      notifiableId: '42',
      data: { n: 1 },
    });
    await delay();
    const b = await store.save({
      type: 'B',
      notifiableType: 'User',
      notifiableId: '42',
      data: { n: 2 },
    });
    await delay();
    const c = await store.save({
      type: 'C',
      notifiableType: 'User',
      notifiableId: '42',
      data: { n: 3 },
    });
    // A row for a different notifiable, to prove scoping.
    await store.save({
      type: 'X',
      notifiableType: 'User',
      notifiableId: '99',
      data: { n: 9 },
    });

    expect(a.id).toEqual(expect.any(String));
    expect(a.readAt).toBeNull();
    expect(a.createdAt).toBeInstanceOf(Date);

    // getForNotifiable — scoped + newest-first
    const all = await store.getForNotifiable('User', '42');
    expect(all.map((r) => r.type)).toEqual(['C', 'B', 'A']);
    expect(all.every((r) => r.notifiableId === '42')).toBe(true);
    // payload round-trips through JSON column
    expect(all.find((r) => r.id === b.id)?.data).toEqual({ n: 2 });

    // getUnread — all unread initially
    expect((await store.getUnread('User', '42')).map((r) => r.type)).toEqual(['C', 'B', 'A']);

    // markAsRead — single row
    await store.markAsRead(b.id);
    const afterRead = await store.getForNotifiable('User', '42');
    expect(afterRead.find((r) => r.id === b.id)?.readAt).toBeInstanceOf(Date);
    expect((await store.getUnread('User', '42')).map((r) => r.type)).toEqual(['C', 'A']);

    // markAllAsRead — clears the rest for this notifiable only
    await store.markAllAsRead('User', '42');
    expect(await store.getUnread('User', '42')).toHaveLength(0);
    expect(await store.getUnread('User', '99')).toHaveLength(1);

    // delete — removes one row
    await store.delete(c.id);
    const afterDelete = await store.getForNotifiable('User', '42');
    expect(afterDelete.map((r) => r.type)).toEqual(['B', 'A']);
  });

  it('scopes reads by tenant when a tenantId is provided', async () => {
    const t1 = await store.save({
      type: 'T1',
      notifiableType: 'User',
      notifiableId: 'tenant-user',
      tenantId: 'tenant-1',
      data: { n: 1 },
    });
    await store.save({
      type: 'T2',
      notifiableType: 'User',
      notifiableId: 'tenant-user',
      tenantId: 'tenant-2',
      data: { n: 2 },
    });

    // tenantId persists round-trip
    expect(t1.tenantId).toBe('tenant-1');

    // filtering by tenant-1 returns only its row
    const forTenant1 = await store.getForNotifiable('User', 'tenant-user', 'tenant-1');
    expect(forTenant1.map((r) => r.type)).toEqual(['T1']);

    // reading another tenant returns nothing
    expect(await store.getForNotifiable('User', 'tenant-user', 'nope')).toHaveLength(0);

    // unfiltered read returns both tenants' rows
    const unscoped = await store.getForNotifiable('User', 'tenant-user');
    expect(unscoped.map((r) => r.type).sort()).toEqual(['T1', 'T2']);

    // getUnread + markAllAsRead respect the tenant filter
    expect((await store.getUnread('User', 'tenant-user', 'tenant-1')).map((r) => r.type)).toEqual([
      'T1',
    ]);
    await store.markAllAsRead('User', 'tenant-user', 'tenant-1');
    expect(await store.getUnread('User', 'tenant-user', 'tenant-1')).toHaveLength(0);
    expect(await store.getUnread('User', 'tenant-user', 'tenant-2')).toHaveLength(1);
  });

  it('paginateForNotifiable() returns a single page with the total via limit/offset', async () => {
    for (let i = 0; i < 5; i++) {
      await store.save({
        type: `P${i}`,
        notifiableType: 'User',
        notifiableId: 'paged-user',
        data: { n: i },
      });
      await delay();
    }

    const page1 = await store.paginateForNotifiable('User', 'paged-user', { limit: 2, offset: 0 });
    expect(page1.total).toBe(5);
    expect(page1.items).toHaveLength(2);
    expect(page1.items.map((r) => r.type)).toEqual(['P4', 'P3']);

    const page3 = await store.paginateForNotifiable('User', 'paged-user', { limit: 2, offset: 4 });
    expect(page3.total).toBe(5);
    expect(page3.items.map((r) => r.type)).toEqual(['P0']);
  });
});

function delay(ms = 5): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

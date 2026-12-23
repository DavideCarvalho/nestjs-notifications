import { DatabaseChannel } from '@dudousxd/nestjs-notifications-database';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaNotificationClientLike } from './prisma-client';
import { PrismaNotificationStore } from './prisma-notification.store';

function makeClient() {
  const notification = {
    create: vi.fn(async (args: { data: any }) => ({
      ...args.data,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    })),
    createMany: vi.fn(async (args: { data: any[] }) => ({ count: args.data.length })),
    update: vi.fn(async () => ({})),
    updateMany: vi.fn(async () => ({ count: 0 })),
    findMany: vi.fn(async () => [] as any[]),
    count: vi.fn(async () => 0),
    delete: vi.fn(async () => ({})),
    deleteMany: vi.fn(async () => ({ count: 0 })),
  };
  return { client: { notification }, notification };
}

const owner = { notifiableType: 'User', notifiableId: '42' };

describe('PrismaNotificationStore', () => {
  it('save() returns a full StoredNotification', async () => {
    const { client, notification } = makeClient();
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    const result = await store.save({
      type: 'InvoicePaid',
      notifiableType: 'User',
      notifiableId: '42',
      data: { amount: 100 },
    });

    expect(notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'InvoicePaid', readAt: null, tenantId: null }),
    });
    expect(result.id).toEqual(expect.any(String));
    expect(result.type).toBe('InvoicePaid');
    expect(result.notifiableType).toBe('User');
    expect(result.notifiableId).toBe('42');
    expect(result.data).toEqual({ amount: 100 });
    expect(result.readAt).toBeNull();
    expect(result.createdAt).toBeInstanceOf(Date);
    expect(result.updatedAt).toBeInstanceOf(Date);
  });

  it('save() passes a provided tenantId through to the create data', async () => {
    const { client, notification } = makeClient();
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    const result = await store.save({
      type: 'InvoicePaid',
      notifiableType: 'User',
      notifiableId: '42',
      tenantId: 'tenant-1',
      data: { amount: 100 },
    });

    expect(notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenantId: 'tenant-1' }),
    });
    expect(result.tenantId).toBe('tenant-1');
  });

  describe('insertMany()', () => {
    const at = new Date('2026-03-01T10:00:00.123Z');
    const row = (id: string) => ({
      id,
      type: 'InvoicePaid',
      notifiableType: 'User',
      notifiableId: id,
      data: { amount: 100 },
      createdAt: at,
      updatedAt: at,
    });
    const setup = () => {
      const made = makeClient();
      const store = new PrismaNotificationStore(
        made.client as unknown as PrismaNotificationClientLike,
      );
      return { ...made, store };
    };

    it('writes every row in one createMany, captured columns only where given', async () => {
      const { store, notification } = setup();
      const stored = await store.insertMany?.([
        { ...row('1'), tenantId: 'acme', causerType: 'Admin', causerId: '9', traceId: null },
        row('2'),
      ]);

      expect(notification.create).not.toHaveBeenCalled();
      // toStrictEqual: a model without the captured columns must not be sent those keys at all.
      expect(notification.createMany.mock.calls).toStrictEqual([
        [
          {
            data: [
              {
                ...row('1'),
                tenantId: 'acme',
                causerType: 'Admin',
                causerId: '9',
                traceId: null,
                readAt: null,
              },
              { ...row('2'), tenantId: null, readAt: null },
            ],
          },
        ],
      ]);
      expect(stored).toEqual([
        {
          ...row('1'),
          tenantId: 'acme',
          causerType: 'Admin',
          causerId: '9',
          traceId: null,
          readAt: null,
          dismissedAt: null,
        },
        {
          ...row('2'),
          tenantId: null,
          causerType: null,
          causerId: null,
          traceId: null,
          readAt: null,
          dismissedAt: null,
        },
      ]);
    });

    it('rejects with the database error, without retrying or falling back', async () => {
      const { store, notification } = setup();
      notification.createMany.mockRejectedValueOnce(new Error('unique constraint'));
      await expect(store.insertMany?.([row('1'), row('2')])).rejects.toThrow('unique constraint');
      expect(notification.createMany).toHaveBeenCalledTimes(1);
      expect(notification.create).not.toHaveBeenCalled();
    });

    it('is absent when the client has no createMany, so sends keep using save()', () => {
      const { client } = makeClient();
      const { createMany: _, ...notification } = client.notification;
      const store = new PrismaNotificationStore({
        notification,
      } as unknown as PrismaNotificationClientLike);
      expect(store.insertMany).toBeUndefined();
    });

    it.each(['a method', 'a class field'])(
      'leaves every row of a send to a save() a subclass has as %s',
      async (kind) => {
        const { client, notification } = makeClient();
        const saved: string[] = [];
        class Encrypting extends PrismaNotificationStore {
          override async save(input: Parameters<PrismaNotificationStore['save']>[0]) {
            saved.push(input.notifiableId);
            return super.save(input);
          }
        }
        const typed = client as unknown as PrismaNotificationClientLike;
        const store = new (kind === 'a method' ? Encrypting : PrismaNotificationStore)(typed);
        if (kind === 'a class field') {
          // What a class field does: an own property, set after the base constructor has run.
          const base = store.save.bind(store);
          store.save = async (input) => {
            saved.push(input.notifiableId);
            return base(input);
          };
        }
        const channel = new DatabaseChannel(store);
        const batch = {};
        await Promise.all(
          ['1', '2', '3'].map((id) =>
            channel.send(
              { toNotifiableRef: () => ({ type: 'User', id }) },
              { toArray: () => ({ n: id }) } as never,
              { batch },
            ),
          ),
        );
        expect(saved.sort()).toEqual(['1', '2', '3']);
        expect(notification.createMany).not.toHaveBeenCalled();
      },
    );

    it('fails only the refused recipient of a send, and never writes a landed row again', async () => {
      const { store, notification } = setup();
      const rows = new Map<string, any>();
      notification.findMany.mockImplementation((async (args: any) => {
        const found = rows.get(args.where.id);
        return found ? [found] : [];
      }) as never);
      let first = true;
      notification.createMany.mockImplementation(async ({ data }) => {
        if (first) {
          // One row lands, then the statement fails.
          first = false;
          rows.set(data[0].id, data[0]);
          throw new Error('batch failed');
        }
        if (data.some((r) => r.notifiableId === '3')) throw new Error('refused');
        for (const r of data) rows.set(r.id, r);
        return { count: data.length };
      });
      const channel = new DatabaseChannel(store);
      const batch = {};
      const results = await Promise.allSettled(
        ['1', '2', '3', '4'].map((id) =>
          channel.send(
            { toNotifiableRef: () => ({ type: 'User', id }) },
            { toArray: () => ({ n: id }) } as never,
            { batch },
          ),
        ),
      );
      expect(results.map((r) => r.status)).toEqual([
        'fulfilled',
        'fulfilled',
        'rejected',
        'fulfilled',
      ]);
      expect([...rows.values()].map((r) => r.notifiableId)).toEqual(['1', '2', '4']);
      // The batch, then one each for 2, 3 and 4: row 1 was found by id.
      expect(notification.createMany).toHaveBeenCalledTimes(4);
    });
  });

  it('reads one tenant with the rows of no tenant, or only those, in the query', async () => {
    const { client, notification } = makeClient();
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);
    const base = { notifiableType: 'User', notifiableId: '42' };

    await store.getForNotifiable('User', '42', { id: 'acme', orNull: true });
    await store.getUnread('User', '42', { id: null });

    expect(notification.findMany.mock.calls).toEqual([
      [
        {
          where: { ...base, OR: [{ tenantId: 'acme' }, { tenantId: null }] },
          orderBy: { createdAt: 'desc' },
        },
      ],
      [{ where: { ...base, tenantId: null, readAt: null }, orderBy: { createdAt: 'desc' } }],
    ]);
  });

  it('getUnread() adds the tenant filter when a tenantId is given', async () => {
    const { client, notification } = makeClient();
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    await store.getUnread('User', '42', 'tenant-1');

    expect(notification.findMany).toHaveBeenCalledWith({
      where: { notifiableType: 'User', notifiableId: '42', tenantId: 'tenant-1', readAt: null },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('countUnread() counts with readAt null and the tenant/type filters, without fetching rows', async () => {
    const { client, notification } = makeClient();
    notification.count.mockResolvedValueOnce(7);
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    expect(await store.countUnread('User', '42', 'tenant-1', ['A'])).toBe(7);

    expect(notification.count).toHaveBeenCalledWith({
      where: {
        notifiableType: 'User',
        notifiableId: '42',
        tenantId: 'tenant-1',
        type: { in: ['A'] },
        readAt: null,
      },
    });
    expect(notification.findMany).not.toHaveBeenCalled();
  });

  it('getUnread() queries with readAt null ordered by createdAt desc', async () => {
    const { client, notification } = makeClient();
    notification.findMany.mockResolvedValueOnce([
      {
        id: 'n1',
        type: 'InvoicePaid',
        notifiableType: 'User',
        notifiableId: '42',
        data: { amount: 100 },
        readAt: null,
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    const rows = await store.getUnread('User', '42');

    expect(notification.findMany).toHaveBeenCalledWith({
      where: { notifiableType: 'User', notifiableId: '42', readAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.readAt).toBeNull();
  });

  it('markAllAsRead() updates only unread rows for the notifiable', async () => {
    const { client, notification } = makeClient();
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    await store.markAllAsRead('User', '42');

    expect(notification.updateMany).toHaveBeenCalledWith({
      where: { notifiableType: 'User', notifiableId: '42', readAt: null },
      data: expect.objectContaining({ readAt: expect.any(Date) }),
    });
  });

  it('paginateForNotifiable() pushes skip/take down and returns total from count()', async () => {
    const { client, notification } = makeClient();
    notification.findMany.mockResolvedValueOnce([
      {
        id: 'n1',
        type: 'InvoicePaid',
        notifiableType: 'User',
        notifiableId: '42',
        data: {},
        readAt: null,
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    notification.count.mockResolvedValueOnce(57);
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    const result = await store.paginateForNotifiable('User', '42', {
      limit: 10,
      offset: 20,
      tenantId: 'tenant-1',
    });

    expect(notification.findMany).toHaveBeenCalledWith({
      where: { notifiableType: 'User', notifiableId: '42', tenantId: 'tenant-1' },
      orderBy: { createdAt: 'desc' },
      skip: 20,
      take: 10,
    });
    expect(notification.count).toHaveBeenCalledWith({
      where: { notifiableType: 'User', notifiableId: '42', tenantId: 'tenant-1' },
    });
    expect(result.total).toBe(57);
    expect(result.items).toHaveLength(1);
  });

  it('delete() deletes by id', async () => {
    const { client, notification } = makeClient();
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    await store.delete('abc');

    expect(notification.delete).toHaveBeenCalledWith({ where: { id: 'abc' } });
  });
});

/**
 * The ownership-scoped mutations. The Prisma adapter is outside the cross-store contract (see
 * `prisma-notification.store.contract.spec.ts`), so the query shape is asserted here instead —
 * what matters is that the notifiable is part of the `where`, not just the id.
 */
describe('PrismaNotificationStore ownership-scoped mutations', () => {
  it('deleteOwned() scopes the where clause to the owner and reports a hit', async () => {
    const { client, notification } = makeClient();
    notification.deleteMany.mockResolvedValueOnce({ count: 1 });
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    const deleted = await store.deleteOwned('n1', owner);

    expect(deleted).toBe(true);
    expect(notification.deleteMany).toHaveBeenCalledWith({
      where: { id: 'n1', notifiableType: 'User', notifiableId: '42' },
    });
  });

  it('deleteOwned() reports false when nothing matched', async () => {
    const { client, notification } = makeClient();
    notification.deleteMany.mockResolvedValueOnce({ count: 0 });
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    expect(await store.deleteOwned('someone-elses-id', owner)).toBe(false);
  });

  it('deleteOwned() includes the tenant in the where clause when scoped', async () => {
    const { client, notification } = makeClient();
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    await store.deleteOwned('n1', { ...owner, tenantId: 'acme' });

    expect(notification.deleteMany).toHaveBeenCalledWith({
      where: { id: 'n1', notifiableType: 'User', notifiableId: '42', tenantId: 'acme' },
    });
  });

  it('markAsReadOwned() scopes the where clause to the owner and reports a hit', async () => {
    const { client, notification } = makeClient();
    notification.updateMany.mockResolvedValueOnce({ count: 1 });
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    const marked = await store.markAsReadOwned('n1', owner);

    expect(marked).toBe(true);
    expect(notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'n1', notifiableType: 'User', notifiableId: '42' },
      data: expect.objectContaining({ readAt: expect.any(Date) }),
    });
  });

  it('markAsReadOwned() does not filter on readAt, so re-reading an already-read row succeeds', async () => {
    const { client, notification } = makeClient();
    notification.updateMany.mockResolvedValueOnce({ count: 1 });
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    await store.markAsReadOwned('n1', owner);

    expect(notification.updateMany.mock.calls[0]?.[0].where).not.toHaveProperty('readAt');
  });

  it('markAsReadOwned() reports false when nothing matched', async () => {
    const { client, notification } = makeClient();
    notification.updateMany.mockResolvedValueOnce({ count: 0 });
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    expect(await store.markAsReadOwned('someone-elses-id', owner)).toBe(false);
  });

  it('findById() returns the mapped row, or null when absent', async () => {
    const { client, notification } = makeClient();
    notification.findMany.mockResolvedValueOnce([
      {
        id: 'n1',
        type: 'InvoicePaid',
        notifiableType: 'User',
        notifiableId: '42',
        data: {},
        readAt: null,
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    const store = new PrismaNotificationStore(client as unknown as PrismaNotificationClientLike);

    const found = await store.findById('n1');

    expect(found?.id).toBe('n1');
    expect(notification.findMany).toHaveBeenCalledWith({ where: { id: 'n1' }, take: 1 });
    expect(await store.findById('missing')).toBeNull();
  });
});

describe('PrismaNotificationStore dismissals', () => {
  const build = (options?: { dismissals?: boolean }) => {
    const made = makeClient();
    const client = {
      notification: { ...made.notification, upsert: vi.fn(async (args: any) => args.update) },
    };
    const store = new PrismaNotificationStore(
      client as unknown as PrismaNotificationClientLike,
      options,
    );
    return { store, notification: client.notification };
  };

  it('never names dismissedAt while the option is off, so a model without it keeps working', async () => {
    const { store, notification } = build();
    expect(store.dismiss).toBeUndefined();

    await store.save({ type: 'A', notifiableType: 'User', notifiableId: '42', data: {} });
    await store.getForNotifiable('User', '42');
    await store.getUnread('User', '42');
    await store.countUnread('User', '42');
    await store.paginateForNotifiable('User', '42', { limit: 1, offset: 0 });
    await store.upsert({
      id: 'k',
      type: 'A',
      notifiableType: 'User',
      notifiableId: '42',
      data: {},
    });
    await store.prune({ before: new Date(), onlyRead: true });

    const calls = Object.values(notification).flatMap((method) => method.mock.calls);
    expect(calls.length).toBeGreaterThan(6);
    expect(JSON.stringify(calls)).not.toContain('dismissedAt');
  });

  it('with the option on, filters dismissed rows out and dismisses by owner', async () => {
    const { store, notification } = build({ dismissals: true });
    await store.getUnread('User', '42');
    expect(notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ...owner, dismissedAt: null, readAt: null } }),
    );

    notification.updateMany.mockResolvedValueOnce({ count: 1 });
    expect(await store.dismiss?.('n1', owner)).toBe(true);
    expect(notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'n1', ...owner },
      data: { dismissedAt: expect.any(Date) },
    });
  });

  it('upsert() leaves readAt out of the update when renotify is false', async () => {
    const { store, notification } = build();
    const input = { id: 'k', type: 'A', notifiableType: 'User', notifiableId: '42', data: {} };
    await store.upsert({ ...input, renotify: false });
    await store.upsert(input);
    const [quiet, loud] = notification.upsert.mock.calls.map(([args]) => args);
    expect(quiet.update).not.toHaveProperty('readAt');
    expect(quiet.create.readAt).toBeNull();
    expect(loud.update.readAt).toBeNull();
  });
});

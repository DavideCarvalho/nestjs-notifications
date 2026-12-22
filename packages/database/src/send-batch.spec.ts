import {
  ChannelRegistry,
  ChannelRunner,
  DispatchGuards,
  type NotifiableRef,
  NotificationService,
} from '@dudousxd/nestjs-notifications-core';
import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DatabaseChannel } from './database.channel';
import { InMemoryStore } from './in-memory.store';
import type { NotificationRow, StoredNotification } from './interfaces';

/** An in-memory store with `insertMany`, whose failures a test can script. */
class BatchStore extends InMemoryStore {
  readonly inserted = new Map<string, StoredNotification>();
  readonly statements: number[] = [];
  refuse: string | undefined;
  /** What the next batch does after (or instead of) writing. */
  next: 'lose-reply' | 'partial' | 'down' | undefined;
  down = false;

  async insertMany(rows: NotificationRow[]): Promise<StoredNotification[]> {
    if (this.down) throw new Error('down');
    this.statements.push(rows.length);
    await new Promise((resolve) => setTimeout(resolve, 1));
    const mode = this.next;
    this.next = undefined;
    if (mode === 'down') {
      this.down = true;
      throw new Error('down');
    }
    if (rows.some((row) => row.notifiableId === this.refuse)) throw new Error('refused');
    const stored = rows.map(
      (row) => ({ tenantId: null, readAt: null, ...row }) as StoredNotification,
    );
    for (const row of mode === 'partial' ? stored.slice(0, 2) : stored) {
      if (this.inserted.has(row.id)) throw new Error('duplicate id');
      this.inserted.set(row.id, row);
    }
    if (mode) throw new Error('connection reset');
    return stored;
  }

  override async findById(id: string): Promise<StoredNotification | null> {
    if (this.down) throw new Error('still down');
    return this.inserted.get(id) ?? null;
  }

  recipients(): string[] {
    return [...this.inserted.values()].map((row) => row.notifiableId);
  }
}

class Welcome {
  via() {
    return ['database'];
  }
  toArray() {
    return { hello: true };
  }
}

const users = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    toNotifiableRef: (): NotifiableRef => ({ type: 'User', id: String(i) }),
  }));
const ids = (count: number) => users(count).map((_, i) => String(i));

/** The real send path (service, runner, channel) over `store`, without a Nest app. */
async function boot(store: InMemoryStore) {
  Logger.overrideLogger(false);
  const registry = new ChannelRegistry();
  registry.register(new DatabaseChannel(store));
  const runner = new ChannelRunner(
    registry,
    { emit: () => true } as never,
    { get: () => undefined } as never,
    {},
  );
  const dispatcher = { dispatch: async () => {} };
  return new NotificationService(runner, dispatcher, new DispatchGuards({}));
}

describe('a send to many recipients writes its rows in batches', () => {
  it('stores one row per recipient, in few statements, each result with its own row', async () => {
    const store = new BatchStore();
    const results = await (await boot(store)).sendNow(users(120), new Welcome());
    expect(store.statements.length).toBeLessThanOrEqual(6);
    expect(store.recipients().sort()).toEqual(ids(120).sort());
    for (const [i, { results: channels }] of results.entries()) {
      const row = channels[0]?.response as StoredNotification;
      expect(channels[0]?.status).toBe('sent');
      expect(row.notifiableId).toBe(String(i));
      expect(store.inserted.get(row.id)).toMatchObject({ notifiableId: String(i) });
    }
  });

  it('uses the save() a subclass overrides, for every recipient', async () => {
    const saved: string[] = [];
    class Encrypting extends BatchStore {
      override async save(input: Parameters<InMemoryStore['save']>[0]) {
        saved.push(input.notifiableId);
        return super.save(input);
      }
    }
    const store = new Encrypting();
    await (await boot(store)).sendNow(users(3), new Welcome());
    expect(saved.sort()).toEqual(ids(3));
    expect(store.statements).toEqual([]);
  });

  it('keeps save() for a single recipient', async () => {
    const store = new BatchStore();
    const save = vi.spyOn(store, 'save');
    await (await boot(store)).sendNow(users(1), new Welcome());
    expect(save).toHaveBeenCalledTimes(1);
    expect(store.statements).toEqual([]);
  });

  it('fails only the recipient whose row the database refuses', async () => {
    const store = new BatchStore();
    store.refuse = '7';
    const results = await (await boot(store)).sendNow(users(20), new Welcome());
    const failed = results.filter((r) => r.results[0]?.status === 'failed');
    expect(failed.map((r) => r.notifiable.toNotifiableRef?.().id)).toEqual(['7']);
    expect(failed[0]?.results[0]?.error).toEqual(new Error('refused'));
    expect(store.recipients().sort()).toEqual(
      ids(20)
        .filter((id) => id !== '7')
        .sort(),
    );
  });

  it.each(['lose-reply', 'partial'] as const)(
    'neither loses nor repeats a row when a batch fails after writing (%s)',
    async (mode) => {
      const store = new BatchStore();
      store.next = mode;
      const results = await (await boot(store)).sendNow(users(20), new Welcome());
      expect(results.every((r) => r.results[0]?.status === 'sent')).toBe(true);
      expect(store.recipients().sort()).toEqual(ids(20).sort());
    },
  );

  it('reports every recipient as failed when the database is down, without one attempt each', async () => {
    const store = new BatchStore();
    store.next = 'down';
    const find = vi.spyOn(store, 'findById');
    const results = await (await boot(store)).sendNow(users(20), new Welcome());
    expect(results.every((r) => r.results[0]?.status === 'failed')).toBe(true);
    expect(find).toHaveBeenCalledTimes(1);
    expect(store.inserted.size).toBe(0);
  });

  it('never mixes the rows of two sends', async () => {
    const store = new BatchStore();
    const mixed: boolean[] = [];
    const insertMany = store.insertMany.bind(store);
    store.insertMany = async (rows) => {
      mixed.push(new Set(rows.map((row) => row.type)).size > 1);
      return insertMany(rows);
    };
    class Other extends Welcome {}
    const service = await boot(store);
    await Promise.all([
      service.sendNow(users(30), new Welcome()),
      service.sendNow(users(30), new Other()),
    ]);
    expect(store.inserted.size).toBe(60);
    expect(mixed).not.toContain(true);
  });
});

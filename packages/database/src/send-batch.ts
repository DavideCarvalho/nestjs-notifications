import { randomUUID } from 'node:crypto';
import type {
  NewStoredNotification,
  NotificationRow,
  NotificationStore,
  StoredNotification,
} from './interfaces';

/** Rows per statement. One send runs at most 50 deliveries at once, so this is rarely reached. */
const MAX_ROWS = 100;

/** How many prototypes up from `store` the member is defined. */
function definedAt(store: object, member: string): number {
  let depth = 0;
  let owner: object | null = store;
  while (owner && !Object.hasOwn(owner, member)) {
    owner = Object.getPrototypeOf(owner) as object | null;
    depth += 1;
  }
  return depth;
}

type BatchStore = NotificationStore & {
  [K in 'insertMany' | 'findById']-?: NonNullable<NotificationStore[K]>;
};

interface Pending {
  input: NewStoredNotification;
  resolve(row: StoredNotification): void;
  reject(error: unknown): void;
}

/**
 * Groups the `save()`s of ONE send into multi-row inserts. The rows that arrive together, or while
 * the previous insert runs, go out in the next statement. Each `save()` still settles on its own: a
 * row the database refuses fails its recipient only. Rows of different sends are never mixed, so a
 * send inside a caller's transaction or async context keeps to it.
 */
export class SendBatch {
  private pending: Pending[] = [];
  private running = false;

  constructor(private readonly store: BatchStore) {}

  static supports(store: NotificationStore): store is BatchStore {
    return (
      typeof store.insertMany === 'function' &&
      typeof store.findById === 'function' &&
      // A subclass of a bundled store with a `save()` of its own must see every row go through it.
      definedAt(store, 'insertMany') <= definedAt(store, 'save')
    );
  }

  save(input: NewStoredNotification): Promise<StoredNotification> {
    return new Promise((resolve, reject) => {
      this.pending.push({ input, resolve, reject });
      if (this.running) return;
      this.running = true;
      // After the promise jobs already queued, where the send's other deliveries reach this point.
      process.nextTick(() => void this.drain());
    });
  }

  private async drain(): Promise<void> {
    while (this.pending.length > 0) await this.write(this.pending.splice(0, MAX_ROWS));
    this.running = false;
  }

  /** Writes one batch and settles every entry; never throws. */
  private async write(entries: Pending[]): Promise<void> {
    const [only] = entries;
    if (only && entries.length === 1) {
      await this.store.save(only.input).then(only.resolve, only.reject);
      return;
    }
    const now = new Date();
    const rows: NotificationRow[] = entries.map(({ input }) => ({
      ...input,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    }));
    try {
      settle(entries, rows, await this.store.insertMany(rows));
    } catch (error) {
      await this.writeEach(entries, rows, error);
    }
  }

  /**
   * After a failed statement: writes the rows one by one, so only the refused ones fail. The ids are
   * ours, so a row that landed anyway (the reply was lost) is found and not written again. When the
   * database can't even be read, the remaining entries fail with the original error.
   */
  private async writeEach(
    entries: Pending[],
    rows: NotificationRow[],
    failure: unknown,
  ): Promise<void> {
    let reachable = true;
    for (const [index, entry] of entries.entries()) {
      const row = rows[index] as NotificationRow;
      if (reachable) {
        try {
          const landed = await this.store.findById(row.id);
          if (landed) {
            entry.resolve(landed);
            continue;
          }
        } catch {
          reachable = false;
        }
      }
      if (!reachable) {
        entry.reject(failure);
        continue;
      }
      try {
        settle([entry], [row], await this.store.insertMany([row]));
      } catch (error) {
        entry.reject(error);
      }
    }
  }
}

function settle(entries: Pending[], rows: NotificationRow[], stored: StoredNotification[]): void {
  const byId = new Map(stored.map((row) => [row.id, row]));
  for (const [index, entry] of entries.entries()) {
    const row = rows[index] as NotificationRow;
    entry.resolve(byId.get(row.id) ?? asStored(row));
  }
}

function asStored(row: NotificationRow): StoredNotification {
  return {
    ...row,
    tenantId: row.tenantId ?? null,
    causerType: row.causerType ?? null,
    causerId: row.causerId ?? null,
    traceId: row.traceId ?? null,
    readAt: null,
    dismissedAt: null,
  };
}

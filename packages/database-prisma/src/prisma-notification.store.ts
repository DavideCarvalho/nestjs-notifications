import { randomUUID } from 'node:crypto';
import type {
  NewStoredNotification,
  NotificationOwnerRef,
  NotificationRow,
  NotificationStore,
  PaginatedStoredNotifications,
  PaginateForNotifiableOptions,
  StoredNotification,
  TenantMatch,
  UpsertStoredNotification,
} from '@dudousxd/nestjs-notifications-database';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  PRISMA_CLIENT,
  PRISMA_NOTIFICATIONS_OPTIONS,
  type PrismaNotificationClientLike,
  type PrismaNotificationsOptions,
} from './prisma-client';

/** `types` absent or empty applies no filter; otherwise an IN clause on `type`. */
function typeFilter(types?: string[]): { type?: { in: string[] } } {
  return types !== undefined && types.length > 0 ? { type: { in: types } } : {};
}

/** The tenant filter; absent applies none. */
function tenantFilter(tenant: string | TenantMatch | undefined): Record<string, unknown> {
  if (tenant === undefined) return {};
  if (typeof tenant === 'string') return { tenantId: tenant };
  return tenant.orNull && tenant.id !== null
    ? { OR: [{ tenantId: tenant.id }, { tenantId: null }] }
    : { tenantId: tenant.id };
}

/** Ownership predicate for the scoped mutations; an absent `tenantId` matches any tenant. */
function ownerFilter(owner: NotificationOwnerRef): Record<string, string> {
  return {
    notifiableType: owner.notifiableType,
    notifiableId: owner.notifiableId,
    ...(owner.tenantId !== undefined ? { tenantId: owner.tenantId } : {}),
  };
}

/** Maps a Prisma `Notification` row to the channel-agnostic {@link StoredNotification}. */
function toStored(row: any): StoredNotification {
  return {
    id: row.id,
    type: row.type,
    notifiableType: row.notifiableType,
    notifiableId: row.notifiableId,
    tenantId: row.tenantId ?? null,
    causerType: row.causerType ?? null,
    causerId: row.causerId ?? null,
    traceId: row.traceId ?? null,
    data: row.data,
    readAt: row.readAt ?? null,
    dismissedAt: row.dismissedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * The captured-context columns (causer/trace), included in a Prisma write ONLY when supplied.
 * Prisma is schema-first and consumer-managed: a consumer who has NOT added these columns to
 * `schema.prisma` must not have them sent (Prisma rejects unknown keys). Omitting them when
 * absent keeps old consumer schemas working; a consumer who adds the nullable columns gets them
 * persisted. Documented in the package README / `ensureSchema` note.
 */
function capturedColumns(input: {
  causerType?: string | null;
  causerId?: string | null;
  traceId?: string | null;
}): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  if (input.causerType !== undefined) out.causerType = input.causerType;
  if (input.causerId !== undefined) out.causerId = input.causerId;
  if (input.traceId !== undefined) out.traceId = input.traceId;
  return out;
}

/** Prisma-backed {@link NotificationStore}. */
@Injectable()
export class PrismaNotificationStore implements NotificationStore {
  /** Off in a subclass, whose overrides may only know a plain `tenantId`; set it there to opt in. */
  readonly matchesTenants: boolean = this.constructor === PrismaNotificationStore;

  constructor(
    @Inject(PRISMA_CLIENT)
    private readonly client: PrismaNotificationClientLike,
    @Optional()
    @Inject(PRISMA_NOTIFICATIONS_OPTIONS)
    private readonly options: PrismaNotificationsOptions = {},
  ) {}

  /** Leaves dismissed rows out; names the field only when the model is known to have it. */
  private notDismissed(): { dismissedAt?: null } {
    return this.options?.dismissals ? { dismissedAt: null } : {};
  }

  /** Absent unless the `dismissals` option is on. */
  get dismiss(): ((id: string, owner?: NotificationOwnerRef) => Promise<boolean>) | undefined {
    if (!this.options?.dismissals) return undefined;
    return async (id, owner) => {
      const { count } = await this.client.notification.updateMany({
        where: { id, ...(owner ? ownerFilter(owner) : {}) },
        data: { dismissedAt: new Date() },
      });
      return count > 0;
    };
  }

  /**
   * Absent when the client's delegate has no `createMany`. On the prototype, next to `save`: that is
   * how a send tells that a subclass or an instance has a `save` of its own, and uses that instead.
   */
  get insertMany(): ((rows: NotificationRow[]) => Promise<StoredNotification[]>) | undefined {
    if (typeof this.client.notification?.createMany !== 'function') return undefined;
    return (rows) => this.createMany(rows);
  }

  private async createMany(rows: NotificationRow[]): Promise<StoredNotification[]> {
    const data = rows.map((row) => ({
      id: row.id,
      type: row.type,
      notifiableType: row.notifiableType,
      notifiableId: row.notifiableId,
      tenantId: row.tenantId ?? null,
      ...capturedColumns(row),
      data: row.data,
      readAt: null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
    await this.client.notification.createMany?.({ data });
    return data.map(toStored);
  }

  async save(notification: NewStoredNotification): Promise<StoredNotification> {
    const row = await this.client.notification.create({
      data: {
        id: randomUUID(),
        type: notification.type,
        notifiableType: notification.notifiableType,
        notifiableId: notification.notifiableId,
        tenantId: notification.tenantId ?? null,
        ...capturedColumns(notification),
        data: notification.data,
        readAt: null,
      },
    });
    return toStored(row);
  }

  async markAsRead(id: string): Promise<void> {
    await this.client.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  async markAllAsRead(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
  ): Promise<void> {
    await this.client.notification.updateMany({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        readAt: null,
      },
      data: { readAt: new Date() },
    });
  }

  async getForNotifiable(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<StoredNotification[]> {
    const rows = await this.client.notification.findMany({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        ...typeFilter(types),
        ...this.notDismissed(),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toStored);
  }

  async getUnread(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<StoredNotification[]> {
    const rows = await this.client.notification.findMany({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        ...typeFilter(types),
        ...this.notDismissed(),
        readAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toStored);
  }

  async countUnread(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<number> {
    return this.client.notification.count({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        ...typeFilter(types),
        ...this.notDismissed(),
        readAt: null,
      },
    });
  }

  async delete(id: string): Promise<void> {
    await this.client.notification.delete({ where: { id } });
  }

  async deleteOwned(id: string, owner: NotificationOwnerRef): Promise<boolean> {
    // deleteMany, not delete: a compound where on a non-unique combination isn't valid for the
    // single-row form, and deleteMany simply reports 0 instead of throwing when nothing matches.
    const { count } = await this.client.notification.deleteMany({
      where: { id, ...ownerFilter(owner) },
    });
    return count > 0;
  }

  async markAsReadOwned(id: string, owner: NotificationOwnerRef): Promise<boolean> {
    // Match on ownership alone, not on readAt — an already-read row still belongs to the owner,
    // so re-reading it is a success, matching markAsRead's idempotence.
    const { count } = await this.client.notification.updateMany({
      where: { id, ...ownerFilter(owner) },
      data: { readAt: new Date() },
    });
    return count > 0;
  }

  async findById(id: string): Promise<StoredNotification | null> {
    // findMany rather than findUnique so the structural client interface stays as narrow as it is.
    const [row] = await this.client.notification.findMany({ where: { id }, take: 1 });
    return row ? toStored(row) : null;
  }

  async paginateForNotifiable(
    notifiableType: string,
    notifiableId: string,
    options: PaginateForNotifiableOptions,
  ): Promise<PaginatedStoredNotifications> {
    const where = {
      notifiableType,
      notifiableId,
      ...tenantFilter(options.tenantId),
      ...typeFilter(options.types),
      ...this.notDismissed(),
    };
    const [rows, total] = await Promise.all([
      this.client.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.offset,
        take: options.limit,
      }),
      this.client.notification.count({ where }),
    ]);
    return { items: rows.map(toStored), total };
  }

  async upsert(input: UpsertStoredNotification): Promise<StoredNotification> {
    const fields = {
      type: input.type,
      notifiableType: input.notifiableType,
      notifiableId: input.notifiableId,
      tenantId: input.tenantId ?? null,
      ...capturedColumns(input),
      data: input.data,
    };
    const row = await this.client.notification.upsert({
      where: { id: input.id },
      create: { id: input.id, ...fields, readAt: null },
      update: input.renotify === false ? fields : { ...fields, readAt: null },
    });
    return toStored(row);
  }

  async prune(options: { before: Date; onlyRead?: boolean }): Promise<number> {
    const result = await this.client.notification.deleteMany({
      where: {
        createdAt: { lte: options.before },
        ...(options.onlyRead ? this.readOrDismissed() : {}),
      },
    });
    return result.count;
  }

  private readOrDismissed(): Record<string, unknown> {
    const read = { readAt: { not: null } };
    return this.options?.dismissals ? { OR: [read, { dismissedAt: { not: null } }] } : read;
  }

  /**
   * No-op: Prisma is schema-first. Create the `Notification` model in your `schema.prisma`
   * and apply it with `prisma migrate` / `prisma db push` — the library won't run DDL here.
   */
  async ensureSchema(): Promise<void> {
    new Logger('Notifications').log(
      'Prisma manages its own schema — add the Notification model to schema.prisma and run ' +
        '`prisma migrate`. Skipping auto-create.',
    );
  }
}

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
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type FindOperator, In, IsNull, LessThanOrEqual, Not, Raw, type Repository } from 'typeorm';
import { NotificationEntity } from './notification.entity';
import { ensureNotificationsTable } from './schema';
import { assertSchemaSupported, schemaOf } from './schema-name';

/** `types` absent or empty applies no filter; otherwise an IN clause on `type`. */
function typeFilter(types?: string[]): { type?: FindOperator<string> } {
  return types !== undefined && types.length > 0 ? { type: In(types) } : {};
}

/** The tenant filter; absent applies none. */
function tenantFilter(tenant: string | TenantMatch | undefined): {
  tenantId?: string | FindOperator<string>;
} {
  if (tenant === undefined) return {};
  if (typeof tenant === 'string') return { tenantId: tenant };
  if (tenant.id === null) return { tenantId: IsNull() };
  if (!tenant.orNull) return { tenantId: tenant.id };
  return {
    tenantId: Raw((column) => `(${column} = :notificationTenant OR ${column} IS NULL)`, {
      notificationTenant: tenant.id,
    }),
  };
}

/** Ownership predicate for the scoped mutations; an absent `tenantId` matches any tenant. */
function ownerFilter(owner: NotificationOwnerRef): {
  notifiableType: string;
  notifiableId: string;
  tenantId?: string;
} {
  return {
    notifiableType: owner.notifiableType,
    notifiableId: owner.notifiableId,
    ...(owner.tenantId !== undefined ? { tenantId: owner.tenantId } : {}),
  };
}

/** Maps a {@link NotificationEntity} row to the channel-agnostic {@link StoredNotification}. */
function toStored(row: NotificationEntity): StoredNotification {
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
 * TypeORM-backed {@link NotificationStore}. The table's schema follows the repository's entity:
 * hand it the repository of `notificationEntity({ schema })` to keep the table in `schema`.
 */
@Injectable()
export class TypeOrmNotificationStore implements NotificationStore {
  /** Off in a subclass, whose overrides may only know a plain `tenantId`; set it there to opt in. */
  readonly matchesTenants: boolean = this.constructor === TypeOrmNotificationStore;

  constructor(
    @InjectRepository(NotificationEntity)
    private readonly repo: Repository<NotificationEntity>,
  ) {
    const schema = schemaOf(repo.target);
    if (schema !== undefined) assertSchemaSupported(repo.manager.connection, schema);
  }

  async save(notification: NewStoredNotification): Promise<StoredNotification> {
    // Timestamps are set in code (millisecond precision) for stable ordering and parity
    // with the other stores — SQLite's datetime is only second-precise.
    const now = new Date();
    const entity = this.repo.create({
      id: randomUUID(),
      type: notification.type,
      notifiableType: notification.notifiableType,
      notifiableId: notification.notifiableId,
      tenantId: notification.tenantId ?? null,
      causerType: notification.causerType ?? null,
      causerId: notification.causerId ?? null,
      traceId: notification.traceId ?? null,
      data: notification.data,
      readAt: null,
      createdAt: now,
      updatedAt: now,
    });
    // insert(), not save(): the id is new, so save()'s SELECT and its transaction buy nothing.
    // Subscribers still see the insert.
    await this.insert(entity);
    return toStored(entity);
  }

  private async insert(rows: NotificationEntity | NotificationEntity[]): Promise<void> {
    // TypeORM's partial type can't express the open-ended JSON `data`.
    await this.repo.insert(rows as Parameters<typeof this.repo.insert>[0]);
  }

  async insertMany(rows: NotificationRow[]): Promise<StoredNotification[]> {
    const entities = rows.map((row) =>
      this.repo.create({
        ...row,
        tenantId: row.tenantId ?? null,
        causerType: row.causerType ?? null,
        causerId: row.causerId ?? null,
        traceId: row.traceId ?? null,
        readAt: null,
      }),
    );
    await this.insert(entities);
    return entities.map(toStored);
  }

  async markAsRead(id: string): Promise<void> {
    await this.repo.update(id, { readAt: new Date(), updatedAt: new Date() });
  }

  async markAllAsRead(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
  ): Promise<void> {
    await this.repo.update(
      {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        readAt: IsNull(),
      },
      { readAt: new Date(), updatedAt: new Date() },
    );
  }

  async getForNotifiable(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<StoredNotification[]> {
    const rows = await this.repo.find({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        ...typeFilter(types),
        dismissedAt: IsNull(),
      },
      order: { createdAt: 'DESC' },
    });
    return rows.map(toStored);
  }

  async getUnread(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<StoredNotification[]> {
    const rows = await this.repo.find({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        ...typeFilter(types),
        dismissedAt: IsNull(),
        readAt: IsNull(),
      },
      order: { createdAt: 'DESC' },
    });
    return rows.map(toStored);
  }

  async countUnread(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<number> {
    return this.repo.count({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(tenantId),
        ...typeFilter(types),
        dismissedAt: IsNull(),
        readAt: IsNull(),
      },
    });
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }

  async deleteOwned(id: string, owner: NotificationOwnerRef): Promise<boolean> {
    const result = await this.repo.delete({ id, ...ownerFilter(owner) });
    return (result.affected ?? 0) > 0;
  }

  async markAsReadOwned(id: string, owner: NotificationOwnerRef): Promise<boolean> {
    // Match on ownership alone, not on readAt — an already-read row still belongs to the owner,
    // so re-reading it is a success, matching markAsRead's idempotence.
    const result = await this.repo.update(
      { id, ...ownerFilter(owner) },
      { readAt: new Date(), updatedAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  async dismiss(id: string, owner?: NotificationOwnerRef): Promise<boolean> {
    const result = await this.repo.update(
      { id, ...(owner ? ownerFilter(owner) : {}) },
      { dismissedAt: new Date(), updatedAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  async findById(id: string): Promise<StoredNotification | null> {
    const row = await this.repo.findOne({ where: { id } });
    return row ? toStored(row) : null;
  }

  async paginateForNotifiable(
    notifiableType: string,
    notifiableId: string,
    options: PaginateForNotifiableOptions,
  ): Promise<PaginatedStoredNotifications> {
    const [rows, total] = await this.repo.findAndCount({
      where: {
        notifiableType,
        notifiableId,
        ...tenantFilter(options.tenantId),
        ...typeFilter(options.types),
        dismissedAt: IsNull(),
      },
      order: { createdAt: 'DESC' },
      skip: options.offset,
      take: options.limit,
    });
    return { items: rows.map(toStored), total };
  }

  async upsert(input: UpsertStoredNotification): Promise<StoredNotification> {
    const now = new Date();
    const existing = await this.repo.findOne({ where: { id: input.id } });
    const keepRead = existing !== null && input.renotify === false;
    // save() upserts by primary key — updates when the row exists, inserts otherwise.
    const saved = await this.repo.save(
      this.repo.create({
        id: input.id,
        type: input.type,
        notifiableType: input.notifiableType,
        notifiableId: input.notifiableId,
        tenantId: input.tenantId ?? null,
        causerType: input.causerType ?? null,
        causerId: input.causerId ?? null,
        traceId: input.traceId ?? null,
        data: input.data,
        // save() leaves an absent column as it is, so a concurrent read or dismissal is not undone.
        ...(keepRead ? {} : { readAt: null }),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }),
    );
    return {
      ...toStored(saved),
      readAt: keepRead ? existing.readAt : null,
      dismissedAt: existing?.dismissedAt ?? null,
    };
  }

  async prune(options: { before: Date; onlyRead?: boolean }): Promise<number> {
    const createdAt = LessThanOrEqual(options.before);
    if (!options.onlyRead) return (await this.repo.delete({ createdAt })).affected ?? 0;
    const read = await this.repo.delete({ createdAt, readAt: Not(IsNull()) });
    const dismissed = await this.repo.delete({ createdAt, dismissedAt: Not(IsNull()) });
    return (read.affected ?? 0) + (dismissed.affected ?? 0);
  }

  /** Create the notifications table if missing (non-destructive). */
  async ensureSchema(): Promise<void> {
    const schema = schemaOf(this.repo.target);
    await ensureNotificationsTable(this.repo.manager.connection, schema ? { schema } : {});
  }
}

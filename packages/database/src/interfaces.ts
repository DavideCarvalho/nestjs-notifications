import type { ChannelContext, Notifiable, Notification } from '@dudousxd/nestjs-notifications-core';

/** A persisted notification row, mirroring Laravel's `notifications` table. */
export interface StoredNotification {
  id: string;
  /** Notification class name (e.g. "InvoicePaid"). */
  type: string;
  /** Notifiable reference type (e.g. "User"). */
  notifiableType: string;
  /** Notifiable reference id. */
  notifiableId: string;
  /** Tenant scope (workspace) this row belongs to, or null for single-tenant. */
  tenantId: string | null;
  /**
   * Morph type of WHO triggered this notification (the captured causer's `type`), or null.
   * Populated from `@dudousxd/nestjs-context` when present; null on old rows / no context.
   */
  causerType: string | null;
  /** Id of WHO triggered this notification (the captured causer's `id`), or null. */
  causerId: string | null;
  /** Correlation/trace id of the triggering request, for end-to-end tracing, or null. */
  traceId: string | null;
  /** Arbitrary payload returned by `toDatabase()`. */
  data: Record<string, unknown>;
  readAt: Date | null;
  /**
   * When the user dismissed it, or null. A dismissed row is left out of every inbox read. Absent
   * from stores that don't implement {@link NotificationStore.dismiss}.
   */
  dismissedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Options for {@link NotificationStore.paginateForNotifiable}. */
export interface PaginateForNotifiableOptions {
  /** Max rows to return for this page. */
  limit: number;
  /** Rows to skip before the page (`(page - 1) * perPage`). */
  offset: number;
  /** Tenant scope; `undefined` matches all tenants (single-tenant behavior). */
  tenantId?: string | TenantMatch | undefined;
  /** Only include rows whose `type` is in this list; absent/empty array matches all types. */
  types?: string[] | undefined;
}

/** A single page of stored notifications plus the total matching count, returned by the store. */
export interface PaginatedStoredNotifications {
  items: StoredNotification[];
  /** Total matching rows across all pages (for computing `lastPage`). */
  total: number;
}

/** Data needed to create a {@link StoredNotification} (id/timestamps assigned by the store). */
export interface NewStoredNotification {
  type: string;
  notifiableType: string;
  notifiableId: string;
  data: Record<string, unknown>;
  tenantId?: string | null;
  /**
   * WHO triggered the notification + the correlation trace, captured from
   * `@dudousxd/nestjs-context` at send() time (additive, all optional). Stores that support
   * the columns persist them; others ignore them. Back-compat: omitted → stored as null.
   */
  causerType?: string | null;
  causerId?: string | null;
  traceId?: string | null;
}

/** Data for an upsert — same as {@link NewStoredNotification} plus the caller-controlled id. */
export interface UpsertStoredNotification extends NewStoredNotification {
  id: string;
  /** `false` keeps the existing row's `readAt`; otherwise an update makes the row unread again. */
  renotify?: boolean | undefined;
}

/**
 * Who a notification must belong to for an ownership-checked mutation to apply. Passed to the
 * optional {@link NotificationStore.deleteOwned} / {@link NotificationStore.markAsReadOwned} so the
 * ownership predicate runs inside the query instead of as a read-then-write.
 */
export interface NotificationOwnerRef {
  notifiableType: string;
  notifiableId: string;
  /** Tenant scope; `undefined` matches all tenants (single-tenant behavior). */
  tenantId?: string | undefined;
}

/** A complete row for {@link NotificationStore.insertMany}: the caller picks the id and the dates. */
export interface NotificationRow extends NewStoredNotification {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * A tenant filter wider than one id: rows of `id` (`null`: rows with no tenant), plus, with
 * `orNull`, the rows with no tenant. Only passed to stores that set
 * {@link NotificationStore.matchesTenants}.
 */
export interface TenantMatch {
  id: string | null;
  orNull?: boolean;
}

/**
 * Persistence abstraction. Implemented by the in-memory store and ORM adapter packages. The
 * `tenantId` filter on the read methods scopes results to a tenant; `undefined` matches all
 * tenants (single-tenant behavior).
 */
export interface NotificationStore {
  save(notification: NewStoredNotification): Promise<StoredNotification>;
  /**
   * Optionally insert several unread rows in ONE atomic statement: all of them or none. Returns the
   * stored rows, in any order. A send to many recipients uses it, together with {@link findById}, to
   * write its rows in batches instead of one `save()` each. Must not retry on its own: the caller
   * knows the ids and checks what landed.
   */
  insertMany?: ((rows: NotificationRow[]) => Promise<StoredNotification[]>) | undefined;
  /**
   * `true` when `getForNotifiable`, `getUnread`, `countUnread`, `paginateForNotifiable` and
   * `markAllAsRead` also take a {@link TenantMatch} as `tenantId`. Without it, a tenancy scope that includes rows with no tenant
   * is applied in memory, over every row of the notifiable.
   */
  readonly matchesTenants?: boolean;
  markAsRead(id: string): Promise<void>;
  markAllAsRead(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
  ): Promise<void>;
  /**
   * `types`, when present and non-empty, restricts results to rows whose `type` is in the list;
   * absent or an empty array applies no type filter (matches every type).
   */
  getForNotifiable(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<StoredNotification[]>;
  /** See {@link NotificationStore.getForNotifiable} for `types` semantics. */
  getUnread(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<StoredNotification[]>;
  delete(id: string): Promise<void>;
  /**
   * Optionally delete a notification only when it belongs to `owner`, pushing the ownership
   * predicate into the query (no read-then-write window). Resolves `true` when a row matched and
   * was deleted, `false` when no row matched — including when the row exists but belongs to someone
   * else. Preferred by {@link NotificationsQueryService.delete} whenever a target is supplied; see
   * {@link findById} for the fallback when this is absent.
   */
  deleteOwned?(id: string, owner: NotificationOwnerRef): Promise<boolean>;
  /**
   * Optionally mark a notification read only when it belongs to `owner`. Resolves `true` when a row
   * matched the owner — including an already-read row, mirroring the idempotent {@link markAsRead}
   * — and `false` when no row matched. See {@link deleteOwned}.
   */
  markAsReadOwned?(id: string, owner: NotificationOwnerRef): Promise<boolean>;
  /**
   * Optionally hide a notification from the inbox for good, keeping the row: it sets `dismissedAt`,
   * which {@link upsert} never clears. With `owner`, only a row that belongs to it. Resolves `true`
   * when a row matched — including an already-dismissed one — and `false` otherwise.
   *
   * A store that implements it must leave dismissed rows out of {@link getForNotifiable},
   * {@link getUnread}, {@link countUnread} and {@link paginateForNotifiable}. {@link findById} still
   * returns them.
   */
  dismiss?: ((id: string, owner?: NotificationOwnerRef) => Promise<boolean>) | undefined;
  /**
   * Optionally fetch one row by id, or `null` when it doesn't exist. Used as the ownership fallback
   * by {@link NotificationsQueryService} when {@link deleteOwned}/{@link markAsReadOwned} are not
   * implemented: it reads the row, compares the notifiable (and tenant, when scoped), then mutates.
   * A store implementing neither cannot enforce ownership — the query service logs a warning and
   * falls back to the unchecked mutation.
   */
  findById?(id: string): Promise<StoredNotification | null>;
  /**
   * Optionally fetch a single page of a notifiable's notifications, pushing `limit`/`offset` down
   * into the data store (instead of fetching every row and slicing in memory). Returns the page
   * plus the total matching count. Ordered newest-first, like {@link getForNotifiable}. Stores that
   * don't implement it cause {@link NotificationsQueryService.paginate} to fall back to fetching all
   * rows and slicing — correct, but not scalable. Implemented by the in-memory and ORM adapters.
   */
  paginateForNotifiable?(
    notifiableType: string,
    notifiableId: string,
    options: PaginateForNotifiableOptions,
  ): Promise<PaginatedStoredNotifications>;
  /**
   * Optionally count a notifiable's unread notifications in the data store (a `COUNT(*)` instead
   * of loading every unread row and its payload). `tenantId`/`types` follow
   * {@link getUnread}. Stores that don't implement it make
   * {@link NotificationsQueryService.unreadCount} fall back to `getUnread(...).length`.
   */
  countUnread?(
    notifiableType: string,
    notifiableId: string,
    tenantId?: string | TenantMatch,
    types?: string[],
  ): Promise<number>;
  /**
   * Optionally create the backing schema if it's missing — non-destructively (never drops).
   * Called on bootstrap when `autoCreateSchema` is enabled. Stores that don't manage schema
   * (in-memory, or schema-first ORMs like Prisma) may omit it or make it a no-op.
   */
  ensureSchema?(): Promise<void>;
  /**
   * Optionally bulk-delete notifications older than a cutoff, for the scheduled
   * {@link import('./notification-pruner').NotificationPruner}. Removes rows created at or
   * before `before`; `onlyRead` limits deletion to rows that have been read or dismissed. Returns
   * how many were deleted. Stores that don't implement it are skipped (the pruner logs a warning).
   */
  prune?(options: { before: Date; onlyRead?: boolean | undefined }): Promise<number>;
  /**
   * Optionally insert-or-update a notification by its caller-controlled `id`, for "live" /
   * progress notifications that evolve in place (e.g. an export going 0% → 100%). When the row
   * exists it updates `type`/`data`/`notifiable*`/`tenantId`/`updatedAt` and **resets `readAt` to
   * null** (an update is treated as a fresh, unread event) unless `renotify` is `false`; `createdAt`
   * and `dismissedAt` are preserved. When it doesn't exist it inserts with the given id. Used by the database channel when a notification
   * exposes a {@link DatabaseNotification.databaseKey}. Stores that don't implement it fall back to
   * `save()` (the channel logs a warning).
   */
  upsert?(notification: UpsertStoredNotification): Promise<StoredNotification>;
}

/**
 * Implement this on a notification to define its persisted payload. Falls back to
 * `toArray()` (Laravel parity) and finally to a structural copy.
 */
export interface DatabaseNotification extends Notification {
  toDatabase?(ctx: ChannelContext): Record<string, unknown>;
  toArray?(notifiable: Notifiable): Record<string, unknown>;
  /**
   * A stable, caller-controlled id for "live"/progress notifications that should update a single row
   * in place across multiple sends (e.g. an export progressing 0% → 100%) instead of inserting a new
   * row each time. Return the same string on each `send()` for the same logical notification — the
   * database channel then {@link NotificationStore.upsert | upserts} that row. The value is used
   * directly as the row id, so namespace it for uniqueness (e.g. `file-export:${exportId}`). Return
   * `undefined` (the default — omit the method) for normal insert-per-send behavior.
   */
  databaseKey?(notifiable: Notifiable): string | undefined;
  /**
   * Whether an update of an existing {@link databaseKey} row makes it unread again. Default `true`.
   * Return `false` for updates the user doesn't need to hear about (e.g. an export going from 40% to
   * 50%), so a notification they already read stays read. Read only together with `databaseKey`.
   */
  renotify?(notifiable: Notifiable): boolean;
}

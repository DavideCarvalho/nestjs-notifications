import { Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { NotificationRepository } from './notification.repository';
import { entityInSchema } from './schema-name';

/**
 * MikroORM entity mirroring Laravel's `notifications` table.
 *
 * Every column declares an explicit `type` instead of relying on
 * `emitDecoratorMetadata` reflection, so the entity discovers correctly even
 * when the consuming app compiles with SWC/esbuild/Vite (which don't emit
 * decorator metadata).
 *
 * The `(notifiableType, notifiableId, createdAt)` index backs the inbox reads (`WHERE
 * notifiable_type = ? AND notifiable_id = ? … ORDER BY created_at DESC`); the `readAt` one backs the unread count. Two
 * 255-char utf8mb4 keys plus a `datetime(3)` stay under MySQL's 3072-byte index limit.
 */
@Entity({ tableName: 'notifications', repository: () => NotificationRepository })
@Index({
  name: 'notifications_notifiable_idx',
  properties: ['notifiableType', 'notifiableId', 'createdAt'],
})
@Index({
  name: 'notifications_unread_idx',
  properties: ['notifiableType', 'notifiableId', 'readAt'],
})
export class NotificationEntity {
  @PrimaryKey({ type: 'string' })
  id!: string;

  @Property({ type: 'string' })
  type!: string;

  @Property({ type: 'string' })
  notifiableType!: string;

  @Property({ type: 'string' })
  notifiableId!: string;

  @Property({ type: 'string', nullable: true })
  tenantId?: string | null;

  // WHO triggered the notification + the correlation trace, captured from
  // `@dudousxd/nestjs-context` at send() time. NULLABLE — they self-heal on existing tables
  // via the schema updater's safe (non-destructive) update. Old rows / no-context sends = null.
  @Property({ type: 'string', nullable: true })
  causerType?: string | null;

  @Property({ type: 'string', nullable: true })
  causerId?: string | null;

  @Property({ type: 'string', nullable: true })
  traceId?: string | null;

  @Property({ type: 'json' })
  data!: Record<string, unknown>;

  // Explicit `datetime` type so the value round-trips as a Date on every driver
  // (SQLite otherwise hydrates it as a raw timestamp string/number). `length: 3` keeps millisecond
  // precision: MySQL's DATETIME defaults to 0 fractional digits (truncating ms), which collapses
  // the JS-set timestamps and breaks newest-first ordering / upsert createdAt-preservation / prune
  // cutoffs. It maps to `datetime(3)` on MySQL and is harmless on Postgres/SQLite — so timestamps
  // round-trip at ms precision identically across all three engines.
  @Property({ type: 'datetime', nullable: true, length: 3 })
  readAt?: Date | null;

  @Property({ type: 'datetime', nullable: true, length: 3 })
  dismissedAt?: Date | null;

  @Property({ type: 'datetime', length: 3 })
  createdAt!: Date;

  @Property({ type: 'datetime', onUpdate: () => new Date(), length: 3 })
  updatedAt!: Date;
}

/**
 * The notification entity, in `schema` when given: a Postgres schema, or on MySQL a database.
 * Register the one your store uses (`entities: [notificationEntity({ schema })]`) and pass the same
 * `schema` to the store. Without `schema` it is {@link NotificationEntity}. Same `schema`, same class.
 */
export function notificationEntity(
  options: { schema?: string | undefined } = {},
): typeof NotificationEntity {
  if (options.schema === undefined) return NotificationEntity;
  return entityInSchema(
    NotificationEntity,
    { tableName: 'notifications', repository: () => NotificationRepository },
    options.schema,
  );
}

export {
  MikroOrmNotificationStore,
  type MikroOrmNotificationStoreOptions,
  notificationsManagedTables,
} from './mikro-orm-notification.store';
export { MikroOrmNotificationStoreModule } from './mikro-orm-notification-store.module';
export { MikroOrmPendingDigestStore } from './mikro-orm-pending-digest.store';
export { MikroOrmPendingDigestStoreModule } from './mikro-orm-pending-digest-store.module';
export { NotificationEntity, notificationEntity } from './notification.entity';
export { NotificationRepository } from './notification.repository';

// --- Pending-digest store (digest feature) ---
export {
  DigestWindowEntity,
  digestWindowEntity,
  PendingDigestEntity,
  pendingDigestEntity,
} from './pending-digest.entity';
export { DigestWindowRepository, PendingDigestRepository } from './pending-digest.repository';
export { ensurePendingDigestTables, pendingDigestSchemaSql } from './pending-digest.schema';
export {
  ensureNotificationsTable,
  type NotificationsSchemaOptions,
  notificationsSchemaSql,
} from './schema';
export { MIKRO_ORM_NOTIFICATIONS_OPTIONS } from './schema-name';

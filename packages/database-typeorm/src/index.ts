export { NotificationEntity, notificationEntity } from './notification.entity';
// --- Pending-digest store (digest feature) ---
export {
  DigestWindowEntity,
  digestWindowEntity,
  PendingDigestEntity,
  pendingDigestEntity,
} from './pending-digest.entity';
export {
  createPendingDigestTables,
  ensurePendingDigestTables,
} from './pending-digest.schema';
export {
  createNotificationsTable,
  ensureNotificationsTable,
  type NotificationsSchemaOptions,
  notificationsManagedTables,
} from './schema';
export { TypeOrmNotificationStore } from './typeorm-notification.store';
export { TypeOrmNotificationStoreModule } from './typeorm-notification-store.module';
export { TypeOrmPendingDigestStore } from './typeorm-pending-digest.store';
export { TypeOrmPendingDigestStoreModule } from './typeorm-pending-digest-store.module';

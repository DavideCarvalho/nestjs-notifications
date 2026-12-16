// Client (re-exported from the headless core for convenience / back-compat)

// Types
export type {
  ListParams,
  NotificationItem,
  NotificationsClientOptions,
  NotificationsStreamOptions,
  PaginatedNotifications,
  ReadSyncEvent,
} from '@dudousxd/nestjs-notifications-client';
export {
  createNotificationsClient,
  NotificationsApiError,
  NotificationsClient,
  subscribeNotificationsStream,
} from '@dudousxd/nestjs-notifications-client';
export type { InboxProps, RenderItemContext } from './components/Inbox';
// Components
export { Inbox } from './components/Inbox';
export type { NotificationBellProps } from './components/NotificationBell';
export { NotificationBell } from './components/NotificationBell';
export type {
  UseNotificationsOptions,
  UseNotificationsResult,
} from './hooks/use-notifications';
// Hooks
export { useNotifications } from './hooks/use-notifications';
export type {
  NotificationsContextValue,
  NotificationsProviderProps,
} from './hooks/use-notifications-provider';
// Provider / context
export {
  NotificationsProvider,
  useNotificationsContext,
  useResolvedContext,
} from './hooks/use-notifications-provider';
export type { UseNotificationsStreamOptions } from './hooks/use-notifications-stream';
export { useNotificationsStream } from './hooks/use-notifications-stream';
export type {
  UseUnreadCountOptions,
  UseUnreadCountResult,
} from './hooks/use-unread-count';
export { useUnreadCount } from './hooks/use-unread-count';
export type { NotificationAction } from './utils';
// Pure helpers (also useful for custom renderers)
export {
  applyReadEvent,
  formatRelativeTime,
  isUnread,
  mergeNotifications,
  notificationAction,
  notificationBody,
  notificationProgress,
  notificationTitle,
  toTime,
} from './utils';

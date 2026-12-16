export {
  CategoryRegistry,
  DEFAULT_CATEGORY,
  getCategory,
} from './category-registry';
// --- Digests ---
export type {
  DigestCadence,
  NewPendingDigestEntry,
  PendingDigestEntry,
  PendingDigestGroup,
  PendingDigestStore,
} from './digest.interfaces';
export {
  DigestCollector,
  type DigestFlushResult,
  type DigestOptions,
} from './digest-collector';
export {
  DefaultDigestNotification,
  type DigestContext,
  type DigestItem,
  type DigestNotificationFactory,
} from './digest-notification';
export { DigestScheduler } from './digest-scheduler';
export { DigestSinkAdapter } from './digest-sink.adapter';
export { InMemoryPendingDigestStore } from './in-memory.pending-digest.store';
export { InMemoryPreferenceCenterStore } from './in-memory.preference-center.store';
export { InMemoryPreferenceStore } from './in-memory.store';
export type { PreferenceKey, PreferenceScope, PreferenceStore } from './interfaces';
export {
  NotificationPreferences,
  type PreferenceTarget,
  type ScopedPreferences,
} from './notification-preferences';
export {
  createPreferenceCenterController,
  type PreferenceCenterControllerOptions,
} from './preference-center.controller';
export { PreferenceCenterGate } from './preference-center.gate';
// --- Preference center ---
export type {
  CategoryDefinition,
  CategoryPreference,
  ChannelPreference,
  DigestFrequency,
  PreferenceCenterStore,
  PreferenceMatrix,
  PreferenceResolution,
} from './preference-center.interfaces';
export { PreferenceCenterService } from './preference-center.service';
export { PreferenceGateAdapter } from './preference-gate.adapter';
export {
  type DigestModuleOptions,
  type PreferenceCenterModuleOptions,
  PreferencesModule,
  type PreferencesModuleOptions,
} from './preferences.module';
export {
  evaluateQuietHours,
  type QuietHours,
  type QuietHoursEvaluation,
} from './quiet-hours';
export {
  DIGEST_OPTIONS,
  NOTIFICATION_PREFERENCE_STORE,
  PENDING_DIGEST_STORE,
  PREFERENCE_CENTER_CATEGORIES,
  PREFERENCE_CENTER_STORE,
} from './tokens';

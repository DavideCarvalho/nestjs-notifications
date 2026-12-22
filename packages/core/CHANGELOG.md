# @dudousxd/nestjs-notifications-core

## 1.0.1

### Patch Changes

- [#135](https://github.com/DavideCarvalho/nestjs-notifications/pull/135) [`551b8be`](https://github.com/DavideCarvalho/nestjs-notifications/commit/551b8be5918b00eda8cd6885d786bb60a391a21d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Faster sends to many recipients, unread counts and tenant inboxes. No API is removed or changed; the new store members are optional.
  
  - **database:** an inline send to many recipients inserts its rows in batches of up to 50 (new optional `NotificationStore.insertMany`), not one statement per recipient. A row the database refuses fails its recipient only, and a batch whose reply was lost is checked by id, so nothing is lost or stored twice.
  - **Subclasses of a bundled store** keep their behaviour: an overridden `save()` still runs for every recipient, and tenant filters still arrive as a plain `tenantId`. Set `matchesTenants = true` in the subclass to filter shared and tenantless inboxes in the query.
  - **All SQL adapters:** new index `notifications_unread_idx` on `(notifiable_type, notifiable_id, read_at)`. The unread count reads the index alone instead of every notification of the user. With `autoCreateSchema` the next boot creates it (TypeORM, MikroORM, Drizzle); with migrations, generate one; with Prisma, add `@@index([notifiableType, notifiableId, readAt])`. On a large Postgres table, create it beforehand with `CREATE INDEX CONCURRENTLY`.
  - **All adapters:** with tenancy on and `nullRows: 'shared'`, or for a request with no tenant, inbox lists, pages, unread counts and "mark all read" are done in the query instead of loading every row.
  - **typeorm, mikro-orm:** `save()` is a single `INSERT`, without a `SELECT` or a transaction around it. Subscribers still see it.
  - **redis:** a send to many recipients is one `LPUSH` per 500 jobs. Due scheduled jobs move to the ready list in one atomic script, so a worker that dies between the two steps no longer loses one.
  - **bullmq:** when one job of a large send can't be serialized, or one `addBulk` fails, the other recipients' jobs are still enqueued before the error is thrown.
  - **sse:** a node decodes a Redis message only when one of its own connections listens to that key.

## 1.0.0

### Major Changes

- [#134](https://github.com/DavideCarvalho/nestjs-notifications/pull/134) [`8d4ce50`](https://github.com/DavideCarvalho/nestjs-notifications/commit/8d4ce50ca90ad37c59b0db3d60637da34d46ffee) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 0.14.0

### Minor Changes

- [#130](https://github.com/DavideCarvalho/nestjs-notifications/pull/130) [`0422d07`](https://github.com/DavideCarvalho/nestjs-notifications/commit/0422d07baf05386f42df7588aaeca2839a9ddec4) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Inbox tenancy follows the full `@dudousxd/nestjs-context` contract (2.1+): nested tenant chains, families and `required`.

  - `tenancy.kinds` now picks a level of a nested tenant (e.g. `['clinic']` scopes a unit's request by its clinic), for inbox reads and for the tenant stamped on new rows.
  - New `tenancy.family` scopes the inbox by a secondary tenant family.
  - With the context's `tenancy.required` (or the inbox's own `tenancy.required`), an inbox read or mutation with no tenant answers `403` instead of showing tenantless rows. Sends, queues and workers never require a tenant.
  - `captureContext()` records the tenant chain and families (`CapturedContext.tenants`) when the context has them, so an async worker stamps the same level. Flat tenants capture exactly what they did before.

  An older context ignores the new options and keeps the flat behaviour.

## 0.13.0

### Minor Changes

- [#129](https://github.com/DavideCarvalho/nestjs-notifications/pull/129) [`d7fcbe6`](https://github.com/DavideCarvalho/nestjs-notifications/commit/d7fcbe69693ba2894793d01ad0ed875ce4bd1f74) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** require Node.js 24 or newer. Every package now declares `engines.node` `>=24` (none declared it before). CI tests on Node 24 and 26.

  Also removed (see Reference → Upgrading in the docs):

  - `@dudousxd/nestjs-notifications-core`: the `TenantScopedNotifier` type, a deprecated alias of `ScopedNotifier`. Rename it.

## 0.12.0

### Minor Changes

- [#128](https://github.com/DavideCarvalho/nestjs-notifications/pull/128) [`b25635f`](https://github.com/DavideCarvalho/nestjs-notifications/commit/b25635f3aff2aca78a9930b5ddd8f4d8fc247779) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The database channel and inbox can follow the request's tenant from `@dudousxd/nestjs-context`. A new `tenancy` option on `DatabaseChannelModule.forRoot()`/`forFeature()` (`'inherit' | false | { enabled, kinds, nullRows }`, default `'inherit'`) follows the context's tenancy switch, which is off by default. With it on, `NotificationsQueryService` and the inbox controller show a request only its own tenant's rows (rows with no tenant only to requests with no tenant, unless `nullRows: 'shared'`), a row of another tenant answers 404, and sends with no explicit tenant are stored with the request's tenant. An explicit `forTenant(id)` still wins. Core's context accessor mirror gains the optional `tenant()`, `tenancy()` and `tenantFilter()` methods, and the captured context records the tenant's kind.

## 0.11.1

### Patch Changes

- [#124](https://github.com/DavideCarvalho/nestjs-notifications/pull/124) [`b6ba0bc`](https://github.com/DavideCarvalho/nestjs-notifications/commit/b6ba0bc0395c5d122353981e123cc748dc3c3d5c) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Docs: outbox delivery is at-least-once. Two concurrent deliveries of one message (a relay that lost its lease, parallel relay workers) can both send a channel, and a send whose completion record fails to write is sent again on the next redelivery (under `failFast`, immediately) after its `notification.sent` event was already emitted. Channels rely on the `idempotencyKey` (mail `Message-ID`, webhook `webhook-id`) for receivers to dedupe. The `I18nServiceTranslator` doc now says mail classes get the locale from `mailer.send({ locale })`, not from the ambient context.

## 0.11.0

### Minor Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking.** Transactional sends over `@nestjs/outbox`, translation through `@nestjs/i18n`; `InMemoryTranslator` is removed.

  - `notifications.inTransaction(tx).send(...)`: the job carries `tx` in memory only (never serialized) and goes through a transactional dispatcher (`DispatchDriver.transactional`); any other dispatcher makes the send throw. `NotificationFake.inTransaction()` mirrors it.
  - New subpath `@dudousxd/nestjs-notifications-core/outbox` (optional peer `@nestjs/outbox` ~0.1.4): `outboxDispatcher({ transaction?, key? })` writes each job with `outbox.add(tx, { topic: 'aviary.notifications' })`; `OutboxNotificationHandler` (`@OnOutboxMessage`, consumer `aviary.notifications`) rehydrates it and runs the channels with the outbox message id as `DeliveryContext.idempotencyKey`.
  - New subpath `@dudousxd/nestjs-notifications-core/i18n` (optional peer `@nestjs/i18n` ~0.0.3): `I18nServiceTranslator` / `i18nTranslator()`. Channel deliveries run inside `I18nContext.run(locale)` through the new optional `Translator.runInLocale()`.
  - Removed `InMemoryTranslator`, `TranslationCatalog` and `localization.catalog`: catalogs are `@nestjs/i18n`'s. Without a translator, keys translate to themselves (`keyTranslator`). `TranslateParams` is `Record<string, unknown>`.
  - Serialized jobs now keep `deferredChannels`, so a quiet-hours re-queue delivered by a worker no longer defers again.
  - Nest peer floor raised to `^11.0.0 || ^12.0.0`.

  Migration: `localization: { catalog }` → `I18nModule.forRoot({ loader: new InMemoryI18nLoader(catalog) })` + `NotificationsModule.forRoot({ providers: [...i18nTranslator()] })`. Custom `ScopedNotifier` implementations add `inTransaction()`. See the "Migrating to NestJS first-party packages" docs page.

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Outbox redeliveries no longer repeat channels that already completed, and a retried webhook subscription delivery no longer dispatches its event twice.

  - `OutboxNotificationHandler` records every channel that doesn't fail in the outbox inbox store (consumer `aviary.notifications:<channel>`, id `<outbox message id>:<notifiable type>#<id>`). A redelivery (a `failFast` retry, a crash, a lost lease) skips the recorded channels and reports them as `suppressed`. The records are durable with a SQL inbox store (`PostgresOutboxStore`, `MySqlOutboxStore`) and in-process with the in-memory default; `OutboxInbox.prune()` removes them.
  - `ChannelRunner.run()` takes an optional `ChannelCompletionLog` (`isComplete(channel)`, `markComplete(channel)`), the hook the handler uses; custom dispatchers that redeliver whole jobs can pass their own.
  - Webhook subscription delivery with an `idempotencyKey` records its `webhook-id` through `OutboxInbox.processInTransaction()` in the dispatch transaction (consumer `WEBHOOK_DISPATCH_CONSUMER`). A retry dispatches nothing and responds `{ id, duplicate: true }` (`WebhookAlreadyDispatched`) instead of adding the same id to the outbox again.

### Patch Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix packages that could be published without files their `exports` point to. The two tsup passes (ESM, CJS) no longer each clean `dist/` while running at the same time; `dist/` is cleaned once before the build. A new `check:exports` step (also `prepack`) fails the release if any `exports`/`main`/`types` path is missing.

## 0.10.1

### Patch Changes

- [#121](https://github.com/DavideCarvalho/nestjs-notifications/pull/121) [`c60fe8a`](https://github.com/DavideCarvalho/nestjs-notifications/commit/c60fe8ae739c9163e5d2d792f445db1ac4c9c54b) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Performance fixes for large sends and busy inboxes.

  - A send to many recipients keeps at most 50 deliveries in flight instead of starting all of them at once. Async sends hand all their jobs to the dispatcher together: the new optional `DispatchDriver.dispatchMany`, which the BullMQ dispatcher implements with chunked `addBulk`. If one recipient's guard check or delivery throws, every other recipient is still dispatched before the `send()` rejects with that error.
  - The in-memory idempotency store no longer walks its whole map on every reservation, and the in-memory throttle store evicts elapsed windows.
  - `unreadCount()` runs a `COUNT` through the new optional `NotificationStore.countUnread`, implemented by the in-memory, TypeORM, MikroORM, Drizzle and Prisma stores.
  - The TypeORM and MikroORM `notifications` tables get a `(notifiable_type, notifiable_id, created_at)` index, which `ensureSchema()` adds to existing tables.
  - The preference-center gate reads a recipient's stored preferences once per delivery instead of once per channel.
  - The digest collector reads pending groups a page at a time (new optional `PendingDigestStore.listGroupsPage`) and clears flushed entries in chunks. Every SQL `clear()` splits large id lists, so a backlog past the engine's bind-parameter limit is no longer left uncleared.
  - The in-memory delivery-tracking store indexes provider message ids and keeps only the most recent 10,000 records.
  - Quiet-hours evaluation reuses one `Intl.DateTimeFormat` per timezone.

## 0.10.0

### Minor Changes

- [#97](https://github.com/DavideCarvalho/nestjs-notifications/pull/97) [`8097859`](https://github.com/DavideCarvalho/nestjs-notifications/commit/809785954115a286c9a58849e6464554aef72764) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Webhook channel hardening:

  - **Fix:** `WebhookChannelModule.forRoot()` now accepts and forwards `secret` and `signatureHeader`. The docs showed `forRoot({ secret })` turning on HMAC signing, but the module dropped both options, so signing only worked through `resolveOptions`.
  - New `timeoutMs` option. It aborts a request that takes too long, so a hung receiver no longer holds the delivery indefinitely.
  - New `redirect` option (`'follow'` by default, or `'error'` / `'manual'`). Use `'error'` when webhook URLs come from users, so a 3xx can't bounce the signed request to another host.
  - Core: `postJson` gains optional `timeoutMs` / `redirect`. Both are additive, and the defaults are unchanged.

## 0.9.2

### Patch Changes

- d106dbe: Fix the `DeliveryConfirmation` docblock to name the real DI token, `NOTIFICATION_DELIVERY_CONFIRMATION`

## 0.9.1

### Patch Changes

- c68e5b3: Add NestJS 12 to the supported peer range.

  Every `@nestjs/*` peer that read `^10.0.0 || ^11.0.0` now also admits `^12.0.0`, and the
  `@nestjs/event-emitter` peer — which NestJS 12 renumbered from the 3.x line onto the framework's
  own 12.x line — reads `^2.0.0 || ^3.0.0 || ^12.0.0`. Installing on NestJS 12 no longer trips a peer
  warning; hosts on 10 or 11 are unaffected.

  The satellite peers move with it: `@nestjs/websockets` and `@nestjs/platform-socket.io`
  (broadcast), `@nestjs/bullmq` (bullmq) and `@nestjs/typeorm` (database-typeorm) all have a 12.x
  release, so none of them holds a package back.

  One source change was needed, in `sse`. NestJS 12 widened `MessageEvent['data']` to include
  `undefined`, so under `exactOptionalPropertyTypes` the hub's cast no longer satisfied the
  `Subject<MessageEvent>` it feeds; the cast is now `NonNullable<MessageEvent['data']>`. Runtime
  behaviour is unchanged — the backplane never publishes an undefined payload.

  Nothing else in the source needed touching. NestJS 12 ships its core packages as pure ESM and these
  libraries are already `"type": "module"`, and none of them implements a `PipeTransform` or
  subclasses `ConsoleLogger` — the two v12 signature changes that would otherwise have reached
  library code. The test suite runs against `@nestjs/common` 12.0.1.

## 0.9.0

### Minor Changes

- 6546884: Add `notificationType()` — an optional per-INSTANCE override for a notification's display/persistence name (`notificationName()` in `base-channel.ts`), for consumers with one generic notification class carrying many event names in its instance data. Precedence: `notificationType()` > class-level `@Notification({ name })` > class name. The async dispatch rehydration registry is unaffected — it still keys strictly off the class-level name, since an instance-level type is data, not a class identity.

  Add `emitter?: boolean` to `NotificationsModule.forRoot`/`forRootAsync` options. When `true`, the module registers `EventEmitterModule.forRoot()` for you (core's `ChannelRunner` injects `EventEmitter2` regardless of this flag, so something has to call it). Defaults to `false` — an app that already calls `EventEmitterModule.forRoot()` elsewhere must not register it twice — so today's explicit-wiring behavior is unchanged unless you opt in.

## 0.8.2

### Patch Changes

- f7bf54b: Ship TanStack Intent agent skills (SKILL.md) inside the package.

## 0.8.1

### Patch Changes

- 9402607: Internal refactors (behavior-preserving): extract a shared `BaseChannel` + common HTTP helpers to dedupe the 8 channel adapters, and add a `defineChannelModule` factory that the simple HTTP channels (slack/discord/teams/telegram/webhook) delegate to.

## 0.8.0

### Minor Changes

- f379cf8: Add `@dudousxd/nestjs-notifications-resilience` — `resilientTransport()` wraps an ordered list of provider transports with a per-provider circuit breaker, a per-attempt timeout, and ordered failover (powered by `@dudousxd/nestjs-resilience`), with optional fleet-wide breaker state via the resilience store adapters. Drops into a channel's `transportInstance`.

  BREAKING: removed the legacy stateless failover (`FailoverSmsTransport`, `FailoverMailTransport`, and the core `failover()` / `FailoverListener`). They had no circuit breaker and no per-attempt timeout — use `resilientTransport()` instead.

## 0.7.0

### Minor Changes

- 0048cb5: Ecosystem-wide improvements across reliability, delivery, localization, and packaging.

  ## ⚠️ Breaking-ish: `ChannelContext` payload signature

  Channel payload methods now receive a `ChannelContext` argument. Methods such as
  `toMail(notifiable)` become `toMail(notifiable, ctx)` / `toMail(ctx)` — the channel
  payload method signature has changed. This is the one source-level change consumers
  must adapt to. Because the ecosystem is still pre-1.0 (alpha), this is shipped as a
  **minor** bump rather than a major. Update any custom channel payload methods
  (`toMail`, `toSms`, `toPush`, `toSlack`, `toDiscord`, `toTelegram`, `toTeams`,
  `toWebhook`, `toBroadcast`, etc.) to accept the new `ChannelContext`.

  ## Reliability & delivery
  - **Dedup / idempotency keys** — duplicate dispatches are collapsed via configurable idempotency keys.
  - **Throttle / rate-limiting** — per-channel/per-recipient throttling to protect downstream providers.
  - **Durable Redis dispatcher** — sorted-set backed queue with a dead-letter queue (DLQ) for failed jobs.
  - **Configurable BullMQ retry/backoff/DLQ** — tunable retry counts, backoff strategy, and DLQ routing.
  - **Push batch send + dead-token pruning** — batched push delivery with automatic pruning of dead/expired tokens.
  - **Generalized provider failover** — failover across providers for SMS, webhook, and Slack channels.
  - **Cross-channel fallback chains** — fall back to alternate channels when a primary channel fails.

  ## Scheduling & preferences
  - **Quiet hours + timezone** — suppress/defer delivery during recipient quiet hours, timezone-aware.
  - **REAL digest collection + flush** — actual pending-digest collection and scheduled flush, backed by
    pending-digest stores (in-memory / TypeORM / MikroORM / Prisma).

  ## Localization & sync
  - **i18n / localization** — `LocaleResolver` + `Translator` for localized notification content.
  - **Cross-device read-sync** — read state synchronized across a recipient's devices.

  ## Data layer
  - **DB-level pagination pushdown** — pagination is pushed down to the database instead of in-memory slicing.
  - **Cross-store contract tests** — shared contract test suites run against every store implementation, plus
    Postgres/MySQL testcontainers integration coverage.

  ## Packaging
  - **Dual ESM/CJS packaging** — all packages now ship both ESM and CJS builds (tsup), with a LICENSE per package.

### Patch Changes

- 0048cb5: perf: cache reflect-metadata per notification class — `WeakMap`-cache the channel handler map, the `@Inject` dependency list (with an empty no-op fast path), and the tenant field key. The dynamic `via()` path and per-instance tenant value resolution are unchanged.

## 0.6.0

### Minor Changes

- 851170c: Capture the triggering request context on `send()`. When the optional `@dudousxd/nestjs-context` peer is installed and its accessor is bound (soft-detected via the shared `CONTEXT_ACCESSOR` symbol — no hard import), `NotificationService.send()` snapshots `{ causer, tenantId, traceId }` and threads it through the delivery lifecycle as `DeliveryContext.captured`, onto the `NotificationSendingEvent`/`NotificationSentEvent`/`NotificationFailedEvent` lifecycle events, and into the `NotificationJob`/`SerializedJob` carrier so it survives async dispatch. Fully additive and opt-in: with no accessor present, behaviour is unchanged.

## 0.5.0

### Minor Changes

- 67db54f: Add ad-hoc channel filtering to sends — `notifications.only([...])` / `notifications.except([...])`, composable with `forTenant`. Enrich the `notification.sent` / `notification.failed` events with the tenant, delivery duration (ms), and the channel's response.

## 0.4.0

### Minor Changes

- 09170d8: Per-tenant channel config, rich email, and an app-wide preference gate.

  - **Per-tenant config**: mail/sms/push take `resolveTransport(tenant)` and slack/webhook take
    `resolveOptions(tenant)` — a send scoped with `forTenant(id)` uses that tenant's credentials,
    falling back to the default when none.
  - **Rich email**: `MarkdownMailRenderer` + `MailMessage.markdown()` render Markdown to HTML (via
    the optional `marked` peer).
  - **Preference gate**: core gained an optional `PreferenceGate` (token
    `NOTIFICATION_PREFERENCE_GATE`) consulted before every channel delivery — muted channels are
    reported as `skipped`. See the new `@dudousxd/nestjs-notifications-preferences` package.

- 88aa12f: Multi-tenancy + use NestJS's own `@Inject` for service injection.

  **Multi-tenancy** (the same user can live in many workspaces — each with an isolated feed):

  - `notifications.forTenant(id)` / `forTenants([...])` scope a send to one or many tenants; a
    `@Tenant()` property on the notification (or notifiable) infers it, and may be a `string` or
    `string[]` (the send fans out to each tenant, one delivery + storage row per tenant).
  - The database channel stores a `tenantId` (column auto-created); the read API scopes by it:
    `notificationsQuery.forTenant(id).unread(user)`. TypeORM / MikroORM / Prisma adapters all carry
    `tenantId` and filter by it (undefined = all tenants). `SendResult` carries the `tenant`.
  - The tenant is threaded through the sync, event-emitter, BullMQ and Redis dispatchers, and is
    available to channels via the new `DeliveryContext` (3rd arg of `ChannelDriver.send`).

  **BREAKING (0.x): `@InjectService` removed.** Use NestJS's own `@Inject(TOKEN)` on a notification
  property — the library populates it from the container at delivery time by reading Nest's
  `PROPERTY_DEPS_METADATA`. One documented primitive instead of a custom decorator.

## 0.3.0

### Minor Changes

- 9361399: Core DX overhaul (all additive):

  - **`send()` returns a `SendResult[]`** — per-notifiable, per-channel outcome
    (`sent`/`failed`/`skipped`/`queued`) with the transport `response` or `error`.
  - **`shouldSend(notifiable, channel)`** — Laravel-style per-channel gate (skipped channels are
    reported, not delivered).
  - **`afterSending(notifiable, channel, response)`** — lifecycle hook called after each delivery
    with the channel's transport response.
  - **`delay`** (ms or `Date`) — scheduled delivery, honored by the BullMQ (native), Redis and
    in-process event-emitter dispatchers.
  - **Decorator-driven notifiables** — declare addresses with `@RouteFor('mail')` and the async
    reference with `@Notifiable()` + `@NotifiableId()`, dropping the `routeNotificationFor` switch
    and manual `toNotifiableRef()` (the method form still works and overrides the decorators).

  Channels now resolve addresses via `routeFor` and return their transport response so it flows
  into `afterSending`/`SendResult`.

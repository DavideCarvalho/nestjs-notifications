# @dudousxd/nestjs-notifications-database

## 1.1.0

### Minor Changes

- [#136](https://github.com/DavideCarvalho/nestjs-notifications/pull/136) [`25e986e`](https://github.com/DavideCarvalho/nestjs-notifications/commit/25e986e26f25c635532eaea20de4484b65601969) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Quiet updates and dismissed notifications, for rows that are updated in place with `databaseKey`.
  
  - **`renotify()`** on a notification: return `false` and the update keeps a read row read. Without it, every update still makes the row unread again.
  - **`dismiss`** hides a notification for good: it leaves the lists and the unread count, and later updates never bring it back. Available as `POST /notifications/:id/dismiss`, `NotificationsQueryService.dismiss()`, `client.dismiss()`, `useNotifications().dismiss`, the new `dismissible` prop and `renderItem` context of `<Inbox/>`, `notificationMutations.dismiss` and the generated client.
  - **`prune({ onlyRead: true })`** also deletes dismissed rows.
  - **Custom stores** keep working: `NotificationStore.dismiss` is optional, and the route answers `501` without it.
  
  **New column.** The SQL adapters store it in a nullable `dismissed_at` (`dismissedAt` in TypeORM). With `autoCreateSchema` the next boot adds it (TypeORM, MikroORM, Drizzle). **If you run your own migrations, add the column before deploying this version**, because every inbox query reads it. With Prisma nothing changes until you add `dismissedAt DateTime?` to the model and pass `dismissals: true`.

## 1.0.2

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

## 0.20.0

### Minor Changes

- [#132](https://github.com/DavideCarvalho/nestjs-notifications/pull/132) [`45a9292`](https://github.com/DavideCarvalho/nestjs-notifications/commit/45a92923133aebe9c569dac92772bd05bcfd23bc) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The inbox controller's list endpoints move to the Aviary list API. Breaking for HTTP clients and for `paginate()` callers:

  - `GET /notifications` takes `page` (1-based) and `size` (default 20, clamped to 100), `sort` (only `-createdAt`) and `filter[type]` (one type, `A,B`, or `filter[type][]=A&filter[type][]=B`). It answers `{ data, meta: { total, perPage, currentPage, lastPage, firstPage } }`. `perPage` and `?type=` are gone: they, and any other param the endpoint does not read, answer `400` naming the replacement (`size`, `filter[type]`) instead of being ignored. An empty `sort` is the default order.
  - `GET /notifications/unread` takes `filter[type]` and answers `{ data }` instead of a bare array.
  - `GET /notifications/unread/count` takes `filter[type]` instead of `?type=`.
  - An unknown filter field or operator, a bad `page`/`size`, or any other `sort` answers `400`.
  - `NotificationsQueryService.paginate()` takes `{ page, size, types }` and returns the same `{ data, meta }` envelope. `PaginatedNotifications` / `PaginationMeta` change shape accordingly. `ListQueryError`, `OffsetPage` and `OffsetPageMeta` are exported.

  New exports `parseInboxListQuery(query)` and `parseInboxTypeQuery(query)` read an inbox request exactly like the built-in controller (same 400s), for a hand-written inbox controller such as the codegen-friendly one in `examples/basic`.

## 0.19.0

### Minor Changes

- [#130](https://github.com/DavideCarvalho/nestjs-notifications/pull/130) [`0422d07`](https://github.com/DavideCarvalho/nestjs-notifications/commit/0422d07baf05386f42df7588aaeca2839a9ddec4) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Inbox tenancy follows the full `@dudousxd/nestjs-context` contract (2.1+): nested tenant chains, families and `required`.

  - `tenancy.kinds` now picks a level of a nested tenant (e.g. `['clinic']` scopes a unit's request by its clinic), for inbox reads and for the tenant stamped on new rows.
  - New `tenancy.family` scopes the inbox by a secondary tenant family.
  - With the context's `tenancy.required` (or the inbox's own `tenancy.required`), an inbox read or mutation with no tenant answers `403` instead of showing tenantless rows. Sends, queues and workers never require a tenant.
  - `captureContext()` records the tenant chain and families (`CapturedContext.tenants`) when the context has them, so an async worker stamps the same level. Flat tenants capture exactly what they did before.

  An older context ignores the new options and keeps the flat behaviour.

## 0.18.0

### Minor Changes

- [#129](https://github.com/DavideCarvalho/nestjs-notifications/pull/129) [`d7fcbe6`](https://github.com/DavideCarvalho/nestjs-notifications/commit/d7fcbe69693ba2894793d01ad0ed875ce4bd1f74) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** require Node.js 24 or newer. Every package now declares `engines.node` `>=24` (none declared it before). CI tests on Node 24 and 26.

  Also removed (see Reference → Upgrading in the docs):

  - `@dudousxd/nestjs-notifications-core`: the `TenantScopedNotifier` type, a deprecated alias of `ScopedNotifier`. Rename it.

## 0.17.0

### Minor Changes

- [#128](https://github.com/DavideCarvalho/nestjs-notifications/pull/128) [`b25635f`](https://github.com/DavideCarvalho/nestjs-notifications/commit/b25635f3aff2aca78a9930b5ddd8f4d8fc247779) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - The database channel and inbox can follow the request's tenant from `@dudousxd/nestjs-context`. A new `tenancy` option on `DatabaseChannelModule.forRoot()`/`forFeature()` (`'inherit' | false | { enabled, kinds, nullRows }`, default `'inherit'`) follows the context's tenancy switch, which is off by default. With it on, `NotificationsQueryService` and the inbox controller show a request only its own tenant's rows (rows with no tenant only to requests with no tenant, unless `nullRows: 'shared'`), a row of another tenant answers 404, and sends with no explicit tenant are stored with the request's tenant. An explicit `forTenant(id)` still wins. Core's context accessor mirror gains the optional `tenant()`, `tenancy()` and `tenantFilter()` methods, and the captured context records the tenant's kind.

## 0.16.0

### Minor Changes

- [#124](https://github.com/DavideCarvalho/nestjs-notifications/pull/124) [`b6ba0bc`](https://github.com/DavideCarvalho/nestjs-notifications/commit/b6ba0bc0395c5d122353981e123cc748dc3c3d5c) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Removed route-protection options now throw instead of being ignored. A `guards` option passed to `createNotificationsController`, `createNotificationsStreamController`, `createPreferenceCenterController`, `createSesNotificationController`, `createTwilioStatusController` or inside `DatabaseChannelModule`'s `controller`, and a boolean `controller` (`controller: false`), throw at registration with a pointer to `decorators` / `routes: false`. A JavaScript caller no longer gets an inbox that mounts again, or mounts without its guards.

## 0.15.0

### Minor Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking.** Who reaches a mounted route is now decided only with NestJS's first-party `@nestjs/authentication` / `@nestjs/authorization`: pass `decorators`, or mount the controller yourself.

  - New `decorators?: ClassDecorator[]` option, applied in order to every controller the library mounts: `DatabaseChannelModule.forRoot()`/`forFeature()`, `createNotificationsController()`, `createNotificationsStreamController()`, `createPreferenceCenterController()`, `createTwilioStatusController()` and `createSesNotificationController()`. E.g. `[UseGuards(AuthenticationGuard), Can(InboxPolicy, 'read')]`.
  - `guards` is removed from `DatabaseChannelModule`'s `controller` options and from `createNotificationsController()`, `createNotificationsStreamController()` and `createPreferenceCenterController()`.
  - `DatabaseChannelModule.forRoot()`/`forFeature()` take `routes?: boolean` (default `true`) to turn the inbox auto-mount off; `controller` now only takes `{ resolveRef, path }` (no more `controller: false`).
  - The auto-mounted inbox's default resolver answers `401` when there is no `req.user.id`, instead of resolving every anonymous caller to one shared `"undefined"` inbox.
  - Every controller is marked open to `@nestjs/authorization`'s deny-by-default global guard (`authorization:can-anyone`, what `Can.Anyone()` writes), so registering `AuthorizationModule.forRoot()` doesn't lock them; a `@Can()` passed in `decorators` is still enforced. No dependency on `@nestjs/authorization` is added.
  - Nothing refuses to boot in production: inbox, SSE and preference routes are scoped to the resolved recipient, and delivery-tracking callbacks stay reachable by the providers (Twilio is signature-verified).

  Migration: `guards: [G]` → `decorators: [UseGuards(G)]` (or mount the controller in your own module); `controller: false` → `routes: false`; `controller: { guards, ... }` → `controller: { ... }` plus top-level `decorators`.

### Patch Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix packages that could be published without files their `exports` point to. The two tsup passes (ESM, CJS) no longer each clean `dist/` while running at the same time; `dist/` is cleaned once before the build. A new `check:exports` step (also `prepack`) fails the release if any `exports`/`main`/`types` path is missing.

## 0.14.2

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

## 0.14.1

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

## 0.14.0

### Minor Changes

- e3ffb79: Detect duplicate inbox mounts, and scope the inbox's per-id mutations to their owner.

  `DatabaseChannelModule`'s `controller` option defaults to `true`, so `forRoot()` auto-mounts the
  inbox even when the application also mounts its own via `createNotificationsController()`. Apps have
  shipped believing that passing their own controller replaced the default one; instead they got two,
  with the auto-mounted duplicate sitting on the default `notifications` path — shadowing an unrelated
  page route served there, and carrying the module's `resolveRef` and guards rather than the ones on
  the hand-mounted controller.

  The default is unchanged. What changes is that the situation is no longer silent:

  - **Duplicate-mount warning.** A new `InboxMountAudit` provider (registered by both `forRoot()` and
    `forFeature()`) warns at `onApplicationBootstrap` when the inbox was both auto-mounted and
    hand-mounted, naming every path involved and pointing at `controller: false`. It runs at bootstrap
    rather than at module-construction time so it doesn't depend on module evaluation order.
  - **The `controller` option's docs** now state outright that mounting your own does not disable the
    auto-mount.

  **Ownership enforcement (behavior change).** `POST /notifications/:id/read` and
  `DELETE /notifications/:id` previously acted on any notification id, ignoring who was asking —
  `DELETE` never even resolved the current notifiable. Both now scope the mutation to the caller and
  respond `404` (not `403`, which would reveal which ids exist) for a notification belonging to
  someone else. Correct clients are unaffected.

  `NotificationStore` gains three **optional** methods, so existing stores keep compiling:

  - `deleteOwned(id, owner)` and `markAsReadOwned(id, owner)` — preferred; the ownership predicate
    goes into the query, so there is no read-then-write window.
  - `findById(id)` — the fallback, used when the scoped mutations are absent.

  All four bundled stores implement all three. A custom store implementing none of them cannot verify
  ownership; the query service logs a warning naming the store instead of silently skipping the check.
  `NotificationsQueryService.delete(id)` / `markAsRead(id)` called _without_ a target remain unscoped,
  so programmatic callers acting outside a request are unaffected. `forTenant(t)` now carries its
  tenant into the ownership check, which `forTenant(t).delete(id)` previously dropped.

## 0.13.1

### Patch Changes

- 3e06964: Derive the notification's display/persistence name via core's instance-aware `notificationName()`
  helper instead of inline class-level lookups. Completes the `notificationType?()` feature from
  core 0.9.0: `DatabaseChannel` now persists the instance-level type to the `type` column (what the
  inbox `?type=` filter matches), and delivery-tracking / the Telescope watcher label entries with
  it. Classes without `notificationType()` behave exactly as before.

## 0.13.0

### Minor Changes

- 6546884: Add a `types` filter to the inbox read path. `NotificationStore.getForNotifiable`/`getUnread` gain a trailing optional `types?: string[]` parameter, and `PaginateForNotifiableOptions` gains `types?: string[]` — when present and non-empty, only rows whose `type` is in the list are returned; absent or an empty array matches every type (unchanged behavior). `NotificationsQueryService`/`ScopedNotificationsQuery`'s `all()`/`unread()`/`unreadCount()` gain an optional `{ types? }` options argument, and `PaginateOptions` gains `types?: string[]`. `createNotificationsController`'s `GET /`, `GET /unread`, and `GET /unread/count` routes now accept `?type=A,B` (comma-separated, trimmed, blanks dropped) and thread it through. The in-memory store implements the filter; the shared `NotificationStore` contract in `test-contracts/notification-store.contract.ts` gained coverage exercised by every adapter's `*.contract.spec.ts`.

## 0.12.0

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

## 0.11.0

### Minor Changes

- 851170c: Persist the captured trigger context. `StoredNotification` and `NewStoredNotification` gain optional `causerType`/`causerId`/`traceId` fields, and the database channel now records WHO triggered a notification (plus its correlation trace) when `@dudousxd/nestjs-context` is present — including for async deliveries, since the carrier rides through the dispatcher. The captured tenant fills an otherwise-unscoped row's `tenantId`. The in-memory store persists the new fields; back-compat is preserved (no captured context → null).

## 0.10.0

### Minor Changes

- 580ae5c: The auto-mounted inbox controller now accepts `guards` via the `controller`
  option (`DatabaseChannelModule.forRoot({ controller: { guards: [AuthGuard], path, resolveRef } })`).
  This lets apps that need an auth guard on the inbox keep using the auto-mounted
  controller instead of wiring `createNotificationsController` by hand.

## 0.9.0

### Minor Changes

- f98b115: Make the inbox base path configurable, so the API can avoid colliding with a `/notifications` page route under a shared global prefix.

  - database: `DatabaseChannelModule.forRoot({ controller: { path } })` (and `createNotificationsController({ path })`, already supported) mount the inbox at a custom base.
  - codegen: `nestjsNotificationsCodegen({ path })` emits the inbox routes at that path (independent of `name`, the client namespace).

  Keep the controller `path`, the codegen `path`, and the client `path` in sync.

## 0.8.0

### Minor Changes

- a177275: Inbox pagination now uses a conventional `meta` envelope — `{ items, meta: { page, perPage, total, lastPage } }` — instead of flat `{ items, page, perPage, total }`. This matches the pagination shape nestjs-codegen's generated `infiniteQueryOptions()` expects, so a frontend gets working infinite scroll over the inbox with zero hand-written glue (and `lastPage` makes "has more" explicit). Breaking for readers of `PaginatedNotifications` — read `result.meta.*`.

## 0.7.0

### Minor Changes

- 1d9d52b: The controller factories (`createNotificationsController`, `createNotificationsStreamController`, `createPreferenceCenterController`) accept `guards` (applied via `@UseGuards`) and a custom `path`. The inbox/preferences/stream are per-user, so apps can now protect the auto-mounted endpoints with their auth guard.

## 0.6.0

### Minor Changes

- 39b9152: Auto-mount the inbox REST controller from `DatabaseChannelModule.forRoot({ controller })` (default true; pass `false` to mount it yourself, or `{ resolveRef }` to customize). Add a configurable scheduled `prune` (`forRoot({ prune: { olderThan, every?, onlyRead?, runOnStartup? } })`) backed by a new optional `NotificationStore.prune()` method (implemented for the in-memory store).
- 3ddc26c: Support updatable "live"/progress notifications: a notification can return a stable `databaseKey(notifiable)` and the database channel upserts that row in place across sends (updating data and resetting read state) instead of inserting a new one. Backed by a new optional `NotificationStore.upsert()` (implemented for the in-memory store).

## 0.5.0

### Minor Changes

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

## 0.4.0

### Minor Changes

- bc24fcd: Self-contained schema: the database channel creates its table on its own.

  - `DatabaseChannelModule.forRoot/forFeature({ autoCreateSchema })` — defaults to **true**. On
    bootstrap the store's `ensureSchema()` creates the `notifications` table (and any missing
    columns) **non-destructively** (never drops). Set `false` to manage the schema via migrations.
  - `NotificationStore.ensureSchema?()` is now part of the interface; the TypeORM and MikroORM
    stores implement it using their own schema diff (so it's driver-portable). Prisma defers to
    `prisma migrate` (no-op + log).
  - Migration helpers for the migrations-controlled path:
    - TypeORM: `createNotificationsTable(queryRunner)` / `ensureNotificationsTable(dataSource)`.
    - MikroORM: `notificationsSchemaSql(em)` (for `this.addSql(...)`) / `ensureNotificationsTable(em)`.

  Real-SQLite integration tests cover create-on-demand and idempotency for both adapters.

### Patch Changes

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

## 0.3.0

### Minor Changes

- 4b3bd0a: Database channel: add an in-app read API and harden the ORM adapters.

  - New `NotificationsQueryService` (in `@dudousxd/nestjs-notifications-database`) for showing
    stored notifications in-app: `all`, `unread`, `unreadCount`, `paginate`, `markAsRead`,
    `markAllAsRead`, `delete` — accepts a `Notifiable` or a `{ type, id }` ref. Plus an optional
    `createNotificationsController({ resolveRef })` factory that mounts the matching REST routes.
  - TypeORM adapter: portable column types (works on SQLite/MySQL/Postgres) and code-set
    millisecond timestamps for stable ordering — fixes `timestamp`/`json`/`uuid` types that broke
    on SQLite.
  - MikroORM adapter: explicit `datetime` columns so `readAt`/`createdAt`/`updatedAt` round-trip as
    `Date` on every driver.

  Both ORM adapters now have real-database (SQLite) integration tests.

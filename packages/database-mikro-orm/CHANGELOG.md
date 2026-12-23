# @dudousxd/nestjs-notifications-database-mikro-orm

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

## 0.15.0

### Minor Changes

- [#131](https://github.com/DavideCarvalho/nestjs-notifications/pull/131) [`0523282`](https://github.com/DavideCarvalho/nestjs-notifications/commit/0523282bc72604dac66b38e5e96f45eeb4c5ae67) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Keep the library's tables in a database schema of their own (on MySQL, a database) with a `schema` option. Every statement names the schema; `search_path` is never used. The schema is created at boot when it's missing, and SQLite with `schema` fails at boot. Without `schema`, nothing changes.

  - **TypeORM / MikroORM:** `TypeOrmNotificationStoreModule.forFeature({ schema })`, `TypeOrmPendingDigestStoreModule.forFeature({ schema })` (same for MikroORM), with `notificationEntity({ schema })`, `pendingDigestEntity({ schema })` and `digestWindowEntity({ schema })` to register in the ORM. The migration helpers and `notificationsManagedTables` take `{ schema }` too. MikroORM keeps its schema marker table in the schema and takes a per-schema heal lock.
  - **Drizzle:** the store modules take `schema` as shorthand for `tables: createNotificationTables({ schema })`. `'public'` is refused with a clear message, and the schema is created only when missing.
  - **Prisma:** the store runs no SQL of its own; the docs show the `@@schema` setup.

## 0.14.0

### Minor Changes

- [#129](https://github.com/DavideCarvalho/nestjs-notifications/pull/129) [`d7fcbe6`](https://github.com/DavideCarvalho/nestjs-notifications/commit/d7fcbe69693ba2894793d01ad0ed875ce4bd1f74) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** require Node.js 24 or newer. Every package now declares `engines.node` `>=24` (none declared it before). CI tests on Node 24 and 26.

  Also removed (see Reference → Upgrading in the docs):

  - `@dudousxd/nestjs-notifications-core`: the `TenantScopedNotifier` type, a deprecated alias of `ScopedNotifier`. Rename it.

## 0.13.1

### Patch Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix packages that could be published without files their `exports` point to. The two tsup passes (ESM, CJS) no longer each clean `dist/` while running at the same time; `dist/` is cleaned once before the build. A new `check:exports` step (also `prepack`) fails the release if any `exports`/`main`/`types` path is missing.

## 0.13.0

### Minor Changes

- [#121](https://github.com/DavideCarvalho/nestjs-notifications/pull/121) [`c60fe8a`](https://github.com/DavideCarvalho/nestjs-notifications/commit/c60fe8ae739c9163e5d2d792f445db1ac4c9c54b) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Performance fixes for large sends and busy inboxes.

  - A send to many recipients keeps at most 50 deliveries in flight instead of starting all of them at once. Async sends hand all their jobs to the dispatcher together: the new optional `DispatchDriver.dispatchMany`, which the BullMQ dispatcher implements with chunked `addBulk`. If one recipient's guard check or delivery throws, every other recipient is still dispatched before the `send()` rejects with that error.
  - The in-memory idempotency store no longer walks its whole map on every reservation, and the in-memory throttle store evicts elapsed windows.
  - `unreadCount()` runs a `COUNT` through the new optional `NotificationStore.countUnread`, implemented by the in-memory, TypeORM, MikroORM, Drizzle and Prisma stores.
  - The TypeORM and MikroORM `notifications` tables get a `(notifiable_type, notifiable_id, created_at)` index, which `ensureSchema()` adds to existing tables.
  - The preference-center gate reads a recipient's stored preferences once per delivery instead of once per channel.
  - The digest collector reads pending groups a page at a time (new optional `PendingDigestStore.listGroupsPage`) and clears flushed entries in chunks. Every SQL `clear()` splits large id lists, so a backlog past the engine's bind-parameter limit is no longer left uncleared.
  - The in-memory delivery-tracking store indexes provider message ids and keeps only the most recent 10,000 records.
  - Quiet-hours evaluation reuses one `Intl.DateTimeFormat` per timezone.

## 0.12.1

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

## 0.12.0

### Minor Changes

- 87096a5: Inject a notification repository by type, instead of passing the entity to `em.find()`.

  Reaching a stored notification meant asking for the `EntityManager` and naming the entity at every
  call site — `em.find(NotificationEntity, ...)` — so the entity had to be imported everywhere and no
  query had a home to live in.

  Each entity now declares a custom repository, and `MikroOrmModule.forFeature([...])` — which
  `MikroOrmNotificationStoreModule.forFeature()` and `MikroOrmPendingDigestStoreModule.forFeature()`
  already call — registers the class as its own DI token. Importing either module is enough; hosts
  change nothing else.

  ```ts
  constructor(private readonly notifications: NotificationRepository) {}

  const unread = await this.notifications.find({ readAt: null });
  ```

  - **`NotificationRepository`** — `notifications`
  - **`PendingDigestRepository`** — `notification_pending_digests`
  - **`DigestWindowRepository`** — `notification_digest_windows`

  All three are exported from the package root and from the `exports` of the module that registers
  them. `EntityManager` keeps working exactly as before, and the schema fingerprint is unchanged — a
  custom repository is not part of the table shape, so no consumer is pushed into a schema self-heal.

## 0.11.0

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

## 0.10.1

### Patch Changes

- 94a7e57: `PENDING_DIGEST_STORE` is now a `Symbol.for` global-registry token, and the database adapters
  inline it instead of value-importing it from `@dudousxd/nestjs-notifications-preferences`.
  Preferences is declared an optional peer of the adapters, but the value import made
  `require`-ing any adapter crash at boot (`Cannot find module`) for consumers that don't install
  preferences — the digest store module rode along the package index. DI identity is unchanged
  (same registry key on both sides, pinned by a drift test); consumers importing the token from
  preferences are unaffected.

## 0.10.0

### Minor Changes

- 6546884: Implement the new `types` filter (native `$in` on `type`) across `getForNotifiable`/`getUnread`/`paginateForNotifiable`. Add `notificationsManagedTables()`, exported from the package root, returning the table name(s) this store creates/manages (`['notifications']`, derived from the same `OWNED_TABLE_NAMES` set `ensureSchema()` scopes its fingerprint to) — feed it to your MikroORM `schemaGenerator.skipTables` (or equivalent) so a consumer's schema-diff exclude list never hand-maintains this table name separately, mirroring `durableManagedTables()`/`telescopeManagedTables()` from the sibling ecosystem libs.

## 0.9.0

### Minor Changes

- c182376: Gate `MikroOrmNotificationStore.ensureSchema()` behind a schema fingerprint so steady-state boots skip the whole-DB `information_schema` introspection.

  On boot the store now idempotently creates a `notifications_schema_meta` marker table (no introspection, empty-DB safe), computes the expected fingerprint purely from in-memory entity metadata (owned tables' columns/indexes + collation + platform + a hand-bump `SCHEMA_REVISION`), and compares it to the last-applied fingerprint. When they match it returns immediately, never calling `getUpdateSchemaSQL`. On drift (or first boot) it heals under a best-effort advisory lock (`GET_LOCK` on MySQL, `pg_advisory_lock` on Postgres, skipped on SQLite), re-checks in case a peer healed first, runs the existing non-destructive diff, then records the new fingerprint. The non-destructive statement filtering and the `SchemaInitializer` `autoCreateSchema` short-circuit are unchanged.

## 0.8.0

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

## 0.7.0

### Minor Changes

- 851170c: Persist the captured trigger context. Adds nullable `causerType`/`causerId`/`traceId` properties to `NotificationEntity` and maps them in the store (save/upsert). They self-heal on existing tables via the schema updater's safe (non-destructive) update, and old rows read back as null.

## 0.6.0

### Minor Changes

- 7af4226: Target MikroORM v7. The peer range is now `^7.0.0` for `@mikro-orm/core` and
  `@mikro-orm/nestjs` (v6 is no longer supported), and `@mikro-orm/decorators` is
  a new peer dependency (v7 moved the decorators out of `@mikro-orm/core`). The
  entity now imports its decorators from `@mikro-orm/decorators/legacy` and
  declares an explicit column `type` on every property so discovery works without
  `emitDecoratorMetadata`. Internally `persistAndFlush` was replaced with
  `persist().flush()` to match the v7 EntityManager.

## 0.5.0

### Minor Changes

- 39b9152: Implement the optional `NotificationStore.prune()` (scheduled pruning) and `upsert()` (updatable/progress notifications) for the mikro-orm store.

## 0.4.0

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

## 0.3.0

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

## 0.2.1

### Patch Changes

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

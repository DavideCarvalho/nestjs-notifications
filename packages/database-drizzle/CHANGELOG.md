# @dudousxd/nestjs-notifications-database-drizzle

## 1.1.0

### Minor Changes

- [#136](https://github.com/DavideCarvalho/nestjs-notifications/pull/136) [`25e986e`](https://github.com/DavideCarvalho/nestjs-notifications/commit/25e986e26f25c635532eaea20de4484b65601969) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Quiet updates and dismissed notifications, for rows that are updated in place with `databaseKey`.
  
  - **`renotify()`** on a notification: return `false` and the update keeps a read row read. Without it, every update still makes the row unread again.
  - **`dismiss`** hides a notification for good: it leaves the lists and the unread count, and later updates never bring it back. Available as `POST /notifications/:id/dismiss`, `NotificationsQueryService.dismiss()`, `client.dismiss()`, `useNotifications().dismiss`, the new `dismissible` prop and `renderItem` context of `<Inbox/>`, `notificationMutations.dismiss` and the generated client.
  - **`prune({ onlyRead: true })`** also deletes dismissed rows.
  - **Custom stores** keep working: `NotificationStore.dismiss` is optional, and the route answers `501` without it.
  
  **New column.** The SQL adapters store it in a nullable `dismissed_at` (`dismissedAt` in TypeORM). With `autoCreateSchema` the next boot adds it (TypeORM, MikroORM, Drizzle). **If you run your own migrations, add the column before deploying this version**, because every inbox query reads it. With Prisma nothing changes until you add `dismissedAt DateTime?` to the model and pass `dismissals: true`.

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

## 0.5.0

### Minor Changes

- [#131](https://github.com/DavideCarvalho/nestjs-notifications/pull/131) [`0523282`](https://github.com/DavideCarvalho/nestjs-notifications/commit/0523282bc72604dac66b38e5e96f45eeb4c5ae67) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Keep the library's tables in a database schema of their own (on MySQL, a database) with a `schema` option. Every statement names the schema; `search_path` is never used. The schema is created at boot when it's missing, and SQLite with `schema` fails at boot. Without `schema`, nothing changes.

  - **TypeORM / MikroORM:** `TypeOrmNotificationStoreModule.forFeature({ schema })`, `TypeOrmPendingDigestStoreModule.forFeature({ schema })` (same for MikroORM), with `notificationEntity({ schema })`, `pendingDigestEntity({ schema })` and `digestWindowEntity({ schema })` to register in the ORM. The migration helpers and `notificationsManagedTables` take `{ schema }` too. MikroORM keeps its schema marker table in the schema and takes a per-schema heal lock.
  - **Drizzle:** the store modules take `schema` as shorthand for `tables: createNotificationTables({ schema })`. `'public'` is refused with a clear message, and the schema is created only when missing.
  - **Prisma:** the store runs no SQL of its own; the docs show the `@@schema` setup.

## 0.4.0

### Minor Changes

- [#129](https://github.com/DavideCarvalho/nestjs-notifications/pull/129) [`d7fcbe6`](https://github.com/DavideCarvalho/nestjs-notifications/commit/d7fcbe69693ba2894793d01ad0ed875ce4bd1f74) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** require Node.js 24 or newer. Every package now declares `engines.node` `>=24` (none declared it before). CI tests on Node 24 and 26.

  Also removed (see Reference → Upgrading in the docs):

  - `@dudousxd/nestjs-notifications-core`: the `TenantScopedNotifier` type, a deprecated alias of `ScopedNotifier`. Rename it.

## 0.3.0

### Minor Changes

- [#124](https://github.com/DavideCarvalho/nestjs-notifications/pull/124) [`b6ba0bc`](https://github.com/DavideCarvalho/nestjs-notifications/commit/b6ba0bc0395c5d122353981e123cc748dc3c3d5c) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `forRootAsync({ connectionName, useFactory? })` on both Drizzle store modules: the `@nestjs/drizzle` connection name is given statically, and the optional factory resolves `tables`. Returning `db` from that factory as well throws.

## 0.2.0

### Minor Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - `DrizzleNotificationStoreModule.forRoot({ connectionName })` and `DrizzlePendingDigestStoreModule.forRoot({ connectionName })` use a database registered with `@nestjs/drizzle`'s `DrizzleModule` (token `getDrizzleToken(connectionName)`; optional peer). `db` keeps working; `forRootAsync`'s factory returns `{ db, tables? }`.

### Patch Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix packages that could be published without files their `exports` point to. The two tsup passes (ESM, CJS) no longer each clean `dist/` while running at the same time; `dist/` is cleaned once before the build. A new `check:exports` step (also `prepack`) fails the release if any `exports`/`main`/`types` path is missing.

## 0.1.2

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

## 0.1.1

### Patch Changes

- [#100](https://github.com/DavideCarvalho/nestjs-notifications/pull/100) [`b9a1946`](https://github.com/DavideCarvalho/nestjs-notifications/commit/b9a1946a4e6ac6ce7253112c8d95f1e0459bf414) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Republish from CI through npm trusted publishing (OIDC) so the release carries a provenance attestation; 0.1.0 was a one-time manual first publish.

## 0.1.0

### Minor Changes

- [#96](https://github.com/DavideCarvalho/nestjs-notifications/pull/96) [`9e6f15f`](https://github.com/DavideCarvalho/nestjs-notifications/commit/9e6f15f99b8d0446e866d6ee068da28ad19a4d8d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - New package: `@dudousxd/nestjs-notifications-database-drizzle` — a Drizzle ORM (Postgres) adapter for the database channel and the digest feature, alongside the TypeORM / MikroORM / Prisma adapters.

  - `DrizzleNotificationStore` implements the full `NotificationStore` SPI (incl. `deleteOwned` / `markAsReadOwned` / `findById`, pushed-down `paginateForNotifiable`, `prune`, and an atomic `INSERT … ON CONFLICT` `upsert`).
  - `DrizzlePendingDigestStore` implements `PendingDigestStore`; the window lock is `ON CONFLICT DO NOTHING RETURNING` (at most once per window under concurrent schedulers).
  - `createNotificationTables({ tableNames, schema })` returns the tables as `pgTable`s for your drizzle-kit schema; `ensureSchema()` / `notificationsSchemaDdl()` / `pendingDigestSchemaDdl()` for non-drizzle-kit setups; `notificationsManagedTables()`.
  - `DrizzleNotificationStoreModule` / `DrizzlePendingDigestStoreModule` with `forRoot({ db, tables })`, `forRootAsync(...)` and `forFeature()`.
  - Runs the shared store contracts on PGlite by default and on real Postgres in `pnpm test:db`.

# @dudousxd/nestjs-notifications-client

## 1.1.0

### Minor Changes

- [#136](https://github.com/DavideCarvalho/nestjs-notifications/pull/136) [`25e986e`](https://github.com/DavideCarvalho/nestjs-notifications/commit/25e986e26f25c635532eaea20de4484b65601969) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Quiet updates and dismissed notifications, for rows that are updated in place with `databaseKey`.
  
  - **`renotify()`** on a notification: return `false` and the update keeps a read row read. Without it, every update still makes the row unread again.
  - **`dismiss`** hides a notification for good: it leaves the lists and the unread count, and later updates never bring it back. Available as `POST /notifications/:id/dismiss`, `NotificationsQueryService.dismiss()`, `client.dismiss()`, `useNotifications().dismiss`, the new `dismissible` prop and `renderItem` context of `<Inbox/>`, `notificationMutations.dismiss` and the generated client.
  - **`prune({ onlyRead: true })`** also deletes dismissed rows.
  - **Custom stores** keep working: `NotificationStore.dismiss` is optional, and the route answers `501` without it.
  
  **New column.** The SQL adapters store it in a nullable `dismissed_at` (`dismissedAt` in TypeORM). With `autoCreateSchema` the next boot adds it (TypeORM, MikroORM, Drizzle). **If you run your own migrations, add the column before deploying this version**, because every inbox query reads it. With Prisma nothing changes until you add `dismissedAt DateTime?` to the model and pass `dismissals: true`.

## 1.0.0

### Major Changes

- [#134](https://github.com/DavideCarvalho/nestjs-notifications/pull/134) [`8d4ce50`](https://github.com/DavideCarvalho/nestjs-notifications/commit/8d4ce50ca90ad37c59b0db3d60637da34d46ffee) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 0.10.0

### Minor Changes

- [#132](https://github.com/DavideCarvalho/nestjs-notifications/pull/132) [`45a9292`](https://github.com/DavideCarvalho/nestjs-notifications/commit/45a92923133aebe9c569dac92772bd05bcfd23bc) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Follows the Aviary list API of the inbox endpoints. `list({ page, size, types })` sends `page`/`size`/`filter[type]` and resolves `{ data, meta: { total, perPage, currentPage, lastPage, firstPage } }` (was `{ items, meta: { page, perPage, total, lastPage } }`; `perPage` is now `size`). `unread()` and `unreadCount()` send `filter[type]`; `unread()` still resolves an array, unwrapped from the server's `{ data }`. The `tanstack` entry adds `notificationQueries.infiniteList()` and `nextNotificationsPage`, a `getNextPageParam` for the new `meta`.

## 0.9.0

### Minor Changes

- [#129](https://github.com/DavideCarvalho/nestjs-notifications/pull/129) [`d7fcbe6`](https://github.com/DavideCarvalho/nestjs-notifications/commit/d7fcbe69693ba2894793d01ad0ed875ce4bd1f74) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** require Node.js 24 or newer. Every package now declares `engines.node` `>=24` (none declared it before). CI tests on Node 24 and 26.

  Also removed (see Reference → Upgrading in the docs):

  - `@dudousxd/nestjs-notifications-core`: the `TenantScopedNotifier` type, a deprecated alias of `ScopedNotifier`. Rename it.

## 0.8.1

### Patch Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix packages that could be published without files their `exports` point to. The two tsup passes (ESM, CJS) no longer each clean `dist/` while running at the same time; `dist/` is cleaned once before the build. A new `check:exports` step (also `prepack`) fails the release if any `exports`/`main`/`types` path is missing.

## 0.8.0

### Minor Changes

- 6546884: `client.list()`/`unread()`/`unreadCount()` accept a `types?: string[]` filter, sent as the comma-separated `?type=` query param the backend splits/trims (empty/absent = no filter, omits the param). `notificationKeys.unread()`/`unreadCount()` now take an optional `NotificationsFilterParams` and always append it (even `{}`) to the query key, matching the existing `list()` key shape — a minor change to the emitted cache-key shape for consumers pinning exact key arrays.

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

## 0.6.0

### Minor Changes

- f710348: `createNotificationsClient` accepts a `path` option (default `'notifications'`) — the resource segment appended to `baseUrl`. Set it when the host mounts `createNotificationsController({ path })` at a non-default path (e.g. to avoid colliding with a `/notifications` page route under a shared global prefix).

## 0.5.0

### Minor Changes

- 461bcaf: `subscribeNotificationsStream` / `useNotificationsStream` now accept an optional `credentials` (`RequestCredentials`), forwarded to `fetch`. Defaults to `'include'` (unchanged behavior); pass `'same-origin'`/`'omit'` to opt out of sending cookies.

## 0.4.0

### Minor Changes

- 93bc116: Add an SSE stream subscription to the SDK — the one piece codegen can't generate (it does request/response, not streaming).

  - `subscribeNotificationsStream({ url, onUpdate, headers?, fetch?, ... })` (client): framework-agnostic core. Uses `fetch` (not `EventSource`) so requests carry auth headers, parses SSE frames, ignores heartbeats, and reconnects with exponential backoff. Returns an unsubscribe function.
  - `useNotificationsStream({ url, onUpdate, headers?, ... })` (react): thin React wrapper. Query-library agnostic — you decide what `onUpdate` does (e.g. invalidate TanStack queries), so the package gains no query-library dependency. Callbacks are read through refs, so fresh closures don't reconnect.

  The `headers: () => Record<string, string>` shape mirrors a fetch-client's dynamic-headers option, so you can pass the same auth function you give your HTTP client and configure credentials once.

## 0.3.0

### Minor Changes

- a177275: Inbox pagination now uses a conventional `meta` envelope — `{ items, meta: { page, perPage, total, lastPage } }` — instead of flat `{ items, page, perPage, total }`. This matches the pagination shape nestjs-codegen's generated `infiniteQueryOptions()` expects, so a frontend gets working infinite scroll over the inbox with zero hand-written glue (and `lastPage` makes "has more" explicit). Breaking for readers of `PaginatedNotifications` — read `result.meta.*`.

## 0.2.0

### Minor Changes

- 39b9152: New @dudousxd/nestjs-notifications-client package: framework-neutral headless SDK for the notifications read API + SSE stream (createNotificationsClient, client.subscribe), plus TanStack Query option factories at the /tanstack subpath (notificationKeys, notificationQueries, notificationMutations).

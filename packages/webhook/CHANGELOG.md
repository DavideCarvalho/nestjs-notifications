# @dudousxd/nestjs-notifications-webhook

## 1.0.0

### Major Changes

- [#134](https://github.com/DavideCarvalho/nestjs-notifications/pull/134) [`8d4ce50`](https://github.com/DavideCarvalho/nestjs-notifications/commit/8d4ce50ca90ad37c59b0db3d60637da34d46ffee) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Refresh dependencies to their latest versions and promote every package still at 0.x to 1.0.0.

## 0.8.0

### Minor Changes

- [#129](https://github.com/DavideCarvalho/nestjs-notifications/pull/129) [`d7fcbe6`](https://github.com/DavideCarvalho/nestjs-notifications/commit/d7fcbe69693ba2894793d01ad0ed875ce4bd1f74) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking:** require Node.js 24 or newer. Every package now declares `engines.node` `>=24` (none declared it before). CI tests on Node 24 and 26.

  Also removed (see Reference → Upgrading in the docs):

  - `@dudousxd/nestjs-notifications-core`: the `TenantScopedNotifier` type, a deprecated alias of `ScopedNotifier`. Rename it.

## 0.7.1

### Patch Changes

- [#124](https://github.com/DavideCarvalho/nestjs-notifications/pull/124) [`b6ba0bc`](https://github.com/DavideCarvalho/nestjs-notifications/commit/b6ba0bc0395c5d122353981e123cc748dc3c3d5c) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - A subscription delivery's `webhook-id` no longer collides for distinct idempotency keys: a key that isn't header-safe or would exceed 128 characters is hashed (`msgh_<sha256>`) instead of having characters replaced by `_` and being truncated, which reported the second delivery as `duplicate`. Short, safe keys (outbox message ids) keep `msg_<key>`. Direct delivery now caches one `HttpWebhookTransport` per tenant, rebuilt only when that tenant's `delivery` options change, so a resolver returning a fresh object per call no longer builds a transport per send.

## 0.7.0

### Minor Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Outbox redeliveries no longer repeat channels that already completed, and a retried webhook subscription delivery no longer dispatches its event twice.

  - `OutboxNotificationHandler` records every channel that doesn't fail in the outbox inbox store (consumer `aviary.notifications:<channel>`, id `<outbox message id>:<notifiable type>#<id>`). A redelivery (a `failFast` retry, a crash, a lost lease) skips the recorded channels and reports them as `suppressed`. The records are durable with a SQL inbox store (`PostgresOutboxStore`, `MySqlOutboxStore`) and in-process with the in-memory default; `OutboxInbox.prune()` removes them.
  - `ChannelRunner.run()` takes an optional `ChannelCompletionLog` (`isComplete(channel)`, `markComplete(channel)`), the hook the handler uses; custom dispatchers that redeliver whole jobs can pass their own.
  - Webhook subscription delivery with an `idempotencyKey` records its `webhook-id` through `OutboxInbox.processInTransaction()` in the dispatch transaction (consumer `WEBHOOK_DISPATCH_CONSUMER`). A retry dispatches nothing and responds `{ id, duplicate: true }` (`WebhookAlreadyDispatched`) instead of adding the same id to the outbox again.

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - **Breaking.** Webhook delivery builds on `@nestjs/webhooks` (peer ~0.0.4, Nest `^12`).

  - Direct-URL delivery POSTs through `HttpWebhookTransport`: https only, every resolved address checked and pinned, redirects never followed. `delivery` passes its options (`allowHttp`, `allowPrivateNetworks`, `allowedAddresses`, `ca`, …); `transport` overrides it (e.g. `InMemoryWebhookTransport` in tests).
  - `signing: 'standard'` signs with Standard Webhooks headers, verifiable with `@VerifyWebhook()`; `sha256=` stays the default. The `webhook-id` is the delivery's idempotency key when present.
  - Subscription delivery: return `new WebhookEvent(type, data)` and it is dispatched with `Webhooks.dispatch(tx, { type, data, tenant })` (needs `WebhooksModule`, `OutboxModule` and `forRoot({ transaction })`).
  - Removed: `WebhookMessage.method()`/`methodValue` (always POST), the `redirect` option. Headers are sent lower-case; the channel returns `{ id, statusCode }`; `timeoutMs` defaults to 15000.

  Migration: drop `redirect` and `.method()`; for http or private targets in development, set `delivery: { allowHttp: true, allowPrivateNetworks: true }`.

### Patch Changes

- [#123](https://github.com/DavideCarvalho/nestjs-notifications/pull/123) [`ee86c5c`](https://github.com/DavideCarvalho/nestjs-notifications/commit/ee86c5ca946ece15f5213beb475eda81514b667d) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Fix packages that could be published without files their `exports` point to. The two tsup passes (ESM, CJS) no longer each clean `dist/` while running at the same time; `dist/` is cleaned once before the build. A new `check:exports` step (also `prepack`) fails the release if any `exports`/`main`/`types` path is missing.

## 0.6.0

### Minor Changes

- [#97](https://github.com/DavideCarvalho/nestjs-notifications/pull/97) [`8097859`](https://github.com/DavideCarvalho/nestjs-notifications/commit/809785954115a286c9a58849e6464554aef72764) Thanks [@DavideCarvalho](https://github.com/DavideCarvalho)! - Webhook channel hardening:

  - **Fix:** `WebhookChannelModule.forRoot()` now accepts and forwards `secret` and `signatureHeader`. The docs showed `forRoot({ secret })` turning on HMAC signing, but the module dropped both options, so signing only worked through `resolveOptions`.
  - New `timeoutMs` option. It aborts a request that takes too long, so a hung receiver no longer holds the delivery indefinitely.
  - New `redirect` option (`'follow'` by default, or `'error'` / `'manual'`). Use `'error'` when webhook URLs come from users, so a 3xx can't bounce the signed request to another host.
  - Core: `postJson` gains optional `timeoutMs` / `redirect`. Both are additive, and the defaults are unchanged.

## 0.5.2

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

## 0.5.1

### Patch Changes

- 9402607: Internal refactors (behavior-preserving): extract a shared `BaseChannel` + common HTTP helpers to dedupe the 8 channel adapters, and add a `defineChannelModule` factory that the simple HTTP channels (slack/discord/teams/telegram/webhook) delegate to.

## 0.5.0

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

## 0.4.0

### Minor Changes

- 67db54f: Sign webhook requests with HMAC-SHA256 — set a `secret` and every request gets an `X-Signature-256: sha256=<hex>` header (header name configurable, per-tenant secrets via `resolveOptions`).

## 0.3.0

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

## 0.2.1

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

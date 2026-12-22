# Performance sweep, 2026-12

Baseline: `c7d163c` (`main`). Branch: `perf/2026-12`. Node 24.22.2, 8 shared cores, Postgres 16, Redis 7.
No provider is ever called: the only channel is the database one, and queued jobs are not delivered.

Times are `median [min-max]` of 5 interleaved rounds (baseline and branch alternating first), each
round being the median of its own samples. The machine was busy: trust the counts first, and a time
only where the ranges don't overlap. Counts were the same in every round.

## Stores (`bench/stores.mjs`)

200,000 notifications of 40 users: 5,000 each, 1,000 of them unread. "Pages read" is the 8 KiB
buffers `EXPLAIN (ANALYZE, BUFFERS)` reports for the operation's `SELECT`s.

| adapter | operation | statements | rows read | pages read | ms before | ms after |
|---|---|---|---|---|---|---|
| typeorm | sendNow to 1000 recipients | 4000 → **20** | 1000 → **0** | 4000 → **0** | 1075.25 [738.38-1564.89] | 217.35 [122.30-222.71] |
| typeorm | sendNow to one recipient | 4 → **1** | 1 → **0** | 4 → **0** | 3.30 [2.43-7.08] | 3.18 [1.48-14.51] |
| typeorm | unread count, 1,000 unread of 5,000 | 1 | 1 | 5037 → **3** | 5.46 [2.74-17.28] | 0.77 [0.55-2.52] |
| typeorm | inbox page of 20 | 2 | 21 | 63 → **32** | 1.68 [1.45-7.41] | 3.11 [1.43-8.07] |
| typeorm | inbox page of 20, tenant + shared rows | 1 → **2** | 5000 → **21** | 5073 → **5041** | 33.97 [28.81-51.97] | 8.62 [8.33-23.14] |
| typeorm | unread count, tenant + shared rows | 1 | 1000 → **1** | 5073 → **1002** | 9.68 [8.46-14.72] | 1.62 [0.76-6.00] |
| typeorm | mark one read | 1 | 0 | 0 | 2.95 [1.75-4.93] | 2.46 [1.91-14.90] |
| mikro-orm | sendNow to 1000 recipients | 3000 → **20** | 0 | 0 | 647.47 [514.32-655.05] | 174.79 [107.21-258.54] |
| mikro-orm | sendNow to one recipient | 3 → **1** | 0 | 0 | 2.58 [2.22-4.07] | 2.15 [1.75-7.04] |
| mikro-orm | unread count, 1,000 unread of 5,000 | 1 | 1 | 5037 → **3** | 6.86 [5.20-7.63] | 1.37 [0.94-2.46] |
| mikro-orm | inbox page of 20 | 2 | 21 | 63 → **32** | 2.36 [1.36-2.54] | 2.85 [2.36-6.91] |
| mikro-orm | inbox page of 20, tenant + shared rows | 1 → **2** | 5000 → **21** | 5073 → **5041** | 65.07 [50.74-69.18] | 11.26 [9.23-12.61] |
| mikro-orm | unread count, tenant + shared rows | 1 | 1000 → **1** | 5073 → **1002** | 19.34 [15.77-19.87] | 2.02 [0.95-3.73] |
| mikro-orm | mark one read | 1 | 0 | 0 | 2.42 [1.87-4.46] | 2.83 [1.65-6.00] |
| drizzle | sendNow to 1000 recipients | 1000 → **20** | 0 | 0 | 505.02 [345.63-590.75] | 239.38 [173.93-384.97] |
| drizzle | sendNow to one recipient | 1 | 0 | 0 | 2.62 [1.59-4.92] | 3.22 [2.46-7.44] |
| drizzle | unread count, 1,000 unread of 5,000 | 1 | 1 | 5037 → **3** | 6.77 [4.47-8.17] | 0.83 [0.66-3.29] |
| drizzle | inbox page of 20 | 2 | 21 | 63 → **32** | 1.51 [1.42-2.18] | 1.38 [1.00-10.03] |
| drizzle | inbox page of 20, tenant + shared rows | 1 → **2** | 5000 → **21** | 5073 → **5041** | 33.24 [32.04-65.79] | 11.59 [9.01-14.91] |
| drizzle | unread count, tenant + shared rows | 1 | 1000 → **1** | 5073 → **1002** | 14.23 [11.18-48.31] | 2.31 [1.41-5.19] |
| drizzle | mark one read | 1 | 0 | 0 | 3.11 [1.97-8.89] | 2.82 [2.54-12.17] |

- A send to many inserts its rows in batches of up to 50. On Drizzle the time ranges overlap: only the
  statement count is claimed there.
- The unread count reads `notifications_unread_idx` alone.
- "Tenant + shared rows" is tenancy with `nullRows: 'shared'`: filtered in SQL now, not in memory. The
  page's total still counts over every row of the user, so its pages barely change.
- No better: one page of a plain inbox, a send to one recipient (fewer statements on TypeORM and
  MikroORM, but overlapping times), and marking one read. The latter now also updates the unread index.
- Prisma has the same changes, checked by mocked unit tests only.

## Queues and SSE (`bench/queues.mjs`)

| operation | Redis commands | ms before | ms after | CPU ms before | CPU ms after |
|---|---|---|---|---|---|
| sendAsync to 1000 recipients | 1000 lpush → **2 lpush** | 21.66 [17.08-26.46] | 6.04 [5.44-11.31] | 18.88 [16.21-19.16] | 4.78 [4.52-6.33] |
| promote 1000 due jobs | 1000 zrem, 1 zrangebyscore, 1000 lpush → **5 zrem, 6 eval, 6 zrangebyscore, 5 lpush** | 190.99 [138.08-210.81] | 4.43 [2.47-9.68] | 58.20 [52.12-78.07] | 0.79 [0.48-0.99] |
| SSE node: 5,000 messages, 1% for its users | 0 | 313.59 [298.52-340.74] | 15.18 [13.68-55.87] | 295.96 [287.31-302.64] | 15.54 [12.51-24.89] |

- Redis also counts the commands a script runs: promoting 1,000 jobs is 6 round trips (the `eval`s),
  against 2,001.
- The SSE row is one node decoding messages, on 1% of which it has a connected user.
- BullMQ already enqueued in bulk (`addBulk`, 500 jobs per call); only its failure handling changed.
- Preference lookups were already one read per recipient and delivery. The library ships no SQL
  preference store to batch them against.

## Reproduce

```sh
git worktree add ../base c7d163c && (cd ../base && pnpm install && pnpm build)
pnpm build
PG_URL=postgres://postgres:pw@127.0.0.1:5432/postgres node bench/compare.mjs ../base stores.mjs
REDIS_URL=redis://127.0.0.1:6379 node bench/compare.mjs ../base queues.mjs
```

Point both at throwaway servers: they create databases and keys, and leave them.

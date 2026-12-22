# `perf/next-major`: breaking performance changes

On top of `perf/2026-12`. No PR; for a future major of `@dudousxd/nestjs-notifications-sse`.

## One Redis channel per stream key

`RedisSseBackplane` published everything on one channel, so every node received every notification and
dropped those for users connected elsewhere. Each stream key now has its own channel, and a node
subscribes only while it holds a stream for that key.

`REDIS_URL=... node bench/sse-nodes.mjs`: 4 nodes, 1,000 connected users, one notification to each.

| | `main` | `perf/2026-12` | `perf/next-major` |
|---|---|---|---|
| messages Redis sends to the nodes | 4,000 | 4,000 | **1,000** |

Every user got exactly one message in each case. With N nodes the old design sends N messages per
notification; this one sends one per node holding a stream of the recipient. CPU and time did not
separate from `perf/2026-12`, which already skips decoding the messages it drops: the gain is network
traffic and Redis output, and it grows with the number of nodes.

What breaks:

- **Wire format.** The channel is `<prefix>:<key>` and the payload is the message alone. Nodes of both
  versions don't hear each other: deploy them together, or stop SSE during the rollout.
- **`SseBackplane`** requires `listen(key)` and `unlisten(key)`; `subscribe()` lost its `wants` argument.
- **`RedisPubSubClient`** requires `unsubscribe(channel)`. `ioredis` has it.
- Redis holds one subscription per connected user and node, and a `SUBSCRIBE` runs per new stream. A
  notification published in the round trip between a stream opening and that `SUBSCRIBE` is not
  pushed; it is in the inbox, like anything published just before the stream opened.

## Considered, not done

- Capped totals for the inbox page (its `COUNT` still reads every row of the user under a tenant with
  shared rows): it changes `meta.total` and `lastPage`, which the React inbox shows.
- Concurrent deliveries in the Redis worker: it would reorder jobs.

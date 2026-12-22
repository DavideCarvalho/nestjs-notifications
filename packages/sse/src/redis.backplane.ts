import type { SseBackplane, SseBackplaneMessage } from './backplane';

/**
 * The slice of an `ioredis`-style client this backplane uses. Pass real `ioredis` instances (or any
 * compatible client) — the package doesn't depend on `ioredis` itself, so you control the version
 * and connection. Use SEPARATE clients for publisher and subscriber: a subscriber connection enters
 * subscribe mode and can't issue regular commands.
 */
export interface RedisPubSubClient {
  publish(channel: string, message: string): unknown;
  // No callback param: `ioredis`'s `subscribe` is a variadic overload whose last argument is a
  // required callback, which a `callback?` here fails to match — forcing every caller to cast. The
  // backplane only ever calls `subscribe(channel)`, so the single-channel signature is enough and
  // lets a raw `ioredis` instance satisfy this interface with no cast.
  subscribe(channel: string): unknown;
  unsubscribe(channel: string): unknown;
  on(event: 'message', listener: (channel: string, message: string) => void): unknown;
  quit?(): unknown;
}

export interface RedisSseBackplaneOptions {
  /** Client used to publish (regular command mode). */
  publisher: RedisPubSubClient;
  /** Client used to subscribe (enters subscribe mode). Must be a different connection. */
  subscriber: RedisPubSubClient;
  /** Prefix of the pub/sub channels, one per stream key. Default `nestjs-notifications:sse`. */
  channel?: string;
}

const DEFAULT_CHANNEL = 'nestjs-notifications:sse';

/**
 * A Redis pub/sub {@link SseBackplane} with one channel per stream key (`<prefix>:<key>`). A node
 * subscribes only to the keys of its own connections, so a message travels to the nodes holding the
 * recipient's streams and to no other. Mirrors the common "writer pod / API pod" split.
 *
 * ```ts
 * import Redis from 'ioredis';
 * SseChannelModule.forRoot({
 *   backplane: new RedisSseBackplane({ publisher: new Redis(url), subscriber: new Redis(url) }),
 * });
 * ```
 *
 * `ioredis` subscribes again to its channels after a reconnect. A structurally-compatible client
 * without that behavior needs its own reconnect handling.
 */
export class RedisSseBackplane implements SseBackplane {
  private readonly publisher: RedisPubSubClient;
  private readonly subscriber: RedisPubSubClient;
  private readonly channel: string;

  constructor(options: RedisSseBackplaneOptions) {
    this.publisher = options.publisher;
    this.subscriber = options.subscriber;
    this.channel = options.channel ?? DEFAULT_CHANNEL;
  }

  publish(key: string, message: SseBackplaneMessage): void {
    this.publisher.publish(`${this.channel}:${key}`, JSON.stringify(message));
  }

  subscribe(handler: (key: string, message: SseBackplaneMessage) => void): void {
    const prefix = `${this.channel}:`;
    this.subscriber.on('message', (channel, raw) => {
      if (!channel.startsWith(prefix)) return;
      let message: SseBackplaneMessage;
      try {
        message = JSON.parse(raw) as SseBackplaneMessage;
      } catch {
        // Ignore malformed payloads — never let a bad message tear down the subscription.
        return;
      }
      handler(channel.slice(prefix.length), message);
    });
  }

  // One connection runs these in the order they are issued, so a stream that closes and reopens
  // ends up subscribed.
  listen(key: string): void {
    this.run(() => this.subscriber.subscribe(`${this.channel}:${key}`));
  }

  unlisten(key: string): void {
    this.run(() => this.subscriber.unsubscribe(`${this.channel}:${key}`));
  }

  /** A failed command must not become an unhandled rejection; the client reconnects on its own. */
  private run(command: () => unknown): void {
    void Promise.resolve(command()).catch(() => {});
  }

  close(): void {
    this.publisher.quit?.();
    this.subscriber.quit?.();
  }
}

/**
 * Builds a {@link RedisSseBackplane} from a client factory instead of two pre-built clients. Owns
 * the "publisher and subscriber must be separate connections" rule (documented on
 * {@link RedisPubSubClient}) so a consumer can't accidentally pass the same client twice: a client
 * that has entered subscribe mode rejects regular commands — `ioredis` fails with
 * `"Connection in subscriber mode, only subscriber commands may be used"` — which is exactly the
 * footgun this factory prevents by calling `createClient()` twice.
 *
 * The consumer stays in charge of client construction/config (BYO style) — this package adds no
 * `ioredis` dependency; `createClient` returns anything satisfying {@link RedisPubSubClient}.
 *
 * ```ts
 * import Redis from 'ioredis';
 * SseChannelModule.forRoot({
 *   backplane: redisSseBackplane(() => new Redis(url)),
 * });
 * ```
 */
export function redisSseBackplane(
  createClient: () => RedisPubSubClient,
  options?: { channel?: string },
): RedisSseBackplane {
  return new RedisSseBackplane({
    publisher: createClient(),
    subscriber: createClient(),
    ...(options?.channel !== undefined ? { channel: options.channel } : {}),
  });
}

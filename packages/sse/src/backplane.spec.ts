import type { MessageEvent } from '@nestjs/common';
import { firstValueFrom, take } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { SseBackplane, SseBackplaneMessage } from './backplane';
import { type RedisPubSubClient, RedisSseBackplane, redisSseBackplane } from './redis.backplane';
import { SseHub } from './sse.hub';

/** A fake in-test backplane that loops published messages straight back to the handler. */
class LoopbackBackplane implements SseBackplane {
  private handler?: (key: string, message: SseBackplaneMessage) => void;
  readonly published: Array<{ key: string; message: SseBackplaneMessage }> = [];

  publish(key: string, message: SseBackplaneMessage): void {
    this.published.push({ key, message });
    this.handler?.(key, message);
  }
  subscribe(handler: (key: string, message: SseBackplaneMessage) => void): void {
    this.handler = handler;
  }
  readonly calls: string[] = [];
  listen(key: string): void {
    this.calls.push(`listen ${key}`);
  }
  unlisten(key: string): void {
    this.calls.push(`unlisten ${key}`);
  }
}

describe('SseHub with a backplane', () => {
  it('routes publishes through the backplane and delivers them back to local subscribers', async () => {
    const backplane = new LoopbackBackplane();
    const hub = new SseHub(backplane);
    await hub.onModuleInit();

    const received = firstValueFrom(hub.stream('user.1').pipe(take(1)));
    hub.publish('user.1', { hello: 'world' }, { event: 'notification' });

    expect(backplane.published).toHaveLength(1);
    expect(backplane.published[0]?.key).toBe('user.1');
    const event = (await received) as MessageEvent;
    expect(event).toEqual({ data: { hello: 'world' }, type: 'notification' });
  });

  it('listens to a key only while somebody here streams it', async () => {
    const backplane = new LoopbackBackplane();
    const hub = new SseHub(backplane);
    await hub.onModuleInit();
    const first = hub.stream('user.1').subscribe();
    const second = hub.stream('user.1').subscribe();
    first.unsubscribe();
    expect(backplane.calls).toEqual(['listen user.1']);
    second.unsubscribe();
    hub.stream('user.1').subscribe().unsubscribe();
    expect(backplane.calls).toEqual([
      'listen user.1',
      'unlisten user.1',
      'listen user.1',
      'unlisten user.1',
    ]);
  });

  it('closes the backplane on module destroy', async () => {
    const backplane = new LoopbackBackplane() as LoopbackBackplane & { close: () => void };
    backplane.close = vi.fn();
    const hub = new SseHub(backplane);
    await hub.onModuleDestroy();
    expect(backplane.close).toHaveBeenCalledOnce();
  });
});

describe('RedisSseBackplane', () => {
  function fakeClient(): RedisPubSubClient & {
    emit: (channel: string, raw: string) => void;
    published: Array<[string, string]>;
    channels: string[];
  } {
    let listener: ((channel: string, message: string) => void) | undefined;
    return {
      published: [],
      publish(channel, message) {
        this.published.push([channel, message]);
      },
      channels: [],
      subscribe(channel) {
        this.channels.push(channel);
      },
      unsubscribe(channel) {
        this.channels = this.channels.filter((c) => c !== channel);
      },
      on(_event, cb) {
        listener = cb;
      },
      emit(channel, raw) {
        listener?.(channel, raw);
      },
    };
  }

  it('publishes on the channel of the key, and hears only the keys it listens to', () => {
    const publisher = fakeClient();
    const subscriber = fakeClient();
    const bp = new RedisSseBackplane({ publisher, subscriber, channel: 'ch' });
    const handler = vi.fn();
    bp.subscribe(handler);
    expect(subscriber.channels).toEqual([]);
    bp.listen('acme:9');
    bp.listen('user.1');
    bp.unlisten('user.1');
    expect(subscriber.channels).toEqual(['ch:acme:9']);

    bp.publish('acme:9', { data: { y: 2 }, event: 'notification' });
    expect(publisher.published).toEqual([['ch:acme:9', '{"data":{"y":2},"event":"notification"}']]);
    subscriber.emit('ch:acme:9', publisher.published[0]?.[1] ?? '');
    subscriber.emit('other:acme:9', '{"data":1}');
    subscriber.emit('ch:acme:9', 'garbage{');
    expect(handler.mock.calls).toEqual([['acme:9', { data: { y: 2 }, event: 'notification' }]]);
  });

  it('survives a refused subscription', async () => {
    const subscriber = fakeClient();
    subscriber.subscribe = () => Promise.reject(new Error('closed'));
    const bp = new RedisSseBackplane({ publisher: fakeClient(), subscriber });
    bp.listen('a');
    await new Promise((resolve) => setTimeout(resolve, 1));
  });
});

describe('redisSseBackplane factory', () => {
  function fakeClient(): RedisPubSubClient & {
    emit: (channel: string, raw: string) => void;
    published: Array<[string, string]>;
    subscribedChannels: string[];
  } {
    let listener: ((channel: string, message: string) => void) | undefined;
    return {
      published: [],
      subscribedChannels: [],
      publish(channel, message) {
        this.published.push([channel, message]);
      },
      subscribe(channel) {
        this.subscribedChannels.push(channel);
      },
      unsubscribe() {},
      on(_event, cb) {
        listener = cb;
      },
      emit(channel, raw) {
        listener?.(channel, raw);
      },
    };
  }

  it('calls createClient exactly twice and produces a working backplane', () => {
    const clients = [fakeClient(), fakeClient()];
    const createClient = vi.fn(() => clients.shift() as ReturnType<typeof fakeClient>);

    const bp = redisSseBackplane(createClient, { channel: 'ch' });

    expect(createClient).toHaveBeenCalledTimes(2);
    expect(bp).toBeInstanceOf(RedisSseBackplane);
  });

  it('uses the FIRST created client for publish and the SECOND for subscribe', () => {
    const publisherClient = fakeClient();
    const subscriberClient = fakeClient();
    const createClient = vi
      .fn()
      .mockReturnValueOnce(publisherClient)
      .mockReturnValueOnce(subscriberClient);

    const bp = redisSseBackplane(createClient, { channel: 'ch' });

    bp.publish('user.1', { data: { x: 1 } });
    expect(publisherClient.published).toHaveLength(1);
    expect(subscriberClient.published).toHaveLength(0);

    const handler = vi.fn();
    bp.subscribe(handler);
    bp.listen('user.1');
    expect(subscriberClient.subscribedChannels).toEqual(['ch:user.1']);
    expect(publisherClient.subscribedChannels).toEqual([]);

    subscriberClient.emit('ch:user.1', JSON.stringify({ data: { x: 1 } }));
    expect(handler).toHaveBeenCalledWith('user.1', { data: { x: 1 } });
  });
});

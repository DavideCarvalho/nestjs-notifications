import type { NotificationJob, NotificationSerializer } from '@dudousxd/nestjs-notifications-core';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_KEY, DEFAULT_SCHEDULED_KEY, type RedisDispatcherOptions } from './options';
import { RedisNotificationDispatcher } from './redis.dispatcher';

describe('RedisNotificationDispatcher', () => {
  const serialized = {
    notifiable: { type: 'User', id: 1 },
    notification: { name: 'Welcome', data: {} },
    channels: ['mail'],
  };
  const job: NotificationJob = {
    notifiable: {
      routeNotificationFor: () => 'a',
      toNotifiableRef: () => ({ type: 'User', id: 1 }),
    },
    notification: { via: () => ['mail'] },
    channels: ['mail'],
  };

  it('lpushes the JSON-serialized job onto the default key', async () => {
    const client = {
      lpush: vi.fn().mockResolvedValue(1),
      zadd: vi.fn().mockResolvedValue(1),
    } as unknown as Redis;
    const serializer = {
      serialize: vi.fn().mockReturnValue(serialized),
    } as unknown as NotificationSerializer;
    const options: RedisDispatcherOptions = { connection: 'redis://localhost:6379' };

    const dispatcher = new RedisNotificationDispatcher(client, serializer, options);
    await dispatcher.dispatch(job);

    expect(serializer.serialize).toHaveBeenCalledWith(job);
    expect(client.lpush).toHaveBeenCalledWith(DEFAULT_KEY, JSON.stringify(serialized));
  });

  it('honors a custom key', async () => {
    const client = {
      lpush: vi.fn().mockResolvedValue(1),
      zadd: vi.fn().mockResolvedValue(1),
    } as unknown as Redis;
    const serializer = {
      serialize: vi.fn().mockReturnValue(serialized),
    } as unknown as NotificationSerializer;
    const options: RedisDispatcherOptions = {
      connection: 'redis://localhost:6379',
      key: 'custom:jobs',
    };

    const dispatcher = new RedisNotificationDispatcher(client, serializer, options);
    await dispatcher.dispatch(job);

    expect(client.lpush).toHaveBeenCalledWith('custom:jobs', JSON.stringify(serialized));
  });

  describe('delayed jobs', () => {
    beforeEach(() => vi.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z')));
    afterEach(() => vi.useRealTimers());

    it('ZADDs a delayed job into the scheduled set scored by absolute fire time', async () => {
      const client = {
        lpush: vi.fn().mockResolvedValue(1),
        zadd: vi.fn().mockResolvedValue(1),
      } as unknown as Redis;
      const serializer = {
        serialize: vi.fn().mockReturnValue(serialized),
      } as unknown as NotificationSerializer;
      const options: RedisDispatcherOptions = { connection: 'redis://localhost:6379' };

      const dispatcher = new RedisNotificationDispatcher(client, serializer, options);
      await dispatcher.dispatch({ ...job, delay: 5000 });

      const fireAt = Date.parse('2026-01-01T00:00:00Z') + 5000;
      expect(client.zadd).toHaveBeenCalledWith(
        DEFAULT_SCHEDULED_KEY,
        fireAt,
        JSON.stringify(serialized),
      );
      // It must NOT go straight onto the ready list.
      expect(client.lpush).not.toHaveBeenCalled();
    });
  });

  describe('dispatchMany()', () => {
    const jobs = (count: number, over: (i: number) => Partial<NotificationJob> = () => ({})) =>
      Array.from({ length: count }, (_, i) => ({ ...job, queue: String(i), ...over(i) }));
    const setup = () => {
      const lpush = vi.fn().mockResolvedValue(1);
      const zadd = vi.fn().mockResolvedValue(1);
      const serializer = {
        serialize: vi.fn((j: NotificationJob) => {
          if (j.queue === 'bad') throw new Error('cannot serialize');
          return { n: j.queue };
        }),
      } as unknown as NotificationSerializer;
      const dispatcher = new RedisNotificationDispatcher(
        { lpush, zadd } as unknown as Redis,
        serializer,
        { connection: 'redis://localhost:6379' },
      );
      const pushed = () =>
        lpush.mock.calls.flatMap(([, ...rest]) => rest.map((p) => JSON.parse(p).n));
      const serialized = () => vi.mocked(serializer.serialize).mock.calls.length;
      return { lpush, zadd, dispatcher, pushed, serialized };
    };

    it('pushes every job in order with one command per 500, delayed ones apart', async () => {
      const { lpush, zadd, dispatcher, pushed } = setup();
      await dispatcher.dispatchMany(jobs(1201, (i) => (i === 3 ? { delay: 5000 } : {})));
      expect(lpush).toHaveBeenCalledTimes(3);
      expect(pushed()).toEqual(
        Array.from({ length: 1201 }, (_, i) => String(i)).filter((n) => n !== '3'),
      );
      expect(zadd).toHaveBeenCalledExactlyOnceWith(
        DEFAULT_SCHEDULED_KEY,
        expect.any(Number),
        '{"n":"3"}',
      );
    });

    it('serializes a chunk only once the previous one is sent', async () => {
      const { lpush, zadd, dispatcher, serialized } = setup();
      const atCommand: number[] = [];
      for (const command of [lpush, zadd]) {
        command.mockImplementation(async () => atCommand.push(serialized()));
      }
      await dispatcher.dispatchMany(jobs(1200));
      await dispatcher.dispatchMany(jobs(600, () => ({ delay: 5000 })));
      expect(atCommand).toEqual([500, 1000, 1200, 1700, 1800]);
    });

    it('still pushes the others when one job cannot be serialized or one command fails', async () => {
      const { lpush, dispatcher, pushed } = setup();
      await expect(
        dispatcher.dispatchMany(jobs(4, (i) => (i === 1 ? { queue: 'bad' } : {}))),
      ).rejects.toThrow('cannot serialize');
      expect(pushed()).toEqual(['0', '2', '3']);

      lpush.mockClear();
      lpush.mockRejectedValueOnce(new Error('timeout'));
      await expect(dispatcher.dispatchMany(jobs(700))).rejects.toThrow('timeout');
      // The failed command is not repeated: Redis may have run it.
      expect(lpush).toHaveBeenCalledTimes(2);
      expect(pushed()).toHaveLength(700);
    });
  });
});

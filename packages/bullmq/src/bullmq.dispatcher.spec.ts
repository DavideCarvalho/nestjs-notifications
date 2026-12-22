import type { NotificationJob, NotificationSerializer } from '@dudousxd/nestjs-notifications-core';
import type { Queue } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { BullmqNotificationDispatcher } from './bullmq.dispatcher';
import type { BullmqDispatcherOptions } from './options';

const serialized = {
  notifiable: { type: 'User', id: 1 },
  notification: { name: 'Welcome', data: {} },
  channels: ['mail'],
};

function makeDeps(options?: BullmqDispatcherOptions) {
  const queue = {
    add: vi.fn().mockResolvedValue(undefined),
    addBulk: vi.fn().mockResolvedValue([]),
  } as unknown as Queue;
  const serializer = {
    serialize: vi.fn().mockReturnValue(serialized),
  } as unknown as NotificationSerializer;
  const dispatcher = new BullmqNotificationDispatcher(queue, serializer, options);
  return { queue, serializer, dispatcher };
}

const job: NotificationJob = {
  notifiable: {
    routeNotificationFor: () => 'a',
    toNotifiableRef: () => ({ type: 'User', id: 1 }),
  },
  notification: { via: () => ['mail'] },
  channels: ['mail'],
};

describe('BullmqNotificationDispatcher', () => {
  it('serializes the job and enqueues it with default retry/backoff options', async () => {
    const { queue, serializer, dispatcher } = makeDeps();

    await dispatcher.dispatch(job);

    expect(serializer.serialize).toHaveBeenCalledWith(job);
    expect(queue.add).toHaveBeenCalledWith('send', serialized, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
    });
  });

  it('applies configured attempts/backoff/removeOnComplete/removeOnFail', async () => {
    const { queue, dispatcher } = makeDeps({
      attempts: 5,
      backoff: { type: 'fixed', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: 100,
    });

    await dispatcher.dispatch(job);

    expect(queue.add).toHaveBeenCalledWith('send', serialized, {
      attempts: 5,
      backoff: { type: 'fixed', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: 100,
    });
  });

  it('leaves defaults unchanged for unspecified options', async () => {
    const { queue, dispatcher } = makeDeps({ removeOnComplete: true });

    await dispatcher.dispatch(job);

    expect(queue.add).toHaveBeenCalledWith('send', serialized, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
    });
  });

  it('preserves scheduled delay alongside configured options', async () => {
    const { queue, dispatcher } = makeDeps({ attempts: 2 });

    await dispatcher.dispatch({ ...job, delay: 5000 });

    expect(queue.add).toHaveBeenCalledWith('send', serialized, {
      attempts: 2,
      backoff: { type: 'exponential', delay: 1000 },
      delay: 5000,
    });
  });

  it('dispatchMany() enqueues a large send in a few addBulk calls instead of one add per job', async () => {
    const { queue, dispatcher } = makeDeps({ attempts: 2 });
    const jobs = Array.from({ length: 1200 }, (_, i) => ({ ...job, delay: i === 0 ? 5000 : 0 }));

    await dispatcher.dispatchMany(jobs);

    expect(queue.add).not.toHaveBeenCalled();
    const calls = vi.mocked(queue.addBulk).mock.calls.map(([bulk]) => bulk);
    expect(calls.map((bulk) => bulk.length)).toEqual([500, 500, 200]);
    expect(calls[0]?.[0]).toEqual({
      name: 'send',
      data: serialized,
      opts: { attempts: 2, backoff: { type: 'exponential', delay: 1000 }, delay: 5000 },
    });
    expect(calls[0]?.[1]?.opts).toEqual({
      attempts: 2,
      backoff: { type: 'exponential', delay: 1000 },
    });
  });

  it('dispatchMany() still enqueues the others when a job or a chunk fails, then throws', async () => {
    const { queue, serializer, dispatcher } = makeDeps();
    vi.mocked(serializer.serialize).mockImplementationOnce(() => {
      throw new Error('cannot serialize');
    });
    vi.mocked(queue.addBulk).mockRejectedValueOnce(new Error('timeout'));
    await expect(dispatcher.dispatchMany(Array.from({ length: 1101 }, () => job))).rejects.toThrow(
      'cannot serialize',
    );
    // 1,100 left in three chunks; the failed one is not repeated.
    expect(vi.mocked(queue.addBulk).mock.calls.map(([bulk]) => bulk.length)).toEqual([
      500, 500, 100,
    ]);
  });

  it('dispatchMany() serializes a chunk only once the previous one is sent, in order', async () => {
    const { queue, serializer, dispatcher } = makeDeps();
    const atCall: number[] = [];
    vi.mocked(serializer.serialize).mockImplementation((j) => ({ ...serialized, queue: j.queue }));
    vi.mocked(queue.addBulk).mockImplementation(async () => {
      atCall.push(vi.mocked(serializer.serialize).mock.calls.length);
      return [];
    });
    await dispatcher.dispatchMany(
      Array.from({ length: 1200 }, (_, i) => ({ ...job, queue: String(i) })),
    );
    expect(atCall).toEqual([500, 1000, 1200]);
    expect(
      vi.mocked(queue.addBulk).mock.calls.flatMap(([bulk]) => bulk.map((b) => b.data.queue)),
    ).toEqual(Array.from({ length: 1200 }, (_, i) => String(i)));
  });
});

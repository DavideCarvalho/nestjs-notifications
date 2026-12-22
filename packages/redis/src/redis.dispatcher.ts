import type { DispatchDriver, NotificationJob } from '@dudousxd/nestjs-notifications-core';
import { NotificationSerializer } from '@dudousxd/nestjs-notifications-core';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { DEFAULT_KEY, DEFAULT_SCHEDULED_KEY, type RedisDispatcherOptions } from './options';
import { REDIS_CLIENT, REDIS_DISPATCHER_OPTIONS } from './tokens';

/** Jobs per Redis command, so one huge send doesn't become a single giant command. */
const BULK_CHUNK = 500;

/**
 * Pushes serialized notification jobs onto a Redis list. A dedicated worker process running
 * {@link RedisNotificationWorker} pops and delivers them — no BullMQ involved.
 *
 * Delayed jobs are stored durably in a Redis sorted-set (score = absolute fire time) instead of
 * an in-process `setTimeout`, so a scheduled notification survives an API/worker restart. The
 * worker's poller moves due jobs onto the ready list.
 */
@Injectable()
export class RedisNotificationDispatcher implements DispatchDriver {
  private readonly key: string;
  private readonly scheduledKey: string;

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly client: Redis,
    private readonly serializer: NotificationSerializer,
    @Inject(REDIS_DISPATCHER_OPTIONS) readonly options: RedisDispatcherOptions,
  ) {
    this.key = options.key ?? DEFAULT_KEY;
    this.scheduledKey = options.scheduledKey ?? DEFAULT_SCHEDULED_KEY;
  }

  async dispatch(job: NotificationJob): Promise<void> {
    const payload = JSON.stringify(this.serializer.serialize(job));
    if (job.delay && job.delay > 0) {
      // Durable delay: store in the sorted-set scored by the absolute fire time. The worker's
      // poller promotes it to the ready list once due. Survives a process restart.
      const fireAt = Date.now() + job.delay;
      await this.client.zadd(this.scheduledKey, fireAt, payload);
      return;
    }
    await this.client.lpush(this.key, payload);
  }

  /**
   * Enqueue a whole send with one `LPUSH` (or `ZADD`, for delayed jobs) per {@link BULK_CHUNK} jobs,
   * in order, holding one chunk of payloads at a time. Like one `dispatch()` per job, a job that can't be serialized or a command Redis
   * refuses doesn't keep the others from the queue; the first error is thrown at the end. Nothing is
   * pushed twice: a command whose reply was lost is reported, not repeated.
   */
  async dispatchMany(jobs: NotificationJob[]): Promise<void> {
    let failure: { error: unknown } | undefined;
    let ready: string[] = [];
    let scheduled: (number | string)[] = [];
    const attempt = async (command: () => unknown): Promise<void> => {
      try {
        await command();
      } catch (error) {
        failure ??= { error };
      }
    };
    const flushReady = async (): Promise<void> => {
      const payloads = ready;
      ready = [];
      await attempt(() => this.client.lpush(this.key, ...payloads));
    };
    const flushScheduled = async (): Promise<void> => {
      const members = scheduled;
      scheduled = [];
      await attempt(() => this.client.zadd(this.scheduledKey, ...members));
    };
    for (const job of jobs) {
      try {
        const payload = JSON.stringify(this.serializer.serialize(job));
        if (job.delay && job.delay > 0) scheduled.push(Date.now() + job.delay, payload);
        else ready.push(payload);
      } catch (error) {
        failure ??= { error };
      }
      if (ready.length === BULK_CHUNK) await flushReady();
      // Two arguments per job: its score and its payload.
      if (scheduled.length === BULK_CHUNK * 2) await flushScheduled();
    }
    if (ready.length > 0) await flushReady();
    if (scheduled.length > 0) await flushScheduled();
    if (failure) throw (failure as { error: unknown }).error;
  }
}

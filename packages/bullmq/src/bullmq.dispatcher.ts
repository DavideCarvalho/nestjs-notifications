import type { DispatchDriver, NotificationJob } from '@dudousxd/nestjs-notifications-core';
import { NotificationSerializer } from '@dudousxd/nestjs-notifications-core';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import { NOTIFICATIONS_QUEUE } from './constants';
import { BULLMQ_DISPATCHER_OPTIONS, type BullmqDispatcherOptions } from './options';

/** Job name used when enqueuing a notification onto the BullMQ queue. */
const SEND_JOB = 'send';

/** Original hardcoded defaults — kept for backward compatibility when no options are provided. */
const DEFAULT_ATTEMPTS = 3;
const DEFAULT_BACKOFF = { type: 'exponential', delay: 1000 } as const;

/** Jobs per `addBulk` call, so one huge send doesn't become a single giant Redis pipeline. */
const BULK_CHUNK = 500;

/**
 * Enqueues notifications onto a BullMQ queue for out-of-process delivery, reusing the
 * application's existing `@nestjs/bullmq` setup.
 *
 * Retry/backoff and job-retention are configurable via {@link BullmqDispatcherOptions}; when no
 * options are supplied the original defaults (`attempts: 3`, exponential `1s` backoff) apply.
 *
 * The job is fully serialized before enqueuing so it survives the trip through Redis; the
 * {@link BullmqNotificationProcessor} rehydrates it on the worker side.
 */
@Injectable()
export class BullmqNotificationDispatcher implements DispatchDriver {
  constructor(
    @InjectQueue(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue,
    private readonly serializer: NotificationSerializer,
    @Optional()
    @Inject(BULLMQ_DISPATCHER_OPTIONS)
    private readonly options?: BullmqDispatcherOptions,
  ) {}

  async dispatch(job: NotificationJob): Promise<void> {
    await this.queue.add(SEND_JOB, this.serializer.serialize(job), this.jobOptions(job));
  }

  /** Enqueue a whole send with `addBulk`: one Redis round trip per {@link BULK_CHUNK} jobs. */
  async dispatchMany(jobs: NotificationJob[]): Promise<void> {
    // Like one `dispatch()` per job: a job that can't be serialized, or a chunk Redis refuses,
    // doesn't keep the others from the queue. The first error is thrown at the end.
    let failure: { error: unknown } | undefined;
    let bulk: { name: string; data: unknown; opts: JobsOptions }[] = [];
    // One chunk of payloads is held at a time.
    const flush = async (): Promise<void> => {
      const chunk = bulk;
      bulk = [];
      try {
        await this.queue.addBulk(chunk);
      } catch (error) {
        failure ??= { error };
      }
    };
    for (const job of jobs) {
      try {
        const data = this.serializer.serialize(job);
        bulk.push({ name: SEND_JOB, data, opts: this.jobOptions(job) });
      } catch (error) {
        failure ??= { error };
      }
      if (bulk.length === BULK_CHUNK) await flush();
    }
    if (bulk.length > 0) await flush();
    if (failure) throw (failure as { error: unknown }).error;
  }

  private jobOptions(job: NotificationJob): JobsOptions {
    return {
      attempts: this.options?.attempts ?? DEFAULT_ATTEMPTS,
      backoff: this.options?.backoff ?? DEFAULT_BACKOFF,
      ...(this.options?.removeOnComplete !== undefined
        ? { removeOnComplete: this.options.removeOnComplete }
        : {}),
      ...(this.options?.removeOnFail !== undefined
        ? { removeOnFail: this.options.removeOnFail }
        : {}),
      // Scheduled delivery: BullMQ holds the job until the delay elapses.
      ...(job.delay && job.delay > 0 ? { delay: job.delay } : {}),
    };
  }
}

import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, SchedulerRegistry } from '@nestjs/schedule';
import { CronJob, validateCronExpression } from 'cron';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { withSpan } from '../telemetry/tracing';
import { JOBS, QUEUE } from '../queue/queue.constants';
import { pollJobId } from '../queue/job-ids';
import { WorkflowQueue } from '../queue/workflow.queue';
import { nextRunAt } from './next-run';

const DEFAULT_CLAIM_CRON = '*/15 * * * *';
const DEFAULT_CLAIM_BATCH = 100;
const CLAIM_JOB_NAME = 'poll-claim';

interface ClaimedTrigger {
  id: string;
  next_run_at: Date;
}

export function pollClaimSettings(
  rawCron?: string,
  rawBatch?: string,
): {
  cron: string;
  batch: number;
} {
  const cron =
    rawCron && validateCronExpression(rawCron).valid
      ? rawCron
      : DEFAULT_CLAIM_CRON;
  const parsed = rawBatch === undefined ? NaN : Number(rawBatch);
  const batch =
    Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_CLAIM_BATCH;
  return { cron, batch };
}

@Injectable()
export class ScheduleService implements OnModuleInit {
  private isPolling = false;
  private readonly logger = new Logger(ScheduleService.name);
  private readonly claimCron: string;
  private readonly claimBatch: number;

  constructor(
    @InjectQueue(QUEUE) private readonly workflowQueue: Queue,
    private readonly prisma: PrismaService,
    private readonly producer: WorkflowQueue,
    private readonly config: ConfigService,
    @Optional() private readonly registry?: SchedulerRegistry,
  ) {
    const settings = pollClaimSettings(
      this.config.get<string>('POLL_CLAIM_CRON'),
      this.config.get<string>('POLL_CLAIM_BATCH'),
    );
    this.claimCron = settings.cron;
    this.claimBatch = settings.batch;
  }

  onModuleInit(): void {
    if (!this.registry) return;
    const job = new CronJob(this.claimCron, () => void this.triggersToQueue());
    this.registry.addCronJob(CLAIM_JOB_NAME, job as never);
    job.start();
    this.logger.log(
      `Polling claim tick: ${this.claimCron}, batch ${this.claimBatch}`,
    );
  }

  @Cron('* * * * *')
  async triggersToSchedule() {
    const triggers = await this.prisma.workflowTrigger.findMany({
      where: {
        enabled: true,
        type: { in: ['polling', 'schedule'] },
        nextRunAt: null,
      },
    });
    for (const t of triggers) {
      await this.prisma.workflowTrigger.update({
        where: { id: t.id },
        data: {
          nextRunAt: nextRunAt(t),
        },
      });
    }
  }

  async triggersToQueue() {
    if (this.isPolling) return;
    this.isPolling = true;

    try {
      const claimed = await this.prisma.$transaction(
        (tx) =>
          tx.$queryRaw<ClaimedTrigger[]>`
          WITH due AS (
            SELECT id, next_run_at
            FROM workflow_triggers
            WHERE next_run_at IS NOT NULL
              AND next_run_at <= NOW()
              AND enabled = true
              AND app_id NOT IN (SELECT app_id FROM disabled_apps)
              AND (connection_id IS NULL OR connection_id NOT IN (
                SELECT id FROM connections WHERE disabled_by_admin_at IS NOT NULL
              ))
              AND workflow_id IN (
                SELECT w.id FROM workflows w
                JOIN users u ON u.id = w.user_id
                WHERE u.status <> 'suspended'
              )
            ORDER BY next_run_at ASC
            LIMIT ${this.claimBatch}
            FOR UPDATE SKIP LOCKED
          )
          UPDATE workflow_triggers AS t
          SET next_run_at = NULL
          FROM due
          WHERE t.id = due.id
          RETURNING t.id, due.next_run_at;
        `,
      );

      if (claimed.length === 0) return;

      await withSpan(
        'ScheduleService.triggersToQueue',
        { 'claim.batch': this.claimBatch, 'claim.count': claimed.length },
        async () => {
          const jobs = claimed.map((trigger) => ({
            name: JOBS.poll,
            data: {
              triggerId: trigger.id,
              dueAt: trigger.next_run_at.toISOString(),
            },
            opts: {
              jobId: pollJobId(trigger.id, trigger.next_run_at),
              priority: 1,
              delay: Math.max(0, trigger.next_run_at.getTime() - Date.now()),
              removeOnComplete: { age: 3600, count: 1000 },
              removeOnFail: { age: 86400, count: 5000 },
              attempts: 2,
              backoff: {
                type: 'exponential',
                delay: 2000,
              },
            },
          }));

          await this.workflowQueue.addBulk(jobs);
        },
      );
    } catch (error) {
      this.logger.error('Failed to poll due workflows', error);
    } finally {
      this.isPolling = false;
    }
  }

  @Cron('*/30 * * * *')
  async repair() {
    try {
      const now = new Date();
      const due = await this.prisma.workflowTrigger.findMany({
        where: { enabled: true, nextRunAt: { lte: now } },
        take: 100,
      });
      for (const trigger of due) {
        await this.producer.enqueuePoll(trigger.id, trigger.nextRunAt!);
      }

      const stale = await this.prisma.runStep.findMany({
        where: {
          status: 'running',
          startedAt: { lt: new Date(now.getTime() - 300_000) },
        },
        take: 100,
      });
      for (const step of stale) {
        await this.prisma.runStep.update({
          where: { id: step.id },
          data: {
            status: 'pending',
            errorKind: 'retryable',
            errorMessage: 'step lease expired',
          },
        });
        await this.producer.enqueueStep({
          stepId: step.id,
          attempt: step.attempts + 1,
        });
      }

      const pending = await this.prisma.runStep.findMany({
        where: {
          status: 'pending',
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
          run: { queuedAt: { lt: new Date(now.getTime() - 120_000) } },
        },
        take: 100,
      });
      for (const step of pending) {
        await this.producer.enqueueStep({
          stepId: step.id,
          attempt: step.attempts + 1,
          delayMs: step.nextAttemptAt
            ? Math.max(0, step.nextAttemptAt.getTime() - now.getTime())
            : undefined,
        });
      }
    } catch (error) {
      this.logger.error('Failed to repair queued work', error);
    }
  }
}

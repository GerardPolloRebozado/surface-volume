import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import type { ActionResult } from '../workflow/execution-result';
import { StepRunnerService } from './step-runner.service';
import type { DecideReviewDto } from './reviews.dto';

const REVIEW_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'edited',
  'expired',
] as const;

type ReviewStatus = (typeof REVIEW_STATUSES)[number];

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);
  private expiring = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly stepRunner: StepRunnerService,
  ) {}

  private async own(userId: string, id: string) {
    const task = await this.prisma.reviewTask.findFirst({
      where: { id, run: { userId } },
      include: {
        run: {
          select: { id: true, workflowId: true, status: true, userId: true },
        },
        step: { select: { id: true, nodeId: true } },
      },
    });
    if (!task) throw new NotFoundException('Review not found');
    return task;
  }

  private toResponse(task: Awaited<ReturnType<ReviewsService['own']>>) {
    return {
      id: task.id,
      status: task.status,
      proposedOutput: task.proposedOutput,
      finalOutput: task.finalOutput,
      comment: task.comment,
      createdAt: task.createdAt,
      decidedAt: task.decidedAt,
      expiresAt: task.expiresAt,
      runId: task.runId,
      workflowId: task.run.workflowId,
      runStatus: task.run.status,
      nodeId: task.step.nodeId,
    };
  }

  async listForUser(userId: string, status?: string) {
    const effective: ReviewStatus =
      status && (REVIEW_STATUSES as readonly string[]).includes(status)
        ? (status as ReviewStatus)
        : 'pending';
    const tasks = await this.prisma.reviewTask.findMany({
      where: { status: effective, run: { userId } },
      include: {
        run: {
          select: { id: true, workflowId: true, status: true, userId: true },
        },
        step: { select: { id: true, nodeId: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return tasks.map((task) => this.toResponse(task));
  }

  async getForUser(userId: string, id: string) {
    return this.toResponse(await this.own(userId, id));
  }

  async decide(userId: string, id: string, body: DecideReviewDto) {
    const task = await this.own(userId, id);
    if (task.status !== 'pending') {
      throw new ConflictException('Review already decided');
    }
    if (body.action === 'edit' && !('value' in body)) {
      throw new BadRequestException('Edited value is required');
    }

    const proposed = (
      task.proposedOutput as { value?: unknown } | null
    )?.value ?? null;

    let finalValue: unknown;
    let decidedStatus: ReviewStatus;
    let result: ActionResult;
    if (body.action === 'reject') {
      finalValue = proposed;
      decidedStatus = 'rejected';
      result = {
        status: 'failed',
        outputs: { value: proposed, status: 'rejected', reviewId: id },
        errorKind: 'fatal',
        errorMessage: 'Review rejected',
      };
    } else {
      finalValue = body.action === 'edit' ? body.value : proposed;
      decidedStatus = body.action === 'edit' ? 'edited' : 'approved';
      result = {
        status: 'succeeded',
        outputs: { value: finalValue, status: 'approved', reviewId: id },
      };
    }

    const claimed = await this.prisma.reviewTask.updateMany({
      where: { id, status: 'pending' },
      data: {
        status: decidedStatus,
        finalOutput: { value: finalValue } as never,
        comment: body.comment ?? null,
        decidedAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('Review already decided');
    }

    await this.stepRunner.completeReviewStep(id, result);
    return this.getForUser(userId, id);
  }

  async expirePending(now: Date = new Date()): Promise<number> {
    const tasks = await this.prisma.reviewTask.findMany({
      where: { status: 'pending', expiresAt: { lt: now } },
      take: 100,
    });
    let expired = 0;
    for (const task of tasks) {
      const claimed = await this.prisma.reviewTask.updateMany({
        where: { id: task.id, status: 'pending' },
        data: { status: 'expired', decidedAt: now },
      });
      if (claimed.count !== 1) continue;
      const proposed =
        (task.proposedOutput as { value?: unknown } | null)?.value ?? null;
      await this.stepRunner.completeReviewStep(task.id, {
        status: 'failed',
        outputs: { value: proposed, status: 'expired', reviewId: task.id },
        errorKind: 'fatal',
        errorMessage: 'Review timed out',
      });
      expired += 1;
    }
    return expired;
  }

  @Cron('*/1 * * * *')
  async scheduledExpiry(): Promise<void> {
    if (this.expiring) return;
    this.expiring = true;
    try {
      const expired = await this.expirePending();
      if (expired > 0) this.logger.log(`Expired ${expired} pending review(s)`);
    } catch (error) {
      this.logger.error(
        `Review expiry pass failed: ${(error as Error).message}`,
      );
    } finally {
      this.expiring = false;
    }
  }
}

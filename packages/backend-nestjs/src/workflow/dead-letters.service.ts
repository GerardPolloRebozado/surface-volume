import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowQueue } from '../queue/workflow.queue';
import { jsonOutputs } from './execution-result';
import type {
  DeadLetterDetailDto,
  DeadLetterEntryDto,
  ReplayResultDto,
} from './dead-letters.dto';

export interface ReplayOptions {
  versionId?: string;
}

const FORBIDDEN_KEYS = new Set([
  'credentialid',
  'credentials',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'apikey',
  'password',
  'authorization',
  'webhook',
]);

function safeValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => safeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key.toLowerCase())) continue;
      out[key] = safeValue(item, depth + 1);
    }
    return out;
  }
  return null;
}

function safeInputs(value: unknown): Record<string, unknown> {
  const cleaned = safeValue(value);
  return cleaned && typeof cleaned === 'object' && !Array.isArray(cleaned)
    ? (cleaned as Record<string, unknown>)
    : {};
}

function definitionHasNode(definition: unknown, nodeId: string): boolean {
  if (!definition || typeof definition !== 'object') return false;
  const nodes = (definition as { nodes?: unknown }).nodes;
  return (
    Array.isArray(nodes) &&
    nodes.some(
      (node) =>
        !!node &&
        typeof node === 'object' &&
        (node as { id?: unknown }).id === nodeId,
    )
  );
}

@Injectable()
export class DeadLettersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: WorkflowQueue,
  ) {}

  async list(
    userId: string,
    workflowId?: string,
  ): Promise<DeadLetterEntryDto[]> {
    const rows = await this.prisma.deadLetter.findMany({
      where: { userId, ...(workflowId ? { workflowId } : {}) },
      include: { workflow: { select: { name: true } } },
      orderBy: { deadLetteredAt: 'desc' },
      take: 100,
    });
    return rows.map((row) => this.toEntry(row));
  }

  async detail(userId: string, id: string): Promise<DeadLetterDetailDto> {
    const row = await this.prisma.deadLetter.findFirst({
      where: { id, userId },
      include: {
        workflow: { select: { name: true } },
        step: {
          select: {
            attemptLog: { orderBy: { attemptNo: 'asc' } },
          },
        },
      },
    });
    if (!row) throw new NotFoundException();
    return {
      ...this.toEntry(row),
      inputs: safeInputs(row.inputs),
      attemptLog: row.step.attemptLog.map((attempt) => ({
        attemptNo: attempt.attemptNo,
        status: attempt.status,
        errorKind: attempt.errorKind,
        errorMessage: attempt.errorMessage,
        retryAfter: attempt.retryAfter,
        finishedAt: attempt.finishedAt,
      })),
    };
  }

  async replay(
    userId: string,
    id: string,
    options: ReplayOptions = {},
  ): Promise<ReplayResultDto> {
    const letter = await this.prisma.deadLetter.findFirst({
      where: { id, userId },
      include: {
        step: true,
        run: true,
        workflow: { select: { latestVersionId: true } },
      },
    });
    if (!letter) throw new NotFoundException();
    if (letter.status !== 'dead') {
      throw new ConflictException({ reason: 'already_replaying' });
    }

    const versionId =
      options.versionId ??
      letter.workflow.latestVersionId ??
      letter.run.versionId;
    const version = await this.prisma.workflowVersion.findFirst({
      where: { id: versionId, workflowId: letter.workflowId },
      select: { id: true, definition: true },
    });
    if (!version) {
      throw new BadRequestException({
        reason: 'version_not_in_workflow',
      });
    }
    if (!definitionHasNode(version.definition, letter.nodeId)) {
      throw new BadRequestException({ reason: 'node_not_in_version' });
    }

    const inputs = safeInputs(letter.inputs);

    const replayed = await this.prisma.$transaction(async (tx) => {
      const succeeded = await tx.runStep.findMany({
        where: { runId: letter.runId, status: 'succeeded' },
      });
      const replayRun = await tx.workflowRun.create({
        data: {
          workflowId: letter.workflowId,
          versionId,
          userId,
          triggerEventId: letter.run.triggerEventId,
          mode: 'retry',
          retryOfRunId: letter.runId,
          status: 'queued',
        },
      });

      for (const step of succeeded) {
        await tx.runStep.create({
          data: {
            runId: replayRun.id,
            nodeId: step.nodeId,
            nodeType: step.nodeType,
            seq: step.seq,
            iteration: step.iteration,
            status: 'succeeded',
            inputs: step.inputs ?? undefined,
            outputs: step.outputs ?? undefined,
            branchTaken: step.branchTaken,
            conditionEval: step.conditionEval,
            attempts: step.attempts,
            startedAt: step.startedAt,
            finishedAt: step.finishedAt,
          },
        });
      }

      const replayStep = await tx.runStep.create({
        data: {
          runId: replayRun.id,
          nodeId: letter.nodeId,
          nodeType: letter.step.nodeType,
          seq: letter.step.seq,
          iteration: letter.step.iteration,
          status: 'pending',
          inputs: jsonOutputs(inputs),
          idempotencyScope: letter.step.idempotencyScope ?? letter.stepId,
        },
      });

      await tx.deadLetter.update({
        where: { id: letter.id },
        data: {
          status: 'replaying',
          replayRunId: replayRun.id,
          replayedAt: new Date(),
        },
      });

      return { runId: replayRun.id, stepId: replayStep.id };
    });

    await this.queue.enqueueStep({
      stepId: replayed.stepId,
      attempt: 1,
    });

    return { ...replayed, deadLetterId: letter.id };
  }

  private toEntry(row: {
    id: string;
    runId: string;
    workflowId: string;
    nodeId: string;
    generation: number;
    attempts: number;
    errorKind: string | null;
    errorMessage: string | null;
    status: string;
    deadLetteredAt: Date;
    replayedAt: Date | null;
    replayRunId: string | null;
    workflow: { name: string };
  }): DeadLetterEntryDto {
    return {
      id: row.id,
      runId: row.runId,
      workflowId: row.workflowId,
      workflowName: row.workflow.name,
      nodeId: row.nodeId,
      generation: row.generation,
      attempts: row.attempts,
      errorKind: row.errorKind,
      errorMessage: row.errorMessage,
      status: row.status,
      deadLetteredAt: row.deadLetteredAt,
      replayedAt: row.replayedAt,
      replayRunId: row.replayRunId,
    };
  }
}

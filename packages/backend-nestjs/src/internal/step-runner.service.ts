import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ActionPlan } from '../workflow/action-plan';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowQueue } from '../queue/workflow.queue';
import { ExecutorService } from '../workflow/executor.service';
import {
  jsonOutputs,
  jsonValue,
  type ActionResult,
} from '../workflow/execution-result';
import {
  allEffectsRecorded,
  receiptOutputs,
  storedEffects,
  withIdempotencyHeaders,
  type EffectReceiptView,
} from '../workflow/idempotency';
import { settleReplayedLetter } from '../workflow/dead-letter-settlement';
import { resolveInputs } from '../workflow/inputs';
import {
  findNode,
  planContinuations,
  type PlannerWindow,
} from '../workflow/planner';
import {
  resolveRetryPolicy,
  retryDelayMs,
  retryDefaultsFromEnv,
  shouldRetry,
  type RetryDefaults,
} from '../workflow/retry-policy';
import { RunContextService } from '../workflow/run-context';
import { RunsService } from '../workflow/runs.service';
import { ConnectionsService } from '../connections/connections.service';
import { isCredentialReadError } from '../connections/connection-crypto.service';
import type { RunContext } from '../workflow/context.types';
import { AccessPolicy } from '../admin/access-policy';
import { backendMetrics } from '../telemetry/metrics';
import { withSpan } from '../telemetry/tracing';

export type RunOutcome =
  | {
      status: 'succeeded' | 'failed';
      runStatus: string;
      continuations: number;
      retried?: boolean;
    }
  | { reason: 'cancelled' | 'already_running' | 'done' | 'not_found' };

export type ClaimOutcome =
  | RunOutcome
  | { stepId: string; plan: ActionPlan }
  | { stepId: string; waiting: true; reviewId: string };

export interface StepResultBody {
  status: string;
  outputs?: Record<string, unknown>;
  errorKind?: ActionResult['errorKind'];
  errorMessage?: string;
  retryAfterMs?: number;
}

interface StepWithRun {
  id: string;
  runId: string;
  nodeId: string;
  seq: number;
  iteration: number;
  attempts: number;
  inputs: unknown;
  status: string;
  idempotencyScope?: string | null;
  effectKeys?: unknown;
  run: {
    id: string;
    versionId: string;
    workflowId: string;
    userId: string;
    status: string;
  };
}

interface Prepared {
  step: StepWithRun;
  node: ReturnType<typeof findNode>;
  window: PlannerWindow;
  outputsByNode: Record<string, Record<string, unknown>>;
  scope: string;
}

@Injectable()
export class StepRunnerService {
  private readonly retryDefaults: RetryDefaults;

  constructor(
    private readonly access: AccessPolicy,
    private readonly prisma: PrismaService,
    private readonly contexts: RunContextService,
    private readonly executor: ExecutorService,
    private readonly queue: WorkflowQueue,
    private readonly runs: RunsService,
    private readonly connections: ConnectionsService,
    config: ConfigService,
  ) {
    this.retryDefaults = retryDefaultsFromEnv({
      RETRY_MAX_RETRIES: config.get<string>('RETRY_MAX_RETRIES'),
      RETRY_BASE_DELAY_MS: config.get<string>('RETRY_BASE_DELAY_MS'),
      RETRY_MAX_DELAY_MS: config.get<string>('RETRY_MAX_DELAY_MS'),
      RETRY_MULTIPLIER: config.get<string>('RETRY_MULTIPLIER'),
    });
  }

  async claim(stepId: string, attempt: number): Promise<ClaimOutcome> {
    return withSpan(
      'StepRunnerService.claim',
      { 'step.id': stepId, 'step.attempt': attempt },
      () => this.claimInner(stepId, attempt),
    );
  }

  private async claimInner(
    stepId: string,
    attempt: number,
  ): Promise<ClaimOutcome> {
    const step = await this.prisma.runStep.findUnique({
      where: { id: stepId },
      include: { run: true },
    });

    if (!step) return { reason: 'not_found' };
    if (step.run.status === 'cancelled') return { reason: 'cancelled' };
    if (step.status !== 'pending') {
      return { reason: step.status === 'running' ? 'already_running' : 'done' };
    }

    const claimed = await this.prisma.runStep.updateMany({
      where: { id: stepId, status: 'pending' },
      data: {
        status: 'running',
        attempts: { increment: 1 },
        startedAt: new Date(),
        nextAttemptAt: null,
        idempotencyScope: step.idempotencyScope ?? step.id,
      },
    });
    if (claimed.count === 0) return { reason: 'already_running' };

    if (step.run.status === 'queued') {
      await this.prisma.workflowRun.update({
        where: { id: step.runId },
        data: { status: 'running', startedAt: new Date() },
      });
    }

    const prepared = await this.prepare(step);
    const node = prepared.node;
    const block = await this.access.block({
      userId: step.run.userId,
      appId: node?.type === 'action' ? node.appId : undefined,
      connectionId:
        node && 'credentialId' in node ? node.credentialId : undefined,
    });
    if (block) {
      return this.finish(
        prepared,
        {
          status: 'failed',
          outputs: {},
          errorKind: 'fatal',
          errorMessage: block.message,
        },
        attempt,
      );
    }
    const inputs = this.resolveInputs(prepared);
    if (node?.type === 'review') {
      return this.suspendForReview(prepared, inputs);
    }
    let context: RunContext;
    try {
      context = await this.contexts.build({
        workflowId: step.run.workflowId,
        nodeId: step.nodeId,
        runId: step.runId,
        idempotencyKey: prepared.scope,
        connectionId:
          node && 'credentialId' in node ? node.credentialId : undefined,
        inputs,
      });
    } catch (error) {
      if (!isCredentialReadError(error)) throw error;
      return this.finish(
        prepared,
        {
          status: 'failed',
          outputs: {},
          errorKind: 'fatal',
          errorMessage: error.message,
        },
        attempt,
      );
    }

    const result: ActionResult =
      node?.type === 'action'
        ? await this.executor.runAction(node, inputs, context)
        : { status: 'succeeded', outputs: {} };

    if (result.status === 'planned' && result.plan) {
      const { plan, effects } = withIdempotencyHeaders(
        result.plan,
        prepared.scope,
      );
      if (effects.length > 0) {
        const recorded = await this.prisma.effectReceipt.findMany({
          where: { key: { in: effects.map((effect) => effect.key) } },
        });
        const views: EffectReceiptView[] = recorded.map((receipt) => ({
          callId: receipt.callId,
          key: receipt.key,
          outputs:
            receipt.outputs &&
            typeof receipt.outputs === 'object' &&
            !Array.isArray(receipt.outputs)
              ? (receipt.outputs as Record<string, unknown>)
              : {},
        }));
        if (allEffectsRecorded(effects, views)) {
          return this.finish(
            prepared,
            { status: 'succeeded', outputs: receiptOutputs(views) },
            attempt,
          );
        }
        await this.prisma.runStep.update({
          where: { id: step.id },
          data: { effectKeys: jsonValue(effects) },
        });
      }
      return { stepId, plan };
    }

    return this.finish(prepared, result, attempt);
  }

  async result(
    stepId: string,
    attempt: number,
    body: StepResultBody,
  ): Promise<RunOutcome> {
    return withSpan(
      'StepRunnerService.result',
      {
        'step.id': stepId,
        'step.attempt': attempt,
        'step.status': body.status,
      },
      () => this.resultInner(stepId, attempt, body),
    );
  }

  private async resultInner(
    stepId: string,
    attempt: number,
    body: StepResultBody,
  ): Promise<RunOutcome> {
    const step = await this.prisma.runStep.findUnique({
      where: { id: stepId },
      include: { run: true },
    });

    if (!step) return { reason: 'not_found' };
    if (step.status !== 'running') {
      return { reason: step.status === 'pending' ? 'already_running' : 'done' };
    }

    const result: ActionResult = {
      status: body.status === 'failed' ? 'failed' : 'succeeded',
      outputs: body.outputs ?? {},
      errorKind: body.errorKind,
      errorMessage: body.errorMessage,
      retryAfterMs: body.retryAfterMs,
    };

    return this.finish(await this.prepare(step), result, attempt);
  }

  private async suspendForReview(
    prepared: Prepared,
    inputs: Record<string, unknown>,
  ): Promise<ClaimOutcome> {
    const { step } = prepared;
    const proposed = inputs.value ?? null;
    const rawTimeout = inputs.timeout_minutes;
    const timeoutMinutes =
      typeof rawTimeout === 'number' &&
      Number.isFinite(rawTimeout) &&
      rawTimeout > 0
        ? rawTimeout
        : typeof rawTimeout === 'string' &&
            Number.isFinite(Number(rawTimeout)) &&
            Number(rawTimeout) > 0
          ? Number(rawTimeout)
          : 60;
    const expiresAt = new Date(Date.now() + timeoutMinutes * 60_000);

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reviewTask.create({
        data: {
          runId: step.runId,
          stepId: step.id,
          assigneeId: step.run.userId,
          status: 'pending',
          proposedOutput: { value: proposed } as never,
          expiresAt,
        },
      });
      await tx.runStep.update({
        where: { id: step.id },
        data: {
          status: 'waiting',
          inputs: jsonOutputs(inputs),
          outputs: jsonOutputs({
            reviewId: created.id,
            status: 'pending',
            value: proposed,
          }),
          nextAttemptAt: null,
          finishedAt: null,
        },
      });
      await tx.workflowRun.update({
        where: { id: step.runId },
        data: { status: 'waiting' },
      });
      return created;
    });

    return { stepId: step.id, waiting: true, reviewId: task.id };
  }

  async completeReviewStep(
    taskId: string,
    result: ActionResult,
  ): Promise<RunOutcome> {
    const task = await this.prisma.reviewTask.findUniqueOrThrow({
      where: { id: taskId },
      include: {
        step: {
          include: {
            run: {
              select: {
                id: true,
                versionId: true,
                workflowId: true,
                userId: true,
                status: true,
              },
            },
          },
        },
      },
    });
    const step = task.step as unknown as StepWithRun;
    const prepared = await this.prepare(step);
    if (result.status === 'failed') {
      // finishInner only persists outputs on success; store the rejected
      // review outcome on the step before finishing it as failed.
      await this.prisma.runStep.update({
        where: { id: step.id },
        data: { outputs: jsonOutputs(result.outputs ?? {}) },
      });
    }
    return this.finish(prepared, result, step.attempts || 1);
  }

  private async prepare(step: StepWithRun): Promise<Prepared> {
    const version = await this.prisma.workflowVersion.findUniqueOrThrow({
      where: { id: step.run.versionId },
    });
    const window = version.definition as unknown as PlannerWindow;

    const previous = await this.prisma.runStep.findMany({
      where: { runId: step.runId, status: 'succeeded' },
    });
    const outputsByNode: Record<string, Record<string, unknown>> = {};
    for (const item of previous) {
      if (
        item.outputs &&
        typeof item.outputs === 'object' &&
        !Array.isArray(item.outputs)
      ) {
        outputsByNode[item.nodeId] = item.outputs as Record<string, unknown>;
      }
    }

    return {
      step,
      node: findNode(window, step.nodeId),
      window,
      outputsByNode,
      scope: step.idempotencyScope ?? step.id,
    };
  }

  private resolveInputs(prepared: Prepared): Record<string, unknown> {
    const saved =
      prepared.step.inputs &&
      typeof prepared.step.inputs === 'object' &&
      !Array.isArray(prepared.step.inputs)
        ? (prepared.step.inputs as Record<string, unknown>)
        : {};
    const node = prepared.node;
    const nodeInputs =
      node && 'inputs' in node ? (node.inputs as Record<string, unknown>) : {};

    return resolveInputs({ ...saved, ...nodeInputs }, prepared.outputsByNode);
  }

  private async finish(
    prepared: Prepared,
    result: ActionResult,
    attempt: number,
  ): Promise<RunOutcome> {
    const startedAt = Date.now();
    return withSpan(
      'StepRunnerService.finish',
      {
        'step.id': prepared.step.id,
        'run.id': prepared.step.runId,
        'workflow.id': prepared.step.run.workflowId,
        'step.node_id': prepared.step.nodeId,
        'step.attempt': attempt,
      },
      async (span) => {
        const outcome = await this.finishInner(prepared, result, attempt);
        const status = 'status' in outcome ? outcome.status : outcome.reason;
        span.setAttribute('step.outcome', status);
        const labels = {
          status,
          error_kind: result.errorKind ?? 'none',
          attempt: String(attempt),
        };
        backendMetrics.stepsFinished.add(1, labels);
        backendMetrics.stepDuration.record(
          (Date.now() - startedAt) / 1000,
          labels,
        );
        return outcome;
      },
    );
  }

  private async finishInner(
    prepared: Prepared,
    result: ActionResult,
    attempt: number,
  ): Promise<RunOutcome> {
    const { step, node, window, outputsByNode } = prepared;
    if (result.status === 'planned') return { reason: 'done' };
    const inputs = this.resolveInputs(prepared);

    const credentialId =
      node && 'credentialId' in node ? node.credentialId : undefined;
    if (
      result.status === 'failed' &&
      result.errorKind === 'auth_expired' &&
      credentialId
    ) {
      await this.connections.markCredentialRejected(
        credentialId,
        result.errorMessage ?? 'The provider rejected the credentials',
      );
    }

    const policy = resolveRetryPolicy(
      node && 'onError' in node ? node.onError : undefined,
      this.retryDefaults,
    );
    const strategy = result.status === 'failed' ? policy.strategy : 'stop';
    const retry = shouldRetry(result, policy, attempt);
    const delayMs = retryDelayMs(attempt, policy, result.retryAfterMs);
    const effectiveStatus: 'succeeded' | 'failed' =
      result.status === 'failed' && strategy === 'continue'
        ? 'succeeded'
        : result.status;

    const continuations =
      effectiveStatus === 'succeeded' && !retry
        ? planContinuations(window, step.nodeId, {
            iteration: step.iteration,
            values: outputsByNode,
          })
        : [];
    const branchTaken = continuations.find((c) => c.branchTaken)?.branchTaken;
    const conditionEval = continuations.find(
      (c) => c.conditionEval,
    )?.conditionEval;

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.stepAttempt.create({
        data: {
          step: { connect: { id: step.id } },
          attemptNo: attempt,
          status: result.status === 'succeeded' ? 'succeeded' : 'failed',
          errorKind: result.errorKind,
          errorMessage: result.errorMessage,
          retryAfter: retry ? new Date(Date.now() + delayMs) : null,
          finishedAt: new Date(),
        },
      });

      if (retry) {
        await tx.runStep.update({
          where: { id: step.id },
          data: {
            status: 'pending',
            errorKind: result.errorKind,
            errorMessage: result.errorMessage,
            nextAttemptAt: new Date(Date.now() + delayMs),
            finishedAt: new Date(),
          },
        });
        return [];
      }

      await tx.runStep.update({
        where: { id: step.id },
        data: {
          status: effectiveStatus,
          inputs: jsonOutputs(inputs),
          ...(effectiveStatus === 'succeeded'
            ? { outputs: jsonOutputs(result.outputs) }
            : {}),
          errorKind: result.errorKind,
          errorMessage: result.errorMessage,
          branchTaken: branchTaken ?? null,
          conditionEval:
            conditionEval === undefined ? undefined : jsonValue(conditionEval),
          nextAttemptAt: null,
          finishedAt: new Date(),
        },
      });

      await settleReplayedLetter(tx, step.runId, step.nodeId);

      if (effectiveStatus === 'succeeded') {
        for (const effect of storedEffects(step.effectKeys)) {
          await tx.effectReceipt.upsert({
            where: {
              scope_callId: { scope: prepared.scope, callId: effect.callId },
            },
            create: {
              stepId: step.id,
              scope: prepared.scope,
              callId: effect.callId,
              key: effect.key,
              outputs: jsonOutputs(result.outputs),
            },
            update: { key: effect.key, outputs: jsonOutputs(result.outputs) },
          });
        }
      }

      if (effectiveStatus === 'failed') {
        const previous = await tx.deadLetter.findFirst({
          where: { stepId: step.id },
          orderBy: { generation: 'desc' },
        });
        const generation = (previous?.generation ?? 0) + 1;
        await tx.deadLetter.upsert({
          where: {
            stepId_generation: { stepId: step.id, generation },
          },
          create: {
            stepId: step.id,
            runId: step.runId,
            workflowId: step.run.workflowId,
            userId: step.run.userId,
            nodeId: step.nodeId,
            generation,
            attempts: attempt,
            errorKind: result.errorKind,
            errorMessage: result.errorMessage,
            inputs: jsonOutputs(inputs),
          },
          update: {},
        });
      }

      if (effectiveStatus === 'failed') {
        await tx.runStep.updateMany({
          where: { runId: step.runId, status: 'pending' },
          data: { status: 'not_reached' },
        });
        return [];
      }

      const steps = [];
      for (const continuation of continuations) {
        const createdStep = await tx.runStep.create({
          data: {
            run: { connect: { id: step.runId } },
            nodeId: continuation.nodeId,
            nodeType: findNode(window, continuation.nodeId)?.type ?? 'action',
            seq: step.seq + 1,
            iteration: continuation.iteration,
            status: 'pending',
            ...(continuation.loopItem === undefined
              ? {}
              : {
                  inputs: jsonValue({
                    loop: {
                      item: continuation.loopItem,
                      index: continuation.iteration - 1,
                    },
                  }),
                }),
          },
        });
        steps.push(createdStep);
      }
      return steps;
    });

    if (retry) {
      await this.queue.enqueueStep({
        stepId: step.id,
        attempt: attempt + 1,
        delayMs,
      });
      return {
        status: 'failed',
        runStatus: step.run.status,
        continuations: 0,
        retried: true,
      };
    }

    for (const next of created) {
      await this.queue.enqueueStep({
        stepId: next.id,
        attempt: 1,
        delayMs: continuations.find((c) => c.nodeId === next.nodeId)?.delayMs,
      });
    }

    const completed = await this.runs.completeIfDone(
      step.runId,
      effectiveStatus,
      effectiveStatus === 'failed'
        ? {
            nodeId: step.nodeId,
            errorKind: result.errorKind,
            errorMessage: result.errorMessage,
          }
        : undefined,
    );

    return {
      status: effectiveStatus,
      runStatus: completed ?? step.run.status,
      continuations: created.length,
    };
  }
}

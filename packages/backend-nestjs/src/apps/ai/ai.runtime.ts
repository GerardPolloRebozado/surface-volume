import { ActionError } from '../../workflow/actions.types';
import type { RunContext } from '../../workflow/context.types';
import { backendMetrics } from '../../telemetry/metrics';
import type { AiConfig } from './ai.config';
import {
  readConnection,
  type AiConnection,
  type AiProvider,
} from './ai.providers';
import {
  buildRequest,
  cacheKey,
  type AiRequest,
  type AiTask,
} from './ai.request';
import { checkOutput, emptyValue, META_KEY } from './ai.shape';
import { ModelTimeoutError } from './models/language-model';
import { applyGuard, restoreGuarded, type GuardVerdict } from './guard';
import type { ModelFor } from './models/model-factory';
import type { PromptLibrary } from './prompt-library';

export interface CachedAiResponse {
  output: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
}

export interface AiCacheStore {
  get(
    userId: string,
    key: string,
    now: Date,
  ): Promise<CachedAiResponse | undefined>;
  put(
    userId: string,
    key: string,
    value: CachedAiResponse,
    expiresAt: Date,
  ): Promise<void>;
}

export interface AiUsageToday {
  calls: number;
  tokens: number;
}

export interface AiCallRecord {
  userId: string;
  runId?: string;
  nodeId?: string;
  request: AiRequest;
  output?: Record<string, unknown>;
  error?: string;
  guardVerdict?: unknown;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface AiUsageStore {
  today(userId: string, day: Date): Promise<AiUsageToday>;
  record(call: AiCallRecord): Promise<void>;
}

export interface AiMeta {
  provider: string;
  model: string;
  promptVersion: string;
  guard?: GuardVerdict;
  cached: boolean;
  dryRun: boolean;
  inputTokens: number;
  outputTokens: number;
  request?: AiRequest;
}

type Outcome =
  | 'sent'
  | 'cached'
  | 'dry_run'
  | 'refused_size'
  | 'refused_quota'
  | 'timeout'
  | 'failed';

function utcDay(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

function apiKeyOf(ctx: RunContext): string | undefined {
  const value = ctx.credential?.credentials.apiKey;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export class AiRuntime {
  constructor(
    readonly config: AiConfig,
    readonly modelFor: ModelFor,
    private readonly cache: AiCacheStore,
    private readonly usage: AiUsageStore,
    readonly prompts: PromptLibrary,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  preview(task: AiTask): AiRequest {
    return buildRequest(task, this.config, this.prompts.render(task));
  }

  connectionOf(
    credentials: Record<string, unknown> | undefined,
  ): AiConnection | undefined {
    if (this.config.mode === 'deterministic' || !credentials) return undefined;
    return readConnection(credentials, this.config);
  }

  async verify(
    credentials: Record<string, unknown>,
  ): Promise<AiConnection | undefined> {
    const connection = this.connectionOf(credentials);
    if (connection) {
      await this.modelFor(connection).verify(connection.apiKey);
    }
    return connection;
  }

  async execute(
    task: AiTask,
    ctx: RunContext,
  ): Promise<Record<string, unknown>> {
    const connection = this.connectionOf(ctx.credential?.credentials);
    const guarded = applyGuard(task.text, task.piiCategories);
    const guardedTask: AiTask = { ...task, text: guarded.text };
    const request = buildRequest(
      guardedTask,
      this.config,
      this.prompts.render(guardedTask),
      connection,
    );
    const provider = request.provider;
    const meta: AiMeta = {
      provider: request.provider,
      model: request.model,
      promptVersion: request.promptVersion,
      cached: false,
      dryRun: false,
      guard: guarded.verdict,
      inputTokens: 0,
      outputTokens: 0,
    };

    if (request.prompt.length > this.config.maxInputChars) {
      this.count('refused_size', provider);
      throw new ActionError(
        `AI input is ${request.prompt.length} characters; the limit is ${this.config.maxInputChars}`,
        'fatal',
      );
    }

    if (task.dryRun) {
      this.count('dry_run', provider);
      return {
        ...Object.fromEntries(
          task.fields.map((field) => [field.key, emptyValue(field.type)]),
        ),
        [META_KEY]: { ...meta, dryRun: true, request },
      };
    }

    const userId = ctx.credential?.userId;
    if (!userId) {
      throw new ActionError('The AI node needs a connection', 'fatal');
    }

    const key = cacheKey(request);
    const now = this.clock();
    if (task.useCache) {
      const hit = await this.cache.get(userId, key, now);
      if (hit) {
        this.count('cached', provider);
        return {
          ...(restoreGuarded(
            checkOutput(task.fields, hit.output),
            guarded.placeholders,
          ) as Record<string, unknown>),
          [META_KEY]: {
            ...meta,
            cached: true,
            inputTokens: hit.inputTokens,
            outputTokens: hit.outputTokens,
          },
        };
      }
    }

    const day = utcDay(now);
    const used = await this.usage.today(userId, day);
    if (used.calls >= this.config.dailyCallsPerUser) {
      this.count('refused_quota', provider);
      throw new ActionError(
        `Daily AI quota reached: ${used.calls}/${this.config.dailyCallsPerUser} calls. It resets at 00:00 UTC.`,
        'fatal',
      );
    }
    if (used.tokens >= this.config.dailyTokensPerUser) {
      this.count('refused_quota', provider);
      throw new ActionError(
        `Daily AI quota reached: ${used.tokens}/${this.config.dailyTokensPerUser} tokens. It resets at 00:00 UTC.`,
        'fatal',
      );
    }

    const trace = {
      userId,
      runId: ctx.runId,
      nodeId: ctx.nodeId,
      request,
      guardVerdict: guarded.verdict,
    };
    const startedAt = Date.now();
    let response;
    try {
      response = await this.modelFor(connection).complete(
        { task: guardedTask, request, timeoutMs: this.config.timeoutMs },
        connection?.apiKey ?? apiKeyOf(ctx),
      );
    } catch (error) {
      await this.usage.record({
        ...trace,
        error: (error as Error).message,
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - startedAt,
      });
      this.count(
        error instanceof ModelTimeoutError ? 'timeout' : 'failed',
        provider,
      );
      throw error;
    }

    await this.usage.record({
      ...trace,
      output: response.output,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
      latencyMs: Date.now() - startedAt,
    });
    backendMetrics.aiTokens.add(response.inputTokens, {
      provider: request.provider,
      direction: 'input',
    });
    backendMetrics.aiTokens.add(response.outputTokens, {
      provider: request.provider,
      direction: 'output',
    });

    const output = restoreGuarded(
      checkOutput(task.fields, response.output),
      guarded.placeholders,
    ) as Record<string, unknown>;
    if (task.useCache) {
      await this.cache.put(
        userId,
        key,
        {
          output,
          inputTokens: response.inputTokens,
          outputTokens: response.outputTokens,
        },
        new Date(now.getTime() + this.config.cacheTtlSec * 1000),
      );
    }
    this.count('sent', provider);

    return {
      ...output,
      [META_KEY]: {
        ...meta,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
      },
    };
  }

  private count(outcome: Outcome, provider: AiProvider): void {
    backendMetrics.aiRequests.add(1, {
      provider,
      outcome,
    });
  }
}

let runtime: AiRuntime | undefined;

export function setAiRuntime(value: AiRuntime | undefined): void {
  runtime = value;
}

export function aiRuntime(): AiRuntime {
  if (!runtime) {
    throw new ActionError('The AI runtime is not configured', 'fatal');
  }
  return runtime;
}

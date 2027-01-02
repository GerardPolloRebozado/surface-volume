import type { RunContext } from '../../workflow/context.types';
import { readAiConfig, type AiConfig } from './ai.config';
import {
  AiRuntime,
  type AiCacheStore,
  type AiCallRecord,
  type AiUsageStore,
  type CachedAiResponse,
} from './ai.runtime';
import { classifyTask } from './actions/classify';
import { extractTask } from './actions/extract';
import { DeterministicModel } from './models/deterministic.model';
import type { AiConnection } from './ai.providers';
import { ModelTimeoutError, type LanguageModel } from './models/language-model';
import { committedPrompts } from './ai.testing-spec';

class MemoryCache implements AiCacheStore {
  rows = new Map<string, { value: CachedAiResponse; expiresAt: Date }>();
  get(userId: string, key: string, now: Date) {
    const row = this.rows.get(`${userId}:${key}`);
    return Promise.resolve(row && row.expiresAt > now ? row.value : undefined);
  }
  put(userId: string, key: string, value: CachedAiResponse, expiresAt: Date) {
    this.rows.set(`${userId}:${key}`, { value, expiresAt });
    return Promise.resolve();
  }
}

class MemoryUsage implements AiUsageStore {
  calls = 0;
  tokens = 0;
  today() {
    return Promise.resolve({ calls: this.calls, tokens: this.tokens });
  }
  records: AiCallRecord[] = [];
  record(call: AiCallRecord) {
    this.records.push(call);
    this.calls += 1;
    this.tokens += call.inputTokens + call.outputTokens;
    return Promise.resolve();
  }
}

function countingModel() {
  const inner = new DeterministicModel();
  const complete = jest.spyOn(inner, 'complete');
  return { model: inner, complete };
}

const ctx: RunContext = {
  inputs: {},
  runId: 'run-1',
  nodeId: 'classify_1',
  store: {
    get: () => Promise.resolve(undefined),
    set: () => Promise.resolve(),
    delete: () => Promise.resolve(),
  },
  credential: {
    id: 'connection-1',
    userId: 'user-1',
    appId: 'ai',
    displayName: 'AI',
    credentials: { apiKey: 'sk-test-not-a-real-key' },
    status: 'active',
  },
};

const classifyInputs = {
  text: 'There is a bug in the login page',
  categories: 'question, bug, praise',
};

function runtimeWith(overrides: Partial<AiConfig> = {}) {
  const { model, complete } = countingModel();
  const cache = new MemoryCache();
  const usage = new MemoryUsage();
  const runtime = new AiRuntime(
    { ...readAiConfig({}), ...overrides },
    () => model,
    cache,
    usage,
    committedPrompts,
    () => new Date('2026-12-12T10:00:00Z'),
  );
  return { runtime, complete, cache, usage };
}

describe('AiRuntime', () => {
  it('publishes the declared keys and meta', async () => {
    const { runtime } = runtimeWith();
    const outputs = await runtime.execute(classifyTask(classifyInputs), ctx);
    expect(outputs).toEqual({
      category: 'bug',
      confidence: 0.9,
      reason: 'The text mentions "bug".',
      meta: {
        provider: 'deterministic',
        model: 'claude-opus-5-5',
        promptVersion: committedPrompts.active('classify'),
        cached: false,
        dryRun: false,
        guard: { suspectedInjection: false, patterns: [], redacted: {} },
        inputTokens: expect.any(Number),
        outputTokens: expect.any(Number),
      },
    });
    expect(JSON.stringify(outputs)).not.toContain('sk-test');
  });

  it('traces each outbound call against its run step, without the key', async () => {
    const { runtime, usage } = runtimeWith();
    await runtime.execute(classifyTask(classifyInputs), ctx);
    expect(usage.records).toHaveLength(1);
    expect(usage.records[0]).toMatchObject({
      userId: 'user-1',
      runId: 'run-1',
      nodeId: 'classify_1',
      output: { category: 'bug' },
    });
    expect(JSON.stringify(usage.records)).not.toContain('sk-test');
  });

  it('serves an identical request from the cache without a second call', async () => {
    const { runtime, complete, usage } = runtimeWith();
    const first = await runtime.execute(classifyTask(classifyInputs), ctx);
    const second = await runtime.execute(classifyTask(classifyInputs), ctx);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(usage.calls).toBe(1);
    expect(second.category).toBe(first.category);
    expect(second.meta).toMatchObject({ cached: true });
  });

  it('calls again when the cache is turned off for the node', async () => {
    const { runtime, complete } = runtimeWith();
    const task = classifyTask({ ...classifyInputs, useCache: 'false' });
    const first = await runtime.execute(task, ctx);
    const second = await runtime.execute(task, ctx);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(second).toEqual(first);
  });

  it('dry run shows the request and sends nothing', async () => {
    const { runtime, complete, usage } = runtimeWith();
    const task = classifyTask({ ...classifyInputs, dryRun: true });
    const outputs = await runtime.execute(task, ctx);

    expect(complete).not.toHaveBeenCalled();
    expect(usage.calls).toBe(0);
    expect(outputs).toMatchObject({ category: '', confidence: 0, reason: '' });
    expect(outputs.meta).toMatchObject({
      dryRun: true,
      request: runtime.preview(task),
    });
  });

  it('sends the instructions of the version pinned on the node', async () => {
    const { runtime, usage } = runtimeWith();
    const outputs = await runtime.execute(
      classifyTask({ ...classifyInputs, promptVersion: 'classify@1' }),
      ctx,
    );
    expect(outputs.meta).toMatchObject({ promptVersion: 'classify@1' });
    expect(usage.records[0].request).toMatchObject({
      promptVersion: 'classify@1',
      system: committedPrompts.get('classify@1').system,
    });
  });

  it('does not serve one version from the cache of another', async () => {
    const { runtime, complete } = runtimeWith();
    await runtime.execute(
      classifyTask({ ...classifyInputs, promptVersion: 'classify@1' }),
      ctx,
    );
    const second = await runtime.execute(
      classifyTask({ ...classifyInputs, promptVersion: 'classify@2' }),
      ctx,
    );
    expect(complete).toHaveBeenCalledTimes(2);
    expect(second.meta).toMatchObject({ cached: false });
  });

  it('fails the step for an unknown prompt version, before calling', async () => {
    const { runtime, complete } = runtimeWith();
    await expect(
      runtime.execute(
        classifyTask({ ...classifyInputs, promptVersion: 'classify@99' }),
        ctx,
      ),
    ).rejects.toMatchObject({
      kind: 'fatal',
      message: expect.stringMatching(
        /^Unknown prompt version classify@99; available: classify@1, classify@2/,
      ),
    });
    expect(complete).not.toHaveBeenCalled();
  });

  it('refuses an input over the size limit before calling', async () => {
    const { runtime, complete } = runtimeWith({ maxInputChars: 50 });
    await expect(
      runtime.execute(classifyTask(classifyInputs), ctx),
    ).rejects.toThrow(/^AI input is \d+ characters; the limit is 50$/);
    expect(complete).not.toHaveBeenCalled();
  });

  it('refuses a call once the daily call quota is used', async () => {
    const { runtime, complete } = runtimeWith({ dailyCallsPerUser: 2 });
    const task = (n: number) =>
      extractTask({ text: `Amount: ${n}`, fields: 'amount' });
    await runtime.execute(task(1), ctx);
    await runtime.execute(task(2), ctx);
    await expect(runtime.execute(task(3), ctx)).rejects.toMatchObject({
      kind: 'fatal',
      message: 'Daily AI quota reached: 2/2 calls. It resets at 00:00 UTC.',
    });
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('still serves cached answers once the quota is used', async () => {
    const { runtime } = runtimeWith({ dailyCallsPerUser: 1 });
    await runtime.execute(classifyTask(classifyInputs), ctx);
    await expect(
      runtime.execute(classifyTask(classifyInputs), ctx),
    ).resolves.toMatchObject({ meta: { cached: true } });
  });

  it('refuses a call once the daily token quota is used', async () => {
    const { runtime } = runtimeWith({ dailyTokensPerUser: 10 });
    await runtime.execute(classifyTask(classifyInputs), ctx);
    await expect(
      runtime.execute(
        classifyTask({ ...classifyInputs, text: 'a question' }),
        ctx,
      ),
    ).rejects.toThrow(/tokens\. It resets at 00:00 UTC\.$/);
  });

  it('counts a timed-out call and reports it as retryable', async () => {
    const model: LanguageModel = {
      provider: 'anthropic',
      complete: () => Promise.reject(new ModelTimeoutError(500)),
      verify: () => Promise.resolve(),
    };
    const usage = new MemoryUsage();
    const runtime = new AiRuntime(
      readAiConfig({ AI_PROVIDER: 'live', AI_TIMEOUT_MS: '500' }),
      () => model,
      new MemoryCache(),
      usage,
      committedPrompts,
    );
    await expect(
      runtime.execute(classifyTask(classifyInputs), ctx),
    ).rejects.toMatchObject({
      kind: 'retryable',
      message: 'AI request timed out after 500 ms',
    });
    expect(usage.calls).toBe(1);
    expect(usage.records[0]).toMatchObject({
      error: 'AI request timed out after 500 ms',
      inputTokens: 0,
    });
  });

  it('rejects a model answer that breaks the declared shape', async () => {
    const model: LanguageModel = {
      provider: 'anthropic',
      complete: () =>
        Promise.resolve({
          output: { amount: 'lots' },
          inputTokens: 1,
          outputTokens: 1,
        }),
      verify: () => Promise.resolve(),
    };
    const runtime = new AiRuntime(
      readAiConfig({}),
      () => model,
      new MemoryCache(),
      new MemoryUsage(),
      committedPrompts,
    );
    await expect(
      runtime.execute(
        extractTask({
          text: 'x',
          fields: '[{"key":"amount","type":"number"}]',
        }),
        ctx,
      ),
    ).rejects.toThrow('amount must be a number');
  });

  describe('live mode', () => {
    function liveRuntime() {
      const seen: (AiConnection | undefined)[] = [];
      const model: LanguageModel = {
        provider: 'openai',
        complete: jest.fn().mockResolvedValue({
          output: { category: 'bug', confidence: 0.7, reason: 'r' },
          inputTokens: 3,
          outputTokens: 2,
        }),
        verify: jest.fn().mockResolvedValue(undefined),
      };
      const runtime = new AiRuntime(
        readAiConfig({ AI_PROVIDER: 'live' }),
        (connection) => {
          seen.push(connection);
          return model;
        },
        new MemoryCache(),
        new MemoryUsage(),
        committedPrompts,
      );
      return { runtime, seen, model };
    }

    function withCredentials(credentials: Record<string, string>): RunContext {
      return { ...ctx, credential: { ...ctx.credential!, credentials } };
    }

    it("calls the model of the connection's provider with its key", async () => {
      const { runtime, seen, model } = liveRuntime();
      const outputs = await runtime.execute(
        classifyTask(classifyInputs),
        withCredentials({
          provider: 'openai',
          apiKey: 'sk-test-not-a-real-key',
          model: 'gpt-test',
        }),
      );

      expect(seen).toEqual([
        {
          provider: 'openai',
          apiKey: 'sk-test-not-a-real-key',
          model: 'gpt-test',
          baseUrl: 'https://api.openai.com/v1',
        },
      ]);
      expect(model.complete).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            provider: 'openai',
            model: 'gpt-test',
          }),
        }),
        'sk-test-not-a-real-key',
      );
      expect(outputs.meta).toMatchObject({
        provider: 'openai',
        model: 'gpt-test',
      });
    });

    it('reads a connection saved before providers existed as Anthropic', async () => {
      const { runtime, seen } = liveRuntime();
      await runtime.execute(classifyTask(classifyInputs), ctx);
      expect(seen[0]).toMatchObject({
        provider: 'anthropic',
        model: 'claude-opus-5-5',
      });
    });

    it('refuses a non-Anthropic connection without a model before calling', async () => {
      const { runtime, model } = liveRuntime();
      await expect(
        runtime.execute(
          classifyTask(classifyInputs),
          withCredentials({ provider: 'mistral', apiKey: 'k' }),
        ),
      ).rejects.toMatchObject({
        kind: 'fatal',
        message: 'Enter the model name to use with Mistral',
      });
      expect(model.complete).not.toHaveBeenCalled();
    });

    it('verifies the key with the model of the chosen provider', async () => {
      const { runtime, model } = liveRuntime();
      await expect(
        runtime.verify({ provider: 'groq', apiKey: 'k', model: 'm' }),
      ).resolves.toMatchObject({ provider: 'groq' });
      expect(model.verify).toHaveBeenCalledWith('k');
    });
  });
});

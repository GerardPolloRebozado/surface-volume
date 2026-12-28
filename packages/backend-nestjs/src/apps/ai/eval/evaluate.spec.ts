import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ActionError } from '../../../workflow/actions.types';
import { classifyTask } from '../actions/classify';
import { readAiConfig } from '../ai.config';
import type { AiConnection } from '../ai.providers';
import { buildRequest } from '../ai.request';
import { DeterministicModel } from '../models/deterministic.model';
import type {
  LanguageModel,
  ModelCall,
  ModelResponse,
} from '../models/language-model';
import {
  defaultPromptsDir,
  PromptLibrary,
  renderPrompt,
} from '../prompt-library';
import { parseEvalDataset } from './dataset';
import { labelledDataset } from './eval.testing-spec';
import { evaluate, runPass, type LiveTarget } from './evaluate';
import { formatReport, parseRecord, scoreRecord } from './report';

const SECRET = 'gsk-test-secret-value-0123456789';
const library = new PromptLibrary();
const dataset = parseEvalDataset(labelledDataset());
const controlConfig = readAiConfig({ AI_PROVIDER: 'deterministic' });
const liveConfig = readAiConfig({ AI_PROVIDER: 'live' });
const connection: AiConnection = {
  provider: 'groq',
  apiKey: SECRET,
  model: 'test-model',
  baseUrl: 'https://api.groq.com/openai/v1',
};
const noSleep = () => Promise.resolve();

class ScriptedModel implements LanguageModel {
  readonly provider = 'groq' as const;
  readonly calls: ModelCall[] = [];
  constructor(private readonly answer: (call: ModelCall) => Promise<string>) {}
  async complete(call: ModelCall): Promise<ModelResponse> {
    this.calls.push(call);
    return {
      output: { category: await this.answer(call) },
      inputTokens: 1,
      outputTokens: 1,
    };
  }
  verify(): Promise<void> {
    return Promise.resolve();
  }
}

function live(model: LanguageModel, repeat = 1): LiveTarget {
  return { model, config: liveConfig, connection, repeat };
}

function run(target?: LiveTarget, prompt = 'classify@2') {
  return evaluate({
    dataset,
    datasetPath: 'fixture.json',
    version: library.resolve('classify', prompt),
    date: '2026-12-23',
    controlConfig,
    live: target,
    pass: { sleep: noSleep, secret: SECRET },
  });
}

const expectedOf = (call: ModelCall) =>
  dataset.cases.find((item) => call.task.text === item.text)!.expected;

describe('evaluate', () => {
  it('runs the deterministic control without the network, identically every time', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const first = await run();
    const second = await run();
    expect(second).toEqual(first);
    expect(first.live).toBeUndefined();
    expect(first.control.target.provider).toBe('deterministic');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('sends the live model the same request as the node, with the chosen prompt', async () => {
    const model = new ScriptedModel((call) =>
      Promise.resolve(expectedOf(call)),
    );
    const record = await run(live(model), 'classify@4');
    const call = model.calls[0];
    const task = classifyTask({
      text: dataset.cases[0].text,
      categories: dataset.categories,
      promptVersion: 'classify@4',
    });
    const version = library.resolve('classify', 'classify@4');
    expect(call.request).toEqual(
      buildRequest(task, liveConfig, renderPrompt(version, task), connection),
    );
    expect(call.request.model).toBe('test-model');
    expect(record.live?.target).toEqual({
      provider: 'groq',
      model: 'test-model',
    });
    expect(scoreRecord(record).live?.pooled.macroF1).toBe(1);
  });

  it('keeps every repeat so run-to-run noise is visible', async () => {
    let calls = 0;
    const model = new ScriptedModel((call) =>
      Promise.resolve(
        calls++ < dataset.cases.length ? expectedOf(call) : 'spam',
      ),
    );
    const record = await run(live(model, 2));
    const score = scoreRecord(record).live!;
    expect(score.passes.map((pass) => pass.correct)).toEqual([16, 4]);
    expect(score.pooled.total).toBe(32);
  });

  it('retries a rate-limited call, then records an invalid answer', async () => {
    const waits: number[] = [];
    let attempts = 0;
    const model = new ScriptedModel(() => {
      attempts += 1;
      return Promise.reject(
        new ActionError(
          'The AI provider is rate limiting this key',
          'rate_limited',
        ),
      );
    });
    const answers = await runPass(
      parseEvalDataset(labelledDataset()),
      library.resolve('classify', 'classify@2'),
      model,
      liveConfig,
      connection,
      {
        maxRetries: 2,
        backoffMs: 100,
        sleep: (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      },
    );
    expect(attempts).toBe(16 * 3);
    expect(waits.slice(0, 2)).toEqual([100, 200]);
    expect(answers[0]).toEqual({
      caseId: 'c01',
      category: '',
      error: 'The AI provider is rate limiting this key',
    });
  });

  it('does not retry a fatal error', async () => {
    const model = new ScriptedModel(() =>
      Promise.reject(new ActionError('The model did not return JSON', 'fatal')),
    );
    const record = await run(live(model));
    expect(model.calls).toHaveLength(16);
    expect(scoreRecord(record).live?.pooled.invalid).toBe(16);
  });

  it('never writes the API key into the report or the record', async () => {
    const model = new ScriptedModel(() =>
      Promise.reject(new Error(`provider said: bad key ${SECRET}`)),
    );
    const record = await run(live(model));
    const json = JSON.stringify(record);
    expect(json).not.toContain(SECRET);
    expect(formatReport(record)).not.toContain(SECRET);
    expect(json).toContain('provider said: bad key [redacted]');
  });

  it('rescoring the saved record gives the same report', async () => {
    const model = new ScriptedModel((call) =>
      Promise.resolve(call.task.text.includes('?') ? 'question' : 'bug'),
    );
    const record = await run(live(model, 2));
    const saved = JSON.stringify(record, null, 2);
    expect(formatReport(parseRecord(saved))).toBe(formatReport(record));
  });

  it('refuses a record that is not an evaluation record', () => {
    expect(() => parseRecord('{"format":"other"}')).toThrow('ai-eval/1');
  });

  it('names the evaluated model, the control, the prompt and the labeller in the report', async () => {
    const model = new ScriptedModel((call) =>
      Promise.resolve(expectedOf(call)),
    );
    const report = formatReport(await run(live(model)));
    expect(report).toContain('Model evaluated: **groq `test-model`**');
    expect(report).toContain('Control: deterministic');
    expect(report).toContain('Prompt: classify@2 (2026-12-15)');
    expect(report).toContain('Labels: by Test annotator on 2026-12-23');
    expect(report).toContain('macro-F1');
    expect(report).toContain('| c01 | bug (doubt) |');
  });
});

describe('the control on the committed labelled set', () => {
  const committed = parseEvalDataset(
    readFileSync(
      join(defaultPromptsDir(), 'datasets', 'classify-support-eval.json'),
      'utf8',
    ),
  );

  it.each([
    ['classify@2', 19, 0.445],
    ['classify@4', 17, 0.4],
  ])('pins %s at %i/42 correct, macro-F1 %d', async (prompt, correct, f1) => {
    const record = await evaluate({
      dataset: committed,
      datasetPath: 'classify-support-eval.json',
      version: library.resolve('classify', prompt),
      date: '2026-12-28',
      controlConfig,
    });
    const { pooled } = scoreRecord(record).control;
    expect(pooled.correct).toBe(correct);
    expect(pooled.total).toBe(42);
    expect(pooled.macroF1).toBeCloseTo(f1, 3);
  });
});

describe('classify@4 against the control', () => {
  it('answers like classify@2 wherever a signal word decides', async () => {
    const offline = new DeterministicModel();
    const answer = async (prompt: string, text: string) => {
      const version = library.resolve('classify', prompt);
      const task = classifyTask({
        text,
        categories: dataset.categories,
        promptVersion: prompt,
      });
      const request = buildRequest(
        task,
        controlConfig,
        renderPrompt(version, task),
      );
      return (await offline.complete({ task, request, timeoutMs: 1 })).output;
    };
    let decidedBySignal = 0;
    for (const item of dataset.cases) {
      const before = await answer('classify@2', item.text);
      if (String(before.reason).includes('request hash')) continue;
      decidedBySignal += 1;
      expect((await answer('classify@4', item.text)).category).toBe(
        before.category,
      );
    }
    expect(decidedBySignal).toBeGreaterThan(8);
  });
});

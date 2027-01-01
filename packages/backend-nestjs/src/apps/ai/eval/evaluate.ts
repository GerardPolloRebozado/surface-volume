import { ActionError } from '../../../workflow/actions.types';
import { classifyTask } from '../actions/classify';
import type { AiConfig } from '../ai.config';
import type { AiConnection } from '../ai.providers';
import { buildRequest } from '../ai.request';
import { DeterministicModel } from '../models/deterministic.model';
import type { LanguageModel } from '../models/language-model';
import { renderPrompt, type PromptVersion } from '../prompt-library';
import type { EvalCase, EvalDataset, LabelProvenance } from './dataset';

export const RECORD_FORMAT = 'ai-eval/1';
export const CONTROL_TARGET: EvalTarget = {
  provider: 'deterministic',
  model: 'DeterministicModel (offline)',
};

export interface EvalTarget {
  provider: string;
  model: string;
}

export interface EvalAnswer {
  caseId: string;
  category: string;
  error?: string;
}

export interface EvalSide {
  target: EvalTarget;
  passes: EvalAnswer[][];
}

export interface EvalRecord {
  format: typeof RECORD_FORMAT;
  date: string;
  dataset: {
    name: string;
    path: string;
    sha256: string;
    labels: LabelProvenance;
  };
  categories: string[];
  cases: EvalCase[];
  promptVersion: { id: string; date: string; changelog: string };
  control: EvalSide;
  live?: EvalSide;
}

export interface PassOptions {
  delayMs?: number;
  backoffMs?: number;
  maxRetries?: number;
  secret?: string;
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
}

export interface LiveTarget {
  model: LanguageModel;
  config: AiConfig;
  connection: AiConnection;
  repeat: number;
}

export interface EvaluateInput {
  dataset: EvalDataset;
  datasetPath: string;
  version: PromptVersion;
  date: string;
  controlConfig: AiConfig;
  live?: LiveTarget;
  pass?: PassOptions;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function isTransient(error: unknown): error is ActionError {
  return (
    error instanceof ActionError &&
    (error.kind === 'rate_limited' || error.kind === 'retryable')
  );
}

function scrub(message: string, secret: string | undefined): string {
  return secret ? message.split(secret).join('[redacted]') : message;
}

export async function runPass(
  dataset: EvalDataset,
  version: PromptVersion,
  model: LanguageModel,
  config: AiConfig,
  connection: AiConnection | undefined,
  options: PassOptions = {},
): Promise<EvalAnswer[]> {
  const sleep = options.sleep ?? wait;
  const maxRetries = options.maxRetries ?? 4;
  const backoffMs = options.backoffMs ?? 2000;
  const answers: EvalAnswer[] = [];
  for (const [index, item] of dataset.cases.entries()) {
    if (index > 0 && options.delayMs) await sleep(options.delayMs);
    const task = classifyTask({
      text: item.text,
      categories: dataset.categories,
      promptVersion: version.id,
    });
    const request = buildRequest(
      task,
      config,
      renderPrompt(version, task),
      connection,
    );
    for (let attempt = 0; ; attempt += 1) {
      try {
        const response = await model.complete(
          { task, request, timeoutMs: config.timeoutMs },
          connection?.apiKey,
        );
        const category = response.output.category;
        answers.push({
          caseId: item.id,
          category: typeof category === 'string' ? category.trim() : '',
        });
        break;
      } catch (error) {
        if (isTransient(error) && attempt < maxRetries) {
          await sleep(error.retryAfterMs ?? backoffMs * 2 ** attempt);
          continue;
        }
        const message = error instanceof Error ? error.message : String(error);
        answers.push({
          caseId: item.id,
          category: '',
          error: scrub(message, options.secret),
        });
        break;
      }
    }
    options.onProgress?.(index + 1, dataset.cases.length);
  }
  return answers;
}

export async function evaluate(input: EvaluateInput): Promise<EvalRecord> {
  const { dataset, version, live } = input;
  const control = await runPass(
    dataset,
    version,
    new DeterministicModel(),
    input.controlConfig,
    undefined,
  );
  const record: EvalRecord = {
    format: RECORD_FORMAT,
    date: input.date,
    dataset: {
      name: dataset.name,
      path: input.datasetPath,
      sha256: dataset.sha256,
      labels: dataset.labels,
    },
    categories: dataset.categories,
    cases: dataset.cases,
    promptVersion: {
      id: version.id,
      date: version.date,
      changelog: version.changelog,
    },
    control: { target: CONTROL_TARGET, passes: [control] },
  };
  if (!live) return record;
  const passes: EvalAnswer[][] = [];
  for (let pass = 0; pass < live.repeat; pass += 1) {
    passes.push(
      await runPass(
        dataset,
        version,
        live.model,
        live.config,
        live.connection,
        input.pass,
      ),
    );
  }
  return {
    ...record,
    live: {
      target: {
        provider: live.connection.provider,
        model: live.connection.model,
      },
      passes,
    },
  };
}

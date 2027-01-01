import { createHash } from 'node:crypto';
import type { AiConfig } from './ai.config';
import { buildRequest } from './ai.request';
import { classifyTask } from './actions/classify';
import type { LanguageModel } from './models/language-model';
import { renderPrompt, type PromptLibrary } from './prompt-library';

export const MIN_CASES = 10;
export const MEASURE = 'accuracy';

export interface ComparisonCase {
  id: string;
  text: string;
  expected: string;
}

export interface ComparisonDataset {
  name: string;
  task: 'classify';
  categories: string[];
  cases: ComparisonCase[];
}

export interface VersionResult {
  id: string;
  date: string;
  changelog: string;
  correct: number;
  total: number;
  accuracy: number;
  answers: Record<string, string>;
}

export interface Comparison {
  measure: typeof MEASURE;
  dataset: { name: string; sha256: string; cases: number };
  provider: string;
  model: string;
  cases: ComparisonCase[];
  versions: [VersionResult, VersionResult];
}

export class ComparisonError extends Error {}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

export function datasetDigest(source: string): string {
  return createHash('sha256').update(source).digest('hex');
}

export interface DatasetOptions {
  minCases?: number;
}

export function parseDataset(
  source: string,
  options: DatasetOptions = {},
): ComparisonDataset {
  const minCases = options.minCases ?? MIN_CASES;
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    throw new ComparisonError('The dataset is not valid JSON');
  }
  if (!isObject(raw))
    throw new ComparisonError('The dataset must be an object');
  if (raw.task !== 'classify') {
    throw new ComparisonError('Only classify datasets can be compared');
  }
  if (raw.measure !== undefined && raw.measure !== MEASURE) {
    throw new ComparisonError(`The only measure is "${MEASURE}"`);
  }
  const categories = raw.categories;
  if (
    !Array.isArray(categories) ||
    categories.length < 2 ||
    !categories.every(nonEmptyString)
  ) {
    throw new ComparisonError('The dataset needs at least two categories');
  }
  if (!Array.isArray(raw.cases)) {
    throw new ComparisonError('The dataset needs a cases list');
  }
  const seen = new Set<string>();
  const cases = raw.cases.map((item: unknown, index): ComparisonCase => {
    if (
      !isObject(item) ||
      !nonEmptyString(item.id) ||
      !nonEmptyString(item.text) ||
      !nonEmptyString(item.expected)
    ) {
      throw new ComparisonError(
        `Case ${index + 1} needs a non-empty id, text and expected`,
      );
    }
    if (seen.has(item.id)) {
      throw new ComparisonError(`Case id "${item.id}" appears twice`);
    }
    if (!categories.includes(item.expected)) {
      throw new ComparisonError(
        `Case "${item.id}" expects "${item.expected}", which is not a category`,
      );
    }
    seen.add(item.id);
    return { id: item.id, text: item.text, expected: item.expected };
  });
  if (cases.length < minCases) {
    throw new ComparisonError(
      `The dataset has ${cases.length} cases; a comparison needs at least ${minCases}`,
    );
  }
  return {
    name: nonEmptyString(raw.name) ? raw.name : 'dataset',
    task: 'classify',
    categories,
    cases,
  };
}

async function score(
  library: PromptLibrary,
  model: LanguageModel,
  config: AiConfig,
  dataset: ComparisonDataset,
  id: string,
): Promise<VersionResult> {
  const version = library.resolve('classify', id);
  const answers: Record<string, string> = {};
  let correct = 0;
  for (const item of dataset.cases) {
    const task = classifyTask({
      text: item.text,
      categories: dataset.categories,
      promptVersion: version.id,
    });
    const request = buildRequest(task, config, renderPrompt(version, task));
    const response = await model.complete(
      { task, request, timeoutMs: config.timeoutMs },
      undefined,
    );
    const answer = String(response.output.category ?? '');
    answers[item.id] = answer;
    if (answer === item.expected) correct += 1;
  }
  const total = dataset.cases.length;
  return {
    id: version.id,
    date: version.date,
    changelog: version.changelog,
    correct,
    total,
    accuracy: correct / total,
    answers,
  };
}

export async function comparePromptVersions(
  library: PromptLibrary,
  model: LanguageModel,
  config: AiConfig,
  source: string,
  first: string,
  second: string,
): Promise<Comparison> {
  const dataset = parseDataset(source);
  if (first.trim() === second.trim()) {
    throw new ComparisonError('Name two different versions to compare');
  }
  const versions: [VersionResult, VersionResult] = [
    await score(library, model, config, dataset, first),
    await score(library, model, config, dataset, second),
  ];
  return {
    measure: MEASURE,
    dataset: {
      name: dataset.name,
      sha256: datasetDigest(source),
      cases: dataset.cases.length,
    },
    provider: model.provider,
    model: config.model,
    cases: dataset.cases,
    versions,
  };
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function table(rows: string[][]): string[] {
  return rows.map((row) => `| ${row.join(' | ')} |`);
}

export function formatComparison(
  comparison: Comparison,
  context: { date: string; datasetPath: string },
): string {
  const [a, b] = comparison.versions;
  const lines = [
    `# Prompt comparison: ${a.id} vs ${b.id}`,
    '',
    `- Date: ${context.date}`,
    `- Dataset: \`${context.datasetPath}\` (${comparison.dataset.cases} cases, sha256 \`${comparison.dataset.sha256.slice(0, 16)}\`)`,
    `- Model: ${comparison.provider} (${comparison.model})`,
    `- Measure: \`${comparison.measure}\` = cases whose category equals the expected one, over all cases`,
    `- ${a.id} (${a.date}): ${a.changelog}`,
    `- ${b.id} (${b.date}): ${b.changelog}`,
    '',
    ...table([
      ['measure', a.id, b.id],
      ['---', '---:', '---:'],
      [
        comparison.measure,
        `${a.correct}/${a.total} (${percent(a.accuracy)})`,
        `${b.correct}/${b.total} (${percent(b.accuracy)})`,
      ],
    ]),
    '',
    ...table([
      ['case', 'expected', a.id, b.id, ''],
      ['---', '---', '---', '---', '---'],
      ...comparison.cases.map((item) => {
        const left = a.answers[item.id];
        const right = b.answers[item.id];
        const mark = (answer: string) =>
          answer === item.expected ? answer : `**${answer}** ✗`;
        return [
          item.id,
          item.expected,
          mark(left),
          mark(right),
          left === right ? '' : 'changed',
        ];
      }),
    ]),
    '',
  ];
  return lines.join('\n');
}

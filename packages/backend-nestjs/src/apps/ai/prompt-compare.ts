import { createHash } from 'node:crypto';
import type { AiConfig } from './ai.config';
import { buildRequest } from './ai.request';
import { classifyTask } from './actions/classify';
import { extractTask } from './actions/extract';
import type { DeclaredField } from './ai.shape';
import type { LanguageModel } from './models/language-model';
import { renderPrompt, type PromptLibrary } from './prompt-library';

export const MIN_CASES = 10;
export const MEASURE = 'accuracy';
export const EXTRACT_MEASURE = 'field accuracy';

export interface ClassifyComparisonCase {
  id: string;
  text: string;
  expected: string;
}

export interface ExtractComparisonCase {
  id: string;
  text: string;
  expected: Record<string, unknown>;
}

export type ComparisonCase = ClassifyComparisonCase | ExtractComparisonCase;

export interface ComparisonDataset {
  name: string;
  task: 'classify' | 'extract';
  categories: string[];
  fields: DeclaredField[];
  cases: ComparisonCase[];
}

export interface VersionResult {
  id: string;
  date: string;
  changelog: string;
  correct: number;
  total: number;
  accuracy: number;
  answers: Record<string, unknown>;
}

export interface Comparison {
  measure: string;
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

const FIELD_TYPES = new Set(['string', 'number', 'boolean', 'list']);

function parseExtractFields(raw: unknown): DeclaredField[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ComparisonError('The extract dataset needs a fields list');
  }
  const seen = new Set<string>();
  return raw.map((item, index): DeclaredField => {
    if (
      !isObject(item) ||
      !nonEmptyString(item.key) ||
      typeof item.type !== 'string' ||
      !FIELD_TYPES.has(item.type)
    ) {
      throw new ComparisonError(
        `Field ${index + 1} needs a key and a type of string, number, boolean or list`,
      );
    }
    if (seen.has(item.key)) {
      throw new ComparisonError(`Field key "${item.key}" appears twice`);
    }
    seen.add(item.key);
    return {
      key: item.key,
      type: item.type as DeclaredField['type'],
      ...(typeof item.description === 'string'
        ? { description: item.description }
        : {}),
    };
  });
}

function checkExpectedValue(field: DeclaredField, value: unknown): boolean {
  switch (field.type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'list':
      return Array.isArray(value);
  }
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
  if (raw.task !== 'classify' && raw.task !== 'extract') {
    throw new ComparisonError(
      'The dataset task must be "classify" or "extract"',
    );
  }
  const measure = raw.task === 'classify' ? MEASURE : EXTRACT_MEASURE;
  if (raw.measure !== undefined && raw.measure !== measure) {
    throw new ComparisonError(
      `The only measure for ${raw.task} is "${measure}"`,
    );
  }
  if (!Array.isArray(raw.cases)) {
    throw new ComparisonError('The dataset needs a cases list');
  }

  if (raw.task === 'extract') {
    const fields = parseExtractFields(raw.fields);
    const seen = new Set<string>();
    const cases = raw.cases.map((item: unknown, index): ComparisonCase => {
      if (
        !isObject(item) ||
        !nonEmptyString(item.id) ||
        !nonEmptyString(item.text)
      ) {
        throw new ComparisonError(
          `Case ${index + 1} needs a non-empty id and text`,
        );
      }
      if (seen.has(item.id)) {
        throw new ComparisonError(`Case id "${item.id}" appears twice`);
      }
      if (!isObject(item.expected)) {
        throw new ComparisonError(`Case "${item.id}" needs an expected object`);
      }
      for (const field of fields) {
        if (!(field.key in item.expected)) {
          throw new ComparisonError(
            `Case "${item.id}" is missing expected field "${field.key}"`,
          );
        }
        if (!checkExpectedValue(field, item.expected[field.key])) {
          throw new ComparisonError(
            `Case "${item.id}" expected field "${field.key}" has the wrong type`,
          );
        }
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
      task: 'extract',
      categories: [],
      fields,
      cases,
    };
  }

  const categories = raw.categories;
  if (
    !Array.isArray(categories) ||
    categories.length < 2 ||
    !categories.every(nonEmptyString)
  ) {
    throw new ComparisonError('The dataset needs at least two categories');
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
    fields: [],
    cases,
  };
}

function valuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

async function score(
  library: PromptLibrary,
  model: LanguageModel,
  config: AiConfig,
  dataset: ComparisonDataset,
  id: string,
  apiKey?: string,
): Promise<VersionResult> {
  const version = library.resolve(dataset.task, id);
  const answers: Record<string, unknown> = {};
  let correct = 0;
  let total = 0;
  for (const item of dataset.cases) {
    const task =
      dataset.task === 'classify'
        ? classifyTask({
            text: item.text,
            categories: dataset.categories,
            promptVersion: version.id,
          })
        : extractTask({
            text: item.text,
            fields: JSON.stringify(dataset.fields),
            promptVersion: version.id,
          });
    const request = buildRequest(task, config, renderPrompt(version, task));
    const response = await model.complete(
      { task, request, timeoutMs: config.timeoutMs },
      apiKey,
    );
    if (dataset.task === 'classify') {
      const answer = String(response.output.category ?? '');
      answers[item.id] = answer;
      total += 1;
      if (answer === item.expected) correct += 1;
    } else {
      const expected = item.expected as Record<string, unknown>;
      const answer: Record<string, unknown> = {};
      for (const field of dataset.fields) {
        answer[field.key] = response.output[field.key];
        total += 1;
        if (valuesEqual(answer[field.key], expected[field.key])) correct += 1;
      }
      answers[item.id] = answer;
    }
  }
  return {
    id: version.id,
    date: version.date,
    changelog: version.changelog,
    correct,
    total,
    accuracy: total === 0 ? 0 : correct / total,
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
  options?: { apiKey?: string },
): Promise<Comparison> {
  const dataset = parseDataset(source);
  if (first.trim() === second.trim()) {
    throw new ComparisonError('Name two different versions to compare');
  }
  const versions: [VersionResult, VersionResult] = [
    await score(library, model, config, dataset, first, options?.apiKey),
    await score(library, model, config, dataset, second, options?.apiKey),
  ];
  return {
    measure: dataset.task === 'classify' ? MEASURE : EXTRACT_MEASURE,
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

function displayValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value ?? '');
}

export function formatComparison(
  comparison: Comparison,
  context: { date: string; datasetPath: string },
): string {
  const [a, b] = comparison.versions;
  const measureLine =
    comparison.measure === MEASURE
      ? `- Measure: \`${comparison.measure}\` = cases whose category equals the expected one, over all cases`
      : `- Measure: \`${comparison.measure}\` = extracted fields equal to the expected value, over all fields of all cases`;
  const lines = [
    `# Prompt comparison: ${a.id} vs ${b.id}`,
    '',
    `- Date: ${context.date}`,
    `- Dataset: \`${context.datasetPath}\` (${comparison.dataset.cases} cases, sha256 \`${comparison.dataset.sha256.slice(0, 16)}\`)`,
    `- Model: ${comparison.provider} (${comparison.model})`,
    measureLine,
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
        const left = displayValue(a.answers[item.id]);
        const right = displayValue(b.answers[item.id]);
        const expected = displayValue(item.expected);
        const mark = (answer: string) =>
          answer === expected ? answer : `**${answer}** ✗`;
        return [
          item.id,
          expected,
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

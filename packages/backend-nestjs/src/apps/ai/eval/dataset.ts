import {
  ComparisonError,
  datasetDigest,
  parseDataset,
  type ClassifyComparisonCase,
} from '../prompt-compare';

export const EVAL_MIN_CASES = 15;

export interface LabelProvenance {
  labelledBy: string;
  date: string;
  method: string;
  guideline: string;
  notes: string;
}

export interface EvalCase extends ClassifyComparisonCase {
  doubt?: string;
}

export interface EvalDataset {
  name: string;
  categories: string[];
  cases: EvalCase[];
  labels: LabelProvenance;
  sha256: string;
}

export class EvalDatasetError extends ComparisonError {}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function parseLabels(raw: unknown): LabelProvenance {
  if (!isObject(raw)) {
    throw new EvalDatasetError(
      'The dataset needs a "labels" block saying how and by whom it was labelled',
    );
  }
  for (const key of ['labelledBy', 'date', 'method', 'guideline'] as const) {
    if (!nonEmptyString(raw[key])) {
      throw new EvalDatasetError(`labels.${key} is missing`);
    }
  }
  const date = String(raw.date);
  if (!isCalendarDate(date)) {
    throw new EvalDatasetError(
      `labels.date "${date}" is not a YYYY-MM-DD date`,
    );
  }
  if (raw.notes !== undefined && typeof raw.notes !== 'string') {
    throw new EvalDatasetError('labels.notes must be text');
  }
  return {
    labelledBy: String(raw.labelledBy),
    date,
    method: String(raw.method),
    guideline: String(raw.guideline),
    notes: typeof raw.notes === 'string' ? raw.notes : '',
  };
}

function unlabelledIds(cases: unknown[]): string[] {
  return cases.flatMap((item, index) => {
    if (!isObject(item) || nonEmptyString(item.expected)) return [];
    return [nonEmptyString(item.id) ? item.id : `#${index + 1}`];
  });
}

export function parseEvalDataset(source: string): EvalDataset {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    throw new EvalDatasetError('The dataset is not valid JSON');
  }
  if (!isObject(raw)) {
    throw new EvalDatasetError('The dataset must be an object');
  }
  const rawCases = Array.isArray(raw.cases) ? raw.cases : [];
  const missing = unlabelledIds(rawCases);
  if (missing.length > 0) {
    const shown = missing.slice(0, 5).join(', ');
    const more = missing.length > 5 ? ', …' : '';
    throw new EvalDatasetError(
      `${missing.length} of ${rawCases.length} cases have no label yet (${shown}${more}); label them first, see the labelling guide`,
    );
  }
  const labels = parseLabels(raw.labels);
  const base = parseDataset(source, { minCases: EVAL_MIN_CASES });
  if (base.task !== 'classify') {
    throw new EvalDatasetError('AI-EVAL datasets are classify datasets');
  }
  const classifyCases = base.cases as ClassifyComparisonCase[];
  const doubts = new Map<string, string>();
  for (const item of rawCases) {
    if (!isObject(item) || item.doubt === undefined) continue;
    if (!nonEmptyString(item.doubt)) {
      throw new EvalDatasetError(
        `Case "${String(item.id)}" has an empty doubt`,
      );
    }
    doubts.set(String(item.id), item.doubt);
  }
  return {
    name: base.name,
    categories: base.categories,
    cases: classifyCases.map((item) => {
      const doubt = doubts.get(item.id);
      return doubt ? { ...item, doubt } : item;
    }),
    labels,
    sha256: datasetDigest(source),
  };
}

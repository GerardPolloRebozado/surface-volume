export interface LabellingCase {
  id: string;
  text: string;
  expected: string | null;
  doubt?: string;
}

export interface LabellingFile {
  name: string;
  task: string;
  categories: string[];
  labels: {
    labelledBy: string | null;
    date: string | null;
    method: string;
    guideline: string;
    notes: string;
  };
  cases: LabellingCase[];
}

export class LabellingError extends Error {}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readLabellingFile(source: string): LabellingFile {
  const raw: unknown = JSON.parse(source);
  if (
    !isObject(raw) ||
    !isObject(raw.labels) ||
    !Array.isArray(raw.categories) ||
    !Array.isArray(raw.cases)
  ) {
    throw new LabellingError(
      'Not a labelling file: needs categories, labels and cases',
    );
  }
  return raw as unknown as LabellingFile;
}

export function unlabelled(file: LabellingFile): LabellingCase[] {
  return file.cases.filter((item) => !item.expected);
}

export function withLabel(
  file: LabellingFile,
  id: string,
  label: string | null,
  doubt?: string,
): LabellingFile {
  if (label !== null && !file.categories.includes(label)) {
    throw new LabellingError(`"${label}" is not a category`);
  }
  if (!file.cases.some((item) => item.id === id)) {
    throw new LabellingError(`No case "${id}"`);
  }
  return {
    ...file,
    cases: file.cases.map((item) => {
      if (item.id !== id) return item;
      const next: LabellingCase = {
        id: item.id,
        text: item.text,
        expected: label,
      };
      return doubt?.trim() ? { ...next, doubt: doubt.trim() } : next;
    }),
  };
}

export function formatLabellingFile(file: LabellingFile): string {
  const head = JSON.stringify(
    {
      name: file.name,
      task: file.task,
      categories: file.categories,
      labels: file.labels,
    },
    null,
    2,
  ).replace(/\n}$/, '');
  const categories = JSON.stringify(file.categories);
  const cases = file.cases
    .map((item) => `    ${JSON.stringify(item)}`)
    .join(',\n');
  return `${head.replace(/"categories": \[[^\]]*\]/, `"categories": ${categories}`)},\n  "cases": [\n${cases}\n  ]\n}\n`;
}

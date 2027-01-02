import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readAiConfig } from './ai.config';
import { DeterministicModel } from './models/deterministic.model';
import {
  comparePromptVersions,
  formatComparison,
  parseDataset,
} from './prompt-compare';
import { defaultPromptsDir, PromptLibrary } from './prompt-library';

const library = new PromptLibrary();
const config = readAiConfig({ AI_PROVIDER: 'deterministic' });
const source = readFileSync(
  join(defaultPromptsDir(), 'datasets', 'classify-support.json'),
  'utf8',
);
const extractSource = readFileSync(
  join(defaultPromptsDir(), 'datasets', 'extract-support.json'),
  'utf8',
);

function compare(first: string, second: string, data = source) {
  return comparePromptVersions(
    library,
    new DeterministicModel(),
    config,
    data,
    first,
    second,
  );
}

describe('comparePromptVersions', () => {
  it('scores two versions on the committed dataset with the same measure', async () => {
    const result = await compare('classify@1', 'classify@2');
    expect(result.measure).toBe('accuracy');
    expect(result.dataset.cases).toBe(14);
    expect(
      result.versions.map(({ id, correct, total }) => ({ id, correct, total })),
    ).toEqual([
      { id: 'classify@1', correct: 6, total: 14 },
      { id: 'classify@2', correct: 13, total: 14 },
    ]);
  });

  it('shows the regression that classify@3 introduced', async () => {
    const result = await compare('classify@2', 'classify@3');
    expect(result.versions.map((version) => version.correct)).toEqual([13, 5]);
  });

  it('gives the same answer on every run, without the network', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const first = await compare('classify@1', 'classify@2');
    const second = await compare('classify@1', 'classify@2');
    expect(second).toEqual(first);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('prints the measure side by side with the version ids and dates', async () => {
    const report = formatComparison(await compare('classify@1', 'classify@2'), {
      date: '2026-12-15',
      datasetPath: 'prompts/datasets/classify-support.json',
    });
    expect(report).toContain('| measure | classify@1 | classify@2 |');
    expect(report).toContain('| accuracy | 6/14 (42.9%) | 13/14 (92.9%) |');
    expect(report).toContain('- Date: 2026-12-15');
    expect(report).toContain('- classify@1 (2026-12-12):');
  });

  it('scores extract versions by exact field accuracy', async () => {
    const result = await compare('extract@1', 'extract@2', extractSource);
    expect(result.measure).toBe('field accuracy');
    expect(result.dataset.cases).toBe(12);
    expect(
      result.versions.map(({ id, correct, total }) => ({ id, correct, total })),
    ).toEqual([
      { id: 'extract@1', correct: 36, total: 36 },
      { id: 'extract@2', correct: 36, total: 36 },
    ]);
    const report = formatComparison(result, {
      date: '2026-12-31',
      datasetPath: 'prompts/datasets/extract-support.json',
    });
    expect(report).toContain(
      '| field accuracy | 36/36 (100.0%) | 36/36 (100.0%) |',
    );
  });

  it('rejects an extract case missing an expected field', () => {
    const dataset = JSON.parse(extractSource) as {
      cases: Array<{ expected: Record<string, unknown> }>;
    };
    delete dataset.cases[0].expected.severity;
    expect(() => parseDataset(JSON.stringify(dataset))).toThrow(
      'missing expected field "severity"',
    );
  });

  it('refuses a dataset under ten cases, the same version twice and another task', async () => {
    const dataset = JSON.parse(source) as { cases: unknown[] };
    const small = JSON.stringify({
      ...dataset,
      cases: dataset.cases.slice(0, 9),
    });
    await expect(compare('classify@1', 'classify@2', small)).rejects.toThrow(
      'The dataset has 9 cases; a comparison needs at least 10',
    );
    await expect(compare('classify@1', 'classify@1')).rejects.toThrow(
      'Name two different versions to compare',
    );
    await expect(compare('classify@1', 'extract@1')).rejects.toThrow(
      'Prompt version extract@1 is for extract, not classify',
    );
  });

  it('refuses a case whose expected answer is not a category', () => {
    const dataset = JSON.parse(source) as {
      cases: { id: string; text: string; expected: string }[];
    };
    dataset.cases[0] = { ...dataset.cases[0], expected: 'feedback' };
    expect(() => parseDataset(JSON.stringify(dataset))).toThrow(
      'Case "q-export" expects "feedback", which is not a category',
    );
  });
});

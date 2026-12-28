import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaultPromptsDir } from '../prompt-library';
import { parseEvalDataset } from './dataset';
import { labelledDataset } from './eval.testing-spec';

describe('parseEvalDataset', () => {
  it('reads cases, labels provenance, doubts and the digest', () => {
    const dataset = parseEvalDataset(labelledDataset());
    expect(dataset.cases).toHaveLength(16);
    expect(dataset.labels).toEqual({
      labelledBy: 'Test annotator',
      date: '2026-12-23',
      method: 'single annotator',
      guideline: 'LABELLING.md',
      notes: '',
    });
    expect(dataset.cases[0].doubt).toBe('question: asks why');
    expect(dataset.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a set with fewer than 15 cases', () => {
    expect(() => parseEvalDataset(labelledDataset({ size: 14 }))).toThrow(
      'needs at least 15',
    );
  });

  it('refuses a set without a labels block', () => {
    expect(() => parseEvalDataset(labelledDataset({ labels: null }))).toThrow(
      'how and by whom',
    );
  });

  it('refuses a labels block without a labeller or with an impossible date', () => {
    expect(() =>
      parseEvalDataset(labelledDataset({ labels: { labelledBy: '' } })),
    ).toThrow('labels.labelledBy is missing');
    expect(() =>
      parseEvalDataset(labelledDataset({ labels: { date: '2026-02-30' } })),
    ).toThrow('is not a YYYY-MM-DD date');
  });

  it('names the cases that have no label yet', () => {
    expect(() =>
      parseEvalDataset(labelledDataset({ unlabelled: ['c03', 'c07'] })),
    ).toThrow('2 of 16 cases have no label yet (c03, c07)');
  });

  it('refuses a label that is not a category', () => {
    expect(() =>
      parseEvalDataset(labelledDataset({ relabel: { c02: 'feature' } })),
    ).toThrow('expects "feature", which is not a category');
  });

  it('accepts the committed set, labelled by a named person on a date', () => {
    const dataset = parseEvalDataset(
      readFileSync(
        join(defaultPromptsDir(), 'datasets', 'classify-support-eval.json'),
        'utf8',
      ),
    );
    expect(dataset.cases.length).toBeGreaterThanOrEqual(15);
    expect(dataset.labels.labelledBy).toBe('Ana P');
    expect(dataset.labels.date).toBe('2026-12-28');
  });
});

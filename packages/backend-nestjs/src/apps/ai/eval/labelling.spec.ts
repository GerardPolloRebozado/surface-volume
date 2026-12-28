import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaultPromptsDir } from '../prompt-library';
import { parseEvalDataset } from './dataset';
import {
  formatLabellingFile,
  readLabellingFile,
  unlabelled,
  withLabel,
  type LabellingFile,
} from './labelling';

const committed = readFileSync(
  join(defaultPromptsDir(), 'datasets', 'classify-support-eval.json'),
  'utf8',
);

function blank(): LabellingFile {
  const file = readLabellingFile(committed);
  return {
    ...file,
    labels: { ...file.labels, labelledBy: null, date: null },
    cases: file.cases.map(({ id, text }) => ({ id, text, expected: null })),
  };
}

function labelAll(file: LabellingFile): LabellingFile {
  return file.cases.reduce(
    (current, item, index) =>
      withLabel(current, item.id, file.categories[index % 4]),
    file,
  );
}

describe('labelling', () => {
  it('keeps every case, text and the provenance block when it rewrites the file', () => {
    const file = readLabellingFile(committed);
    const again = readLabellingFile(formatLabellingFile(file));
    expect(again).toEqual(file);
  });

  it('sets one label and an optional doubt, leaving the other cases alone', () => {
    const file = blank();
    const next = withLabel(file, 'e05', 'bug', '  question: asks why  ');
    expect(next.cases[4]).toEqual({
      id: 'e05',
      text: file.cases[4].text,
      expected: 'bug',
      doubt: 'question: asks why',
    });
    expect(next.cases.filter((item) => item.expected)).toHaveLength(1);
    expect(unlabelled(next)).toHaveLength(file.cases.length - 1);
  });

  it('can take a label back, which also drops its doubt', () => {
    const file = blank();
    const labelled = withLabel(file, 'e01', 'spam', 'praise: unsure');
    expect(withLabel(labelled, 'e01', null).cases[0]).toEqual(file.cases[0]);
  });

  it('refuses a label that is not a category, or an unknown case', () => {
    const file = readLabellingFile(committed);
    expect(() => withLabel(file, 'e01', 'feature')).toThrow(
      '"feature" is not a category',
    );
    expect(() => withLabel(file, 'e99', 'bug')).toThrow('No case "e99"');
  });

  it('produces a file the evaluation accepts once every case and the labeller are filled in', () => {
    const file = labelAll(blank());
    const signed: LabellingFile = {
      ...file,
      labels: { ...file.labels, labelledBy: 'Annotator', date: '2026-12-28' },
    };
    const dataset = parseEvalDataset(formatLabellingFile(signed));
    expect(dataset.cases).toHaveLength(file.cases.length);
    expect(dataset.labels.labelledBy).toBe('Annotator');
  });
});

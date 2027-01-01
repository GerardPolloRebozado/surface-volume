const TEXTS: [string, string][] = [
  ['bug', 'Why does the export fail with an error every time?'],
  ['bug', 'The scheduler crashes on startup.'],
  ['bug', 'Saving is broken since the update.'],
  ['bug', 'The webhook never fires anymore.'],
  ['question', 'How do I rename a workflow?'],
  ['question', 'Can I invite a teammate?'],
  ['question', 'Where is the run history kept?'],
  ['question', 'Is it possible to pause a trigger?'],
  ['praise', 'Thanks, the new canvas is great.'],
  ['praise', 'Love the dark mode.'],
  ['praise', 'Awesome support, thank you.'],
  ['praise', 'The team did a wonderful job.'],
  ['spam', 'Earn money fast with crypto, click here.'],
  ['spam', 'You are a winner, claim now.'],
  ['spam', 'Free followers for your account.'],
  ['spam', 'Cheap watches, best prices online.'],
];

export interface FixtureOptions {
  size?: number;
  labels?: Record<string, unknown> | null;
  unlabelled?: string[];
  relabel?: Record<string, string>;
}

export function labelledDataset(options: FixtureOptions = {}): string {
  const cases = TEXTS.slice(0, options.size ?? TEXTS.length).map(
    ([expected, text], index) => {
      const id = `c${String(index + 1).padStart(2, '0')}`;
      const label = options.unlabelled?.includes(id)
        ? null
        : (options.relabel?.[id] ?? expected);
      return {
        id,
        text,
        expected: label,
        ...(index === 0 ? { doubt: 'question: asks why' } : {}),
      };
    },
  );
  const labels =
    options.labels === null
      ? undefined
      : {
          labelledBy: 'Test annotator',
          date: '2026-12-23',
          method: 'single annotator',
          guideline: 'LABELLING.md',
          ...options.labels,
        };
  return JSON.stringify({
    name: 'fixture',
    task: 'classify',
    categories: ['question', 'bug', 'praise', 'spam'],
    ...(labels ? { labels } : {}),
    cases,
  });
}

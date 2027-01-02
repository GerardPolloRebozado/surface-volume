import { readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import {
  formatLabellingFile,
  readLabellingFile,
  unlabelled,
  withLabel,
  type LabellingFile,
} from '../src/apps/ai/eval/labelling';

const GUIDE = `
Where should a support team route this message?

  [q] question  wants information, an explanation or a feature; nothing reported broken
  [b] bug       reports that something does not work, in any form (question, sarcasm, complaint)
  [p] praise    satisfied, nothing to fix and nothing to answer
  [s] spam      not a user talking about the product: ads, scams, phishing, unsolicited sales

Tie-breaks: something broken wins over thanks. Form does not decide. Sarcasm counts as
what it means. Words like "bug", "free", "error", "spam" do not decide by themselves.
No category fits: pick the route a support person would pick, and add a doubt.

Keys: q b p s = label   add ? to record a doubt (e.g. b?)   u = undo last   h = help   x = save and quit
Full guide: packages/backend-nestjs/prompts/datasets/LABELLING.md
`;

const KEYS: Record<string, string> = {
  q: 'question',
  b: 'bug',
  p: 'praise',
  s: 'spam',
};

const today = () => new Date().toISOString().slice(0, 10);

type Ask = (question: string) => Promise<string>;

function prompter(): { ask: Ask; close: () => void } {
  const rl = createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  return {
    ask: async (question) => {
      process.stdout.write(question);
      const next = await lines.next();
      if (next.done) throw new EndOfInput();
      return String(next.value).trim();
    },
    close: () => rl.close(),
  };
}

class EndOfInput extends Error {}

async function sign(ask: Ask, file: LabellingFile): Promise<LabellingFile> {
  let labelledBy = file.labels.labelledBy ?? '';
  while (!labelledBy) {
    labelledBy = await ask(
      'Your name or role (recorded as labels.labelledBy): ',
    );
  }
  return {
    ...file,
    labels: {
      ...file.labels,
      labelledBy,
      date: file.labels.date ?? today(),
    },
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const packageDir = resolve(__dirname, '..');
  const path = resolve(
    packageDir,
    args[0] ?? 'prompts/datasets/classify-support-eval.json',
  );
  const save = (next: LabellingFile) =>
    writeFileSync(path, formatLabellingFile(next));
  let file = readLabellingFile(readFileSync(path, 'utf8'));
  const { ask, close } = prompter();
  const history: string[] = [];

  process.stdout.write(
    `Labelling ${relative(process.cwd(), path)}\n${GUIDE}\n`,
  );
  file = await sign(ask, file);
  save(file);

  for (;;) {
    const remaining = unlabelled(file);
    if (remaining.length === 0) break;
    const item = remaining[0];
    const done = file.cases.length - remaining.length;
    process.stdout.write(
      `\n[${done + 1}/${file.cases.length}] ${item.id}\n  “${item.text}”\n`,
    );
    const answer = (await ask('  label> ')).toLowerCase();
    if (answer === 'x') break;
    if (answer === 'h') {
      process.stdout.write(GUIDE);
      continue;
    }
    if (answer === 'u') {
      const last = history.pop();
      if (!last) {
        process.stdout.write('  nothing to undo in this session\n');
        continue;
      }
      file = withLabel(file, last, null);
      save(file);
      process.stdout.write(`  ${last} is unlabelled again\n`);
      continue;
    }
    const label = KEYS[answer.replace(/\?$/, '')];
    if (!label) {
      process.stdout.write(
        '  type q, b, p or s (add ? for a doubt), u, h or x\n',
      );
      continue;
    }
    let doubt: string | undefined;
    if (answer.endsWith('?')) {
      const other = await ask('  doubt: other category and why> ');
      doubt = other || 'unsure';
    }
    file = withLabel(file, item.id, label, doubt);
    history.push(item.id);
    save(file);
  }

  const left = unlabelled(file).length;
  if (left === 0) {
    const notes = await ask(
      '\nAll cases labelled. Notes for labels.notes (time spent, unfair cases; Enter to skip): ',
    );
    if (notes) {
      file = { ...file, labels: { ...file.labels, notes } };
      save(file);
    }
    process.stdout.write(
      `Done: ${file.cases.length} cases labelled by ${file.labels.labelledBy}.\n`,
    );
  } else {
    process.stdout.write(
      `Saved. ${left} cases left; run the command again to continue.\n`,
    );
  }
  close();
}

main().catch((error: unknown) => {
  if (error instanceof EndOfInput) {
    process.stdout.write(
      '\nInput ended. Every answer so far is saved; run again to continue.\n',
    );
    process.exit(0);
  }
  process.stderr.write(`${(error as Error).message}\n`);
  process.exit(1);
});

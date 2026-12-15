import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { readAiConfig } from '../src/apps/ai/ai.config';
import { DeterministicModel } from '../src/apps/ai/models/deterministic.model';
import {
  comparePromptVersions,
  formatComparison,
} from '../src/apps/ai/prompt-compare';
import { PromptLibrary } from '../src/apps/ai/prompt-library';

const usage =
  'usage: pnpm --filter backend-nestjs run prompts:compare -- <version-a> <version-b> [--dataset <file>] [--out <file.md>]';

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--'))
    throw new Error(`${name} needs a value`);
  args.splice(index, 2);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const packageDir = resolve(__dirname, '..');
  const repoDir = resolve(packageDir, '../..');
  const datasetPath = resolve(
    packageDir,
    option(args, '--dataset') ?? 'prompts/datasets/classify-support.json',
  );
  const out = option(args, '--out');
  if (args.length !== 2) throw new Error(usage);

  const library = new PromptLibrary(
    process.env.AI_PROMPTS_DIR?.trim() || undefined,
  );
  const config = readAiConfig({ AI_PROVIDER: 'deterministic' });
  const comparison = await comparePromptVersions(
    library,
    new DeterministicModel(),
    config,
    readFileSync(datasetPath, 'utf8'),
    args[0],
    args[1],
  );
  const report = formatComparison(comparison, {
    date: new Date().toISOString().slice(0, 10),
    datasetPath: relative(repoDir, datasetPath),
  });
  process.stdout.write(report);
  if (out) {
    const target = resolve(process.env.INIT_CWD ?? process.cwd(), out);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, report);
    process.stdout.write(`\nwritten: ${relative(repoDir, target)}\n`);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${(error as Error).message}\n`);
  process.exit(1);
});

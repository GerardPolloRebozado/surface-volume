import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { readAiConfig } from '../src/apps/ai/ai.config';
import { DeterministicModel } from '../src/apps/ai/models/deterministic.model';
import {
  comparePromptVersions,
  formatComparison,
} from '../src/apps/ai/prompt-compare';
import { PromptLibrary } from '../src/apps/ai/prompt-library';
import { AnthropicModel } from '../src/apps/ai/models/anthropic.model';

const usage =
  'usage: pnpm --filter backend-nestjs run prompts:compare -- <version-a> <version-b> [--action classify|extract] [--provider deterministic|anthropic] [--dataset <file>] [--out <file.md>]';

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
  const action = option(args, '--action') ?? 'classify';
  if (action !== 'classify' && action !== 'extract')
    throw new Error('--action must be classify or extract');
  const provider = option(args, '--provider') ?? 'deterministic';
  if (provider !== 'deterministic' && provider !== 'anthropic')
    throw new Error('--provider must be deterministic or anthropic');
  const datasetPath = resolve(
    packageDir,
    option(args, '--dataset') ??
      (action === 'extract'
        ? 'prompts/datasets/extract-support.json'
        : 'prompts/datasets/classify-support.json'),
  );
  const out = option(args, '--out');
  if (args.length !== 2) throw new Error(usage);

  const library = new PromptLibrary(
    process.env.AI_PROMPTS_DIR?.trim() || undefined,
  );
  let config = readAiConfig({ AI_PROVIDER: 'deterministic' });
  let model: DeterministicModel | AnthropicModel = new DeterministicModel();
  let apiKey: string | undefined;
  if (provider === 'anthropic') {
    apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey)
      throw new Error('ANTHROPIC_API_KEY is required for --provider anthropic');
    config = readAiConfig({
      AI_PROVIDER: 'anthropic',
      AI_MODEL: process.env.AI_MODEL,
      ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL,
    });
    model = new AnthropicModel({
      baseUrl: config.anthropicBaseUrl,
      timeoutMs: config.timeoutMs,
    });
  }
  const comparison = await comparePromptVersions(
    library,
    model,
    config,
    readFileSync(datasetPath, 'utf8'),
    args[0],
    args[1],
    { apiKey },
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

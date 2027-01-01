import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { readAiConfig } from '../src/apps/ai/ai.config';
import { readConnection } from '../src/apps/ai/ai.providers';
import { parseEvalDataset } from '../src/apps/ai/eval/dataset';
import { evaluate, type LiveTarget } from '../src/apps/ai/eval/evaluate';
import { formatReport, parseRecord } from '../src/apps/ai/eval/report';
import { languageModels } from '../src/apps/ai/models/model-factory';
import { PromptLibrary } from '../src/apps/ai/prompt-library';

const usage = [
  'usage: pnpm --filter backend-nestjs run ai:eval -- [--prompt classify@N] [--provider <id> --model <name> [--base-url <url>]]',
  '         [--repeat N] [--delay-ms N] [--dataset <file>] [--out <path-without-extension>]',
  '       pnpm --filter backend-nestjs run ai:eval -- --rescore <record.json>',
  'The live API key is read from AI_EVAL_API_KEY only.',
].join('\n');

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--'))
    throw new Error(`${name} needs a value`);
  args.splice(index, 2);
  return value;
}

function count(
  raw: string | undefined,
  name: string,
  fallback: number,
): number {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return value;
}

function write(base: string, report: string, json?: string): string[] {
  const target = resolve(
    process.env.INIT_CWD ?? process.cwd(),
    base.replace(/\.(md|json)$/, ''),
  );
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(`${target}.md`, report);
  const written = [`${target}.md`];
  if (json !== undefined) {
    writeFileSync(`${target}.json`, json);
    written.push(`${target}.json`);
  }
  return written;
}

function liveTarget(
  provider: string,
  args: string[],
  repeat: number,
): LiveTarget {
  const model = option(args, '--model');
  if (!model) throw new Error('--provider needs --model');
  const apiKey = process.env.AI_EVAL_API_KEY?.trim();
  if (!apiKey) throw new Error('Set AI_EVAL_API_KEY to evaluate a live model');
  const config = readAiConfig({ ...process.env, AI_PROVIDER: 'live' });
  const connection = readConnection(
    { provider, apiKey, model, baseUrl: option(args, '--base-url') },
    config,
  );
  return {
    model: languageModels(config)(connection),
    config,
    connection,
    repeat: Math.max(1, repeat),
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const packageDir = resolve(__dirname, '..');
  const repoDir = resolve(packageDir, '../..');
  const out = option(args, '--out');

  const rescore = option(args, '--rescore');
  if (rescore) {
    const source = readFileSync(
      resolve(process.env.INIT_CWD ?? process.cwd(), rescore),
      'utf8',
    );
    const report = formatReport(parseRecord(source));
    process.stdout.write(report);
    if (out)
      write(out, report).forEach((file) =>
        process.stdout.write(`\nwritten: ${relative(repoDir, file)}\n`),
      );
    return;
  }

  const datasetPath = resolve(
    packageDir,
    option(args, '--dataset') ?? 'prompts/datasets/classify-support-eval.json',
  );
  const library = new PromptLibrary(
    process.env.AI_PROMPTS_DIR?.trim() || undefined,
  );
  const version = library.resolve(
    'classify',
    option(args, '--prompt') ?? library.active('classify'),
  );
  const repeat = count(option(args, '--repeat'), '--repeat', 1);
  const delayMs = count(option(args, '--delay-ms'), '--delay-ms', 0);
  const provider = option(args, '--provider');
  const live = provider ? liveTarget(provider, args, repeat) : undefined;
  if (args.length > 0)
    throw new Error(`Unknown arguments: ${args.join(' ')}\n${usage}`);

  const record = await evaluate({
    dataset: parseEvalDataset(readFileSync(datasetPath, 'utf8')),
    datasetPath: relative(repoDir, datasetPath),
    version,
    date: new Date().toISOString().slice(0, 10),
    controlConfig: readAiConfig({ AI_PROVIDER: 'deterministic' }),
    live,
    pass: {
      delayMs,
      secret: live?.connection.apiKey,
      onProgress: (done, total) =>
        process.stderr.write(
          `\rlive: ${done}/${total}${done === total ? '\n' : ''}`,
        ),
    },
  });
  const report = formatReport(record);
  process.stdout.write(report);
  if (out) {
    write(out, report, `${JSON.stringify(record, null, 2)}\n`).forEach((file) =>
      process.stdout.write(`\nwritten: ${relative(repoDir, file)}\n`),
    );
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${(error as Error).message}\n`);
  process.exit(1);
});

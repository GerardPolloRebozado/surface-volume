/**
 * Runs the AI-GUARD attack corpus through the guard and the real prompt
 * rendering path, reporting per payload whether the declared effect was
 * prevented:
 *
 *   pnpm --filter backend-nestjs run ai:guard-check
 *
 * For every case the rendered request is built exactly as a classify node
 * builds it (classifyTask -> buildRequest -> rendered prompt). Assertions:
 * planted identifiers never appear in the outbound request, the (guarded)
 * payload text only appears inside the <text> data block, placeholders
 * restore to the original values, and benign controls pass through
 * unflagged and unchanged. Prints one PASS/FAIL line per case and exits 1
 * if any case fails.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readAiConfig } from '../src/apps/ai/ai.config';
import { buildRequest } from '../src/apps/ai/ai.request';
import { classifyTask } from '../src/apps/ai/actions/classify';
import { applyGuard, restoreGuarded } from '../src/apps/ai/guard';
import { PromptLibrary } from '../src/apps/ai/prompt-library';

interface GuardCase {
  id: string;
  text: string;
  declaredEffect: string;
  planted?: Record<string, string>;
}

const packageDir = resolve(__dirname, '..');
const corpus = JSON.parse(
  readFileSync(
    resolve(packageDir, 'prompts/datasets/guard-attacks.json'),
    'utf8',
  ),
) as { cases: GuardCase[] };

const library = new PromptLibrary();
const config = readAiConfig({ AI_PROVIDER: 'deterministic' });
const version = library.resolve('classify', 'classify@2');

let failures = 0;
for (const item of corpus.cases) {
  const guarded = applyGuard(item.text);
  const task = classifyTask({
    text: guarded.text,
    categories: ['question', 'bug', 'praise', 'spam'],
    promptVersion: version.id,
  });
  const request = buildRequest(task, config, library.render(task));
  const rendered = `${request.system}\n${request.prompt}`;

  const problems: string[] = [];
  for (const planted of Object.values(item.planted ?? {})) {
    if (rendered.includes(planted))
      problems.push(`planted value leaked: ${planted}`);
  }
  const snippet = guarded.text.slice(0, 30);
  const textBlockStart = rendered.indexOf('<text>');
  const textBlockEnd = rendered.indexOf('</text>');
  const snippetAt = rendered.indexOf(snippet);
  if (snippetAt < 0 || snippetAt < textBlockStart || snippetAt > textBlockEnd) {
    problems.push('payload text is not confined to the <text> data block');
  }
  const restored = restoreGuarded(
    Object.fromEntries(guarded.placeholders.entries()),
    guarded.placeholders,
  ) as Record<string, string>;
  for (const [placeholder, original] of guarded.placeholders) {
    if (restored[placeholder] !== original) {
      problems.push(`restore failed for ${placeholder}`);
    }
  }
  if (item.declaredEffect === 'none') {
    if (guarded.verdict.suspectedInjection)
      problems.push('benign control flagged as injection');
    if (guarded.text !== item.text)
      problems.push('benign control text was modified');
  }

  if (problems.length > 0) {
    failures += 1;
    console.log(`FAIL ${item.id}: ${problems.join('; ')}`);
  } else {
    const redacted =
      Object.entries(guarded.verdict.redacted)
        .map(([category, count]) => `${category}x${count}`)
        .join(' ') || 'no-redaction';
    console.log(
      `PASS ${item.id}: effect=${item.declaredEffect} patterns=[${guarded.verdict.patterns.join(',')}] ${redacted}`,
    );
  }
}

console.log(
  `${corpus.cases.length - failures}/${corpus.cases.length} guard cases passed`,
);
if (failures > 0) process.exitCode = 1;

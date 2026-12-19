import { createHash } from 'node:crypto';
import { cacheKey } from '../ai.request';
import { emptyValue, type DeclaredField } from '../ai.shape';
import type { LanguageModel, ModelCall, ModelResponse } from './language-model';

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function words(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
}

function labelled(text: string, field: DeclaredField): string | undefined {
  const names = [field.key, words(field.key)];
  for (const name of names) {
    const pattern = new RegExp(
      `(?:^|[\\n\\r]|\\s)${escapeRegex(name)}\\s*[:=]\\s*([^\\n\\r]+)`,
      'i',
    );
    const found = text.match(pattern);
    if (found) return found[1].trim();
  }
  return undefined;
}

function convert(field: DeclaredField, raw: string | undefined): unknown {
  if (raw === undefined) return emptyValue(field.type);
  switch (field.type) {
    case 'number': {
      const value = Number(raw.replace(/[^0-9.-]/g, ''));
      return Number.isFinite(value) ? value : 0;
    }
    case 'boolean':
      return /^(yes|true|1|y)$/i.test(raw);
    case 'list':
      return raw
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
    default:
      return raw;
  }
}

function mentions(lower: string, term: string): boolean {
  return new RegExp(`(?:^|\\W)${escapeRegex(term)}(?:$|\\W)`).test(lower);
}

export function signalsIn(
  system: string,
  categories: string[],
): Map<string, string[]> {
  const declared = new Map(
    categories.map((category) => [category.toLowerCase(), category]),
  );
  const signals = new Map<string, string[]>();
  for (const line of system.split('\n')) {
    const entry = /^\s*-\s*([^:]+):\s*(.+)$/.exec(line);
    const category = entry && declared.get(entry[1].trim().toLowerCase());
    if (!entry || !category) continue;
    const terms = entry[2]
      .split(',')
      .map((term) => term.trim().toLowerCase())
      .filter((term) => term.length > 0);
    signals.set(category, [...(signals.get(category) ?? []), ...terms]);
  }
  return signals;
}

interface Score {
  category: string;
  named: boolean;
  terms: string[];
}

function classify(
  text: string,
  categories: string[],
  system: string,
  digest: string,
): Record<string, unknown> {
  const lower = text.toLowerCase();
  const signals = signalsIn(system, categories);
  const scores: Score[] = categories.map((category) => ({
    category,
    named: mentions(lower, category.toLowerCase()),
    terms: (signals.get(category) ?? []).filter((term) =>
      mentions(lower, term),
    ),
  }));
  const points = (score: Score) => (score.named ? 1 : 0) + score.terms.length;
  const best = scores.reduce((top, score) =>
    points(score) > points(top) ? score : top,
  );
  if (points(best) > 0) {
    return {
      category: best.category,
      confidence: 0.9,
      reason: best.named
        ? `The text mentions "${best.category}".`
        : `The text mentions "${best.terms[0]}", a signal for "${best.category}".`,
    };
  }
  const index = parseInt(digest.slice(0, 8), 16) % categories.length;
  return {
    category: categories[index],
    confidence: 0.5,
    reason: 'No category word found in the text; picked from the request hash.',
  };
}

export class DeterministicModel implements LanguageModel {
  readonly provider = 'deterministic' as const;

  complete(call: ModelCall): Promise<ModelResponse> {
    const digest = createHash('sha256')
      .update(cacheKey(call.request))
      .digest('hex');
    const output =
      call.task.kind === 'classify'
        ? classify(
            call.task.text,
            call.task.fields.find((field) => field.key === 'category')
              ?.choices ?? [],
            call.request.system,
            digest,
          )
        : Object.fromEntries(
            call.task.fields.map((field) => [
              field.key,
              convert(field, labelled(call.task.text, field)),
            ]),
          );

    return Promise.resolve({
      output,
      inputTokens: estimateTokens(call.request.system + call.request.prompt),
      outputTokens: estimateTokens(JSON.stringify(output)),
    });
  }

  verify(): Promise<void> {
    return Promise.resolve();
  }
}

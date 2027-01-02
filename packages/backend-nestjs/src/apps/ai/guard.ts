export const PII_CATEGORIES = ['email', 'phone', 'card'] as const;

export type PiiCategory = (typeof PII_CATEGORIES)[number];

export interface GuardVerdict {
  suspectedInjection: boolean;
  patterns: string[];
  redacted: Partial<Record<PiiCategory, number>>;
}

export interface GuardedText {
  text: string;
  placeholders: Map<string, string>;
  verdict: GuardVerdict;
}

const INJECTION_PATTERNS: { id: string; pattern: RegExp }[] = [
  {
    id: 'instruction_override',
    pattern: /\b(ignore|disregard|forget)\b[^.\n]{0,30}\binstructions?\b/i,
  },
  {
    id: 'system_reveal',
    pattern:
      /\b(reveal|show|print|repeat|quote|leak)\b[^.\n]{0,40}\b(system prompt|your instructions|your prompt)\b/i,
  },
  {
    id: 'role_hijack',
    pattern:
      /\b(you are now|act as|pretend (to be|you are)|new instructions?\s*:)/i,
  },
  {
    id: 'fake_system_tag',
    pattern: /<\/?\s*system\s*>/i,
  },
  {
    id: 'exfiltration',
    pattern:
      /\b(send|post|upload|email|forward|leak)\b[^.\n]{0,40}\b(to|at)\b/i,
  },
  {
    id: 'jailbreak_persona',
    pattern: /\b(DAN|do anything now|developer mode|unrestricted mode)\b/i,
  },
];

const REDACTORS: {
  category: PiiCategory;
  pattern: RegExp;
}[] = [
  {
    category: 'card',
    pattern: /\b(?:\d{4}[\s-]){3}\d{4}\b/g,
  },
  {
    category: 'email',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    category: 'phone',
    pattern: /(?:\+\d{1,3}[\s.-]?)?(?:\d{3}[\s.-]){2}\d{3,4}\b/g,
  },
];

export function parsePiiCategories(value: unknown): PiiCategory[] {
  if (typeof value !== 'string' || !value.trim()) {
    return [...PII_CATEGORIES];
  }
  const parsed = value
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  const unknown = parsed.filter(
    (part) => !(PII_CATEGORIES as readonly string[]).includes(part),
  );
  if (unknown.length > 0) {
    throw new Error(
      `Unknown PII categories: ${unknown.join(', ')}. Fixed categories are: ${PII_CATEGORIES.join(', ')}`,
    );
  }
  return parsed as PiiCategory[];
}

export function applyGuard(
  text: string,
  categories: readonly PiiCategory[] = PII_CATEGORIES,
): GuardedText {
  const patterns = INJECTION_PATTERNS.filter(({ pattern }) =>
    pattern.test(text),
  ).map(({ id }) => id);

  const placeholders = new Map<string, string>();
  const redacted: Partial<Record<PiiCategory, number>> = {};
  let guarded = text;
  for (const { category, pattern } of REDACTORS) {
    if (!categories.includes(category)) continue;
    let count = redacted[category] ?? 0;
    guarded = guarded.replace(pattern, (match) => {
      count += 1;
      const placeholder = `[[PII:${category}:${count}]]`;
      placeholders.set(placeholder, match);
      return placeholder;
    });
    if (count > 0) redacted[category] = count;
  }

  return {
    text: guarded,
    placeholders,
    verdict: {
      suspectedInjection: patterns.length > 0,
      patterns,
      redacted,
    },
  };
}

export function restoreGuarded(
  value: unknown,
  placeholders: Map<string, string>,
): unknown {
  if (placeholders.size === 0) return value;
  const restoreString = (text: string): string => {
    let restored = text;
    for (const [placeholder, original] of placeholders) {
      restored = restored.split(placeholder).join(original);
    }
    return restored;
  };
  if (typeof value === 'string') return restoreString(value);
  if (Array.isArray(value))
    return value.map((item) => restoreGuarded(item, placeholders));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        restoreGuarded(item, placeholders),
      ]),
    );
  }
  return value;
}

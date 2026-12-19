export type AiMode = 'deterministic' | 'live';

export interface AiConfig {
  mode: AiMode;
  model: string;
  anthropicBaseUrl?: string;
  timeoutMs: number;
  maxInputChars: number;
  maxOutputTokens: number;
  dailyCallsPerUser: number;
  dailyTokensPerUser: number;
  cacheTtlSec: number;
}

const RUNNER_INTERNAL_TIMEOUT_MS = 120_000;
const DEFAULT_MODEL = 'claude-opus-5-5';

function positiveInteger(
  env: Record<string, string | undefined>,
  name: string,
  fallback: number,
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

export function readAiConfig(
  env: Record<string, string | undefined>,
): AiConfig {
  const provider = (env.AI_PROVIDER ?? 'deterministic').trim();
  if (!['deterministic', 'live', 'anthropic'].includes(provider)) {
    throw new Error(
      `AI_PROVIDER must be "deterministic" or "live", got "${provider}"`,
    );
  }
  const mode: AiMode = provider === 'deterministic' ? 'deterministic' : 'live';

  const timeoutMs = positiveInteger(env, 'AI_TIMEOUT_MS', 30_000);
  const runnerTimeoutMs = positiveInteger(
    env,
    'INTERNAL_API_TIMEOUT_MS',
    RUNNER_INTERNAL_TIMEOUT_MS,
  );
  if (timeoutMs >= runnerTimeoutMs) {
    throw new Error(
      `AI_TIMEOUT_MS (${timeoutMs}) must be lower than the runner's INTERNAL_API_TIMEOUT_MS (${runnerTimeoutMs})`,
    );
  }

  return {
    mode,
    model: env.AI_MODEL?.trim() || DEFAULT_MODEL,
    anthropicBaseUrl: env.ANTHROPIC_BASE_URL?.trim() || undefined,
    timeoutMs,
    maxInputChars: positiveInteger(env, 'AI_MAX_INPUT_CHARS', 20_000),
    maxOutputTokens: positiveInteger(env, 'AI_MAX_OUTPUT_TOKENS', 1024),
    dailyCallsPerUser: positiveInteger(env, 'AI_DAILY_CALLS_PER_USER', 100),
    dailyTokensPerUser: positiveInteger(
      env,
      'AI_DAILY_TOKENS_PER_USER',
      200_000,
    ),
    cacheTtlSec: positiveInteger(env, 'AI_CACHE_TTL_SEC', 86_400),
  };
}

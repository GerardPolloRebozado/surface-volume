import type { ActionResult } from './execution-result';
import type { NodeBase } from './workflow.types';

export interface RetryDefaults {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  multiplier: number;
}

export interface RetryPolicy extends RetryDefaults {
  strategy: 'stop' | 'continue' | 'retry';
}

export const RETRY_DEFAULTS: RetryDefaults = {
  maxRetries: 3,
  baseDelayMs: 1_000,
  maxDelayMs: 30_000,
  multiplier: 2,
};

export const RETRY_LIMITS = {
  maxRetries: { min: 1, max: 10 },
  baseDelayMs: { min: 0, max: 60_000 },
  maxDelayMs: { min: 0, max: 3_600_000 },
  multiplier: { min: 1, max: 10 },
} as const;

type LimitKey = keyof RetryDefaults;

function numberFromEnv(
  raw: string | undefined,
  key: LimitKey,
  fallback: number,
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  const { min, max } = RETRY_LIMITS[key];
  if (!Number.isFinite(value) || value < min || value > max) return fallback;
  return key === 'multiplier' ? value : Math.floor(value);
}

export function retryDefaultsFromEnv(
  env: Record<string, string | undefined>,
): RetryDefaults {
  return {
    maxRetries: numberFromEnv(
      env.RETRY_MAX_RETRIES,
      'maxRetries',
      RETRY_DEFAULTS.maxRetries,
    ),
    baseDelayMs: numberFromEnv(
      env.RETRY_BASE_DELAY_MS,
      'baseDelayMs',
      RETRY_DEFAULTS.baseDelayMs,
    ),
    maxDelayMs: numberFromEnv(
      env.RETRY_MAX_DELAY_MS,
      'maxDelayMs',
      RETRY_DEFAULTS.maxDelayMs,
    ),
    multiplier: numberFromEnv(
      env.RETRY_MULTIPLIER,
      'multiplier',
      RETRY_DEFAULTS.multiplier,
    ),
  };
}

export function resolveRetryPolicy(
  onError: NodeBase['onError'],
  defaults: RetryDefaults = RETRY_DEFAULTS,
): RetryPolicy {
  return {
    strategy: onError?.strategy ?? 'stop',
    maxRetries: onError?.maxRetries ?? defaults.maxRetries,
    baseDelayMs: onError?.baseDelayMs ?? defaults.baseDelayMs,
    maxDelayMs: onError?.maxDelayMs ?? defaults.maxDelayMs,
    multiplier: onError?.multiplier ?? defaults.multiplier,
  };
}

export function retryDelayMs(
  attempt: number,
  policy: RetryPolicy,
  retryAfterMs?: number,
): number {
  const requested =
    retryAfterMs ??
    policy.baseDelayMs * policy.multiplier ** Math.max(0, attempt - 1);
  if (!Number.isFinite(requested)) return policy.maxDelayMs;
  return Math.min(Math.max(0, Math.round(requested)), policy.maxDelayMs);
}

export function isRetryableError(errorKind?: string): boolean {
  return errorKind === 'retryable' || errorKind === 'rate_limited';
}

export function shouldRetry(
  result: Pick<ActionResult, 'status' | 'errorKind'>,
  policy: RetryPolicy,
  attempt: number,
): boolean {
  return (
    result.status === 'failed' &&
    isRetryableError(result.errorKind) &&
    policy.strategy === 'retry' &&
    attempt < policy.maxRetries
  );
}

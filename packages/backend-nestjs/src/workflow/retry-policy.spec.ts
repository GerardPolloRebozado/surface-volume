import {
  RETRY_DEFAULTS,
  isRetryableError,
  resolveRetryPolicy,
  retryDelayMs,
  retryDefaultsFromEnv,
  shouldRetry,
} from './retry-policy';

describe('retry policy', () => {
  it('uses conservative defaults when nothing is configured', () => {
    expect(resolveRetryPolicy(undefined)).toEqual({
      strategy: 'stop',
      ...RETRY_DEFAULTS,
    });
  });

  it('reads bounded attempts and delays from the environment', () => {
    expect(
      retryDefaultsFromEnv({
        RETRY_MAX_RETRIES: '5',
        RETRY_BASE_DELAY_MS: '250',
        RETRY_MAX_DELAY_MS: '9000',
        RETRY_MULTIPLIER: '3',
      }),
    ).toEqual({
      maxRetries: 5,
      baseDelayMs: 250,
      maxDelayMs: 9000,
      multiplier: 3,
    });
  });

  it('ignores invalid environment values', () => {
    expect(
      retryDefaultsFromEnv({
        RETRY_MAX_RETRIES: '99',
        RETRY_BASE_DELAY_MS: 'abc',
        RETRY_MULTIPLIER: '0',
      }),
    ).toEqual(RETRY_DEFAULTS);
  });

  it('lets a node override the server defaults', () => {
    const policy = resolveRetryPolicy(
      {
        strategy: 'retry',
        maxRetries: 4,
        baseDelayMs: 500,
        maxDelayMs: 2000,
        multiplier: 3,
      },
      RETRY_DEFAULTS,
    );
    expect(policy).toMatchObject({
      strategy: 'retry',
      maxRetries: 4,
      baseDelayMs: 500,
    });
    expect(retryDelayMs(1, policy)).toBe(500);
    expect(retryDelayMs(2, policy)).toBe(1500);
    expect(retryDelayMs(3, policy)).toBe(2000);
  });

  it('grows delays with the attempt and honours a provider retry-after', () => {
    const policy = resolveRetryPolicy({ strategy: 'retry' });
    expect(retryDelayMs(1, policy)).toBe(1000);
    expect(retryDelayMs(2, policy)).toBe(2000);
    expect(retryDelayMs(3, policy)).toBe(4000);
    expect(retryDelayMs(9, policy)).toBe(30_000);
    expect(retryDelayMs(2, policy, 12_000)).toBe(12_000);
    expect(retryDelayMs(2, policy, 90_000)).toBe(30_000);
  });

  it('only retries retryable errors inside the attempt budget', () => {
    const policy = resolveRetryPolicy({ strategy: 'retry', maxRetries: 3 });
    expect(isRetryableError('retryable')).toBe(true);
    expect(isRetryableError('rate_limited')).toBe(true);
    expect(isRetryableError('fatal')).toBe(false);
    expect(
      shouldRetry({ status: 'failed', errorKind: 'retryable' }, policy, 1),
    ).toBe(true);
    expect(
      shouldRetry({ status: 'failed', errorKind: 'retryable' }, policy, 3),
    ).toBe(false);
    expect(
      shouldRetry({ status: 'failed', errorKind: 'auth_expired' }, policy, 1),
    ).toBe(false);
    expect(
      shouldRetry({ status: 'succeeded', errorKind: 'retryable' }, policy, 1),
    ).toBe(false);
    expect(
      shouldRetry(
        { status: 'failed', errorKind: 'retryable' },
        resolveRetryPolicy({ strategy: 'stop' }),
        1,
      ),
    ).toBe(false);
  });
});

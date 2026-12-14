import { readAiConfig } from './ai.config';

describe('AI configuration', () => {
  it('defaults to the deterministic provider', () => {
    expect(readAiConfig({})).toMatchObject({
      provider: 'deterministic',
      timeoutMs: 30_000,
      maxInputChars: 20_000,
      maxOutputTokens: 1024,
      dailyCallsPerUser: 100,
      dailyTokensPerUser: 200_000,
      cacheTtlSec: 86_400,
    });
  });

  it('switches provider by configuration', () => {
    expect(readAiConfig({ AI_PROVIDER: 'anthropic' }).provider).toBe(
      'anthropic',
    );
    expect(() => readAiConfig({ AI_PROVIDER: 'other' })).toThrow(/AI_PROVIDER/);
  });

  it('refuses a timeout the runner would cut first', () => {
    expect(() => readAiConfig({ AI_TIMEOUT_MS: '120000' })).toThrow(
      /lower than the runner/,
    );
    expect(() => readAiConfig({ AI_MAX_INPUT_CHARS: '-1' })).toThrow(
      /positive integer/,
    );
  });
});

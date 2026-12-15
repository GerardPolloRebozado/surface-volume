import { readAiConfig } from './ai.config';
import { readConnection } from './ai.providers';

const config = readAiConfig({ AI_PROVIDER: 'live' });

describe('readConnection', () => {
  afterEach(() => {
    delete process.env.ALLOW_PRIVATE_EGRESS;
  });

  it('uses the preset base URL and ignores one the user typed', () => {
    expect(
      readConnection(
        {
          provider: 'gemini',
          apiKey: ' key ',
          model: ' gemini-test ',
          baseUrl: 'https://attacker.example',
        },
        config,
      ),
    ).toEqual({
      provider: 'gemini',
      apiKey: 'key',
      model: 'gemini-test',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    });
  });

  it('falls back to the server model and base URL for Anthropic', () => {
    expect(
      readConnection(
        { apiKey: 'key' },
        { ...config, anthropicBaseUrl: 'https://proxy.example' },
      ),
    ).toEqual({
      provider: 'anthropic',
      apiKey: 'key',
      model: 'claude-opus-5-5',
      baseUrl: 'https://proxy.example',
    });
  });

  it('requires a public https base URL for an OpenAI-compatible service', () => {
    const base = { provider: 'openai_compatible', apiKey: 'k', model: 'm' };
    expect(
      readConnection({ ...base, baseUrl: 'https://llm.example/v1/' }, config)
        .baseUrl,
    ).toBe('https://llm.example/v1');
    expect(() => readConnection(base, config)).toThrow(
      'Enter the base URL to use with Other (OpenAI-compatible)',
    );
    expect(() =>
      readConnection({ ...base, baseUrl: 'http://127.0.0.1:11434/v1' }, config),
    ).toThrow(/^The AI base URL is not allowed/);
    expect(() =>
      readConnection({ ...base, baseUrl: 'https://10.0.0.5/v1' }, config),
    ).toThrow(/public host/);
  });

  it('refuses an unknown provider or a missing key', () => {
    expect(() =>
      readConnection({ provider: 'skynet', apiKey: 'k' }, config),
    ).toThrow('Unknown AI provider "skynet"');
    expect(() => readConnection({ provider: 'openai' }, config)).toThrow(
      'The AI connection has no API key',
    );
  });
});

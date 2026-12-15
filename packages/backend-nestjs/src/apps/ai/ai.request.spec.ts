import { readAiConfig } from './ai.config';
import { cacheKey, type AiTask } from './ai.request';
import { requestFor as buildRequest } from './ai.testing-spec';
import { classifyTask } from './actions/classify';

const config = readAiConfig({});

const task: AiTask = classifyTask({
  text: 'The app crashes, this is a bug',
  categories: 'bug, question',
});

describe('AI requests', () => {
  it('builds the same request and cache key for the same inputs', () => {
    const first = buildRequest(task, config);
    const second = buildRequest(
      classifyTask({
        text: 'The app crashes, this is a bug',
        categories: '["bug","question"]',
      }),
      config,
    );
    expect(second).toEqual(first);
    expect(cacheKey(second)).toBe(cacheKey(first));
  });

  it('changes the cache key when the text, model or provider changes', () => {
    const base = cacheKey(buildRequest(task, config));
    expect(cacheKey(buildRequest({ ...task, text: 'other' }, config))).not.toBe(
      base,
    );
    expect(
      cacheKey(buildRequest(task, { ...config, model: 'claude-haiku-5-5' })),
    ).not.toBe(base);
    expect(cacheKey(buildRequest(task, { ...config, mode: 'live' }))).not.toBe(
      base,
    );
  });

  it('takes the provider and model from the connection when live', () => {
    const live = { ...config, mode: 'live' as const };
    const openai = buildRequest(task, live, {
      provider: 'openai',
      apiKey: 'sk-test-not-a-real-key',
      model: 'gpt-test',
      baseUrl: 'https://api.openai.com/v1',
    });
    expect(openai).toMatchObject({ provider: 'openai', model: 'gpt-test' });
    expect(JSON.stringify(openai)).not.toContain('sk-test');
    expect(cacheKey(openai)).not.toBe(cacheKey(buildRequest(task, live)));
    expect(buildRequest(task, live)).toMatchObject({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
    });
  });

  it('keeps the text inside a data block and lists the categories', () => {
    const request = buildRequest(task, config);
    expect(request.prompt).toContain('Categories: bug, question');
    expect(request.prompt).toContain(
      '<text>\nThe app crashes, this is a bug\n</text>',
    );
    expect(request.maxOutputTokens).toBe(1024);
    expect(request.model).toBe('claude-opus-5-5');
  });
});

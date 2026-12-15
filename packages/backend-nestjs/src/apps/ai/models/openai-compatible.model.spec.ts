import { readAiConfig } from '../ai.config';
import { AI_PROVIDERS, type OpenAiCompatibleProvider } from '../ai.providers';
import { requestFor as buildRequest } from '../ai.testing-spec';
import { classifyTask } from '../actions/classify';
import { ModelTimeoutError } from './language-model';
import {
  OpenAiCompatibleModel,
  type FetchLike,
} from './openai-compatible.model';

const API_KEY = 'sk-test-not-a-real-key';
const task = classifyTask({ text: 'a bug', categories: 'bug, question' });
const config = readAiConfig({ AI_PROVIDER: 'live' });

function preset(id: 'openai' | 'deepseek'): OpenAiCompatibleProvider {
  const definition = AI_PROVIDERS[id];
  if (definition.kind !== 'openai_compatible') throw new Error(id);
  return definition;
}

function call(model = 'model-test') {
  return {
    task,
    request: buildRequest(task, config, {
      provider: 'openai',
      apiKey: API_KEY,
      model,
    }),
    timeoutMs: 500,
  };
}

function json(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

function completion(overrides: Record<string, unknown> = {}) {
  return {
    choices: [
      {
        finish_reason: 'stop',
        message: {
          role: 'assistant',
          content: '{"category":"bug","confidence":0.8,"reason":"r"}',
        },
        ...overrides,
      },
    ],
    usage: { prompt_tokens: 40, completion_tokens: 12 },
  };
}

function modelWith(
  fetcher: jest.Mock<ReturnType<FetchLike>, Parameters<FetchLike>>,
  id: 'openai' | 'deepseek' = 'openai',
) {
  return new OpenAiCompatibleModel(
    {
      provider: id,
      definition: preset(id),
      baseUrl: 'https://llm.example/v1',
      timeoutMs: 500,
    },
    fetcher,
  );
}

function sentBody(fetcher: jest.Mock): Record<string, unknown> {
  const init = fetcher.mock.calls[0][1] as RequestInit;
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

describe('OpenAiCompatibleModel', () => {
  it('posts a chat completion with a strict JSON schema and reads the answer', async () => {
    const fetcher = jest.fn().mockResolvedValue(json(completion()));
    const response = await modelWith(fetcher).complete(call(), API_KEY);

    expect(response).toEqual({
      output: { category: 'bug', confidence: 0.8, reason: 'r' },
      inputTokens: 40,
      outputTokens: 12,
    });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://llm.example/v1/chat/completions');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(init.headers).toMatchObject({ authorization: `Bearer ${API_KEY}` });
    const body = sentBody(fetcher);
    expect(body).toMatchObject({
      model: 'model-test',
      max_completion_tokens: 1024,
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'output', strict: true },
      },
    });
    expect(body).not.toHaveProperty('max_tokens');
    expect(JSON.stringify(body)).not.toContain(API_KEY);
  });

  it('asks for a JSON object and describes the schema where schemas are not supported', async () => {
    const fetcher = jest.fn().mockResolvedValue(
      json(
        completion({
          message: {
            content:
              '```json\n{"category":"bug","confidence":1,"reason":"r"}\n```',
          },
        }),
      ),
    );
    const response = await modelWith(fetcher, 'deepseek').complete(
      call(),
      API_KEY,
    );

    expect(response.output).toEqual({
      category: 'bug',
      confidence: 1,
      reason: 'r',
    });
    const body = sentBody(fetcher);
    expect(body).toMatchObject({
      max_tokens: 1024,
      response_format: { type: 'json_object' },
    });
    const messages = body.messages as { content: string }[];
    expect(messages[0].content).toContain('must match this JSON schema');
  });

  it.each([
    [401, 'auth_expired'],
    [403, 'fatal'],
    [404, 'fatal'],
    [400, 'fatal'],
    [500, 'retryable'],
    [503, 'retryable'],
  ])('maps HTTP %i to %s', async (status, kind) => {
    const fetcher = jest
      .fn()
      .mockResolvedValue(
        json({ error: { message: `Incorrect API key ${API_KEY}` } }, status),
      );
    const error = await modelWith(fetcher)
      .complete(call(), API_KEY)
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind });
    expect((error as Error).message).not.toContain(API_KEY);
  });

  it('reports a rate limit with its Retry-After', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValue(json({}, 429, { 'retry-after': '7' }));
    await expect(
      modelWith(fetcher).complete(call(), API_KEY),
    ).rejects.toMatchObject({ kind: 'rate_limited', retryAfterMs: 7000 });
  });

  it('turns a timeout into a retryable timeout and a network error into retryable', async () => {
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    await expect(
      modelWith(jest.fn().mockRejectedValue(timeout)).complete(call(), API_KEY),
    ).rejects.toBeInstanceOf(ModelTimeoutError);
    await expect(
      modelWith(
        jest.fn().mockRejectedValue(new TypeError('fetch failed')),
      ).complete(call(), API_KEY),
    ).rejects.toMatchObject({
      kind: 'retryable',
      message: 'Could not reach the AI provider',
    });
  });

  it('fails on a refusal, a truncated answer or text that is not JSON', async () => {
    const run = (overrides: Record<string, unknown>) =>
      modelWith(
        jest.fn().mockResolvedValue(json(completion(overrides))),
      ).complete(call(), API_KEY);

    await expect(
      run({ message: { content: null, refusal: 'no' } }),
    ).rejects.toThrow('The model declined this request');
    await expect(run({ finish_reason: 'content_filter' })).rejects.toThrow(
      'The model declined this request',
    );
    await expect(run({ finish_reason: 'length' })).rejects.toThrow(
      'Model output exceeded the 1024-token limit',
    );
    await expect(run({ message: { content: 'sure!' } })).rejects.toThrow(
      'The model did not return JSON',
    );
  });

  it('verifies the key against the preset endpoint', async () => {
    const fetcher = jest.fn().mockResolvedValue(json({ data: [] }));
    await modelWith(fetcher).verify(API_KEY);
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://llm.example/v1/models');
    expect(init.method).toBe('GET');

    const rejected = jest.fn().mockResolvedValue(json({}, 401));
    await expect(modelWith(rejected).verify(API_KEY)).rejects.toMatchObject({
      kind: 'auth_expired',
    });
  });
});

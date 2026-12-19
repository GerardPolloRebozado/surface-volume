import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
} from '@anthropic-ai/sdk';
import { ActionError } from '../../../workflow/actions.types';
import { readAiConfig } from '../ai.config';
import { requestFor as buildRequest } from '../ai.testing-spec';
import { classifyTask } from '../actions/classify';
import {
  AnthropicModel,
  toActionError,
  type AnthropicClientFactory,
} from './anthropic.model';
import { ModelTimeoutError } from './language-model';

const API_KEY = 'sk-test-not-a-real-key';
const config = readAiConfig({ AI_PROVIDER: 'live' });
const task = classifyTask({ text: 'a bug', categories: 'bug, question' });
const call = { task, request: buildRequest(task, config), timeoutMs: 500 };

function modelReturning(create: jest.Mock) {
  const factory: AnthropicClientFactory = () =>
    ({
      beta: { messages: { create } },
      models: { list: jest.fn() },
    }) as unknown as ReturnType<AnthropicClientFactory>;
  return new AnthropicModel({ timeoutMs: 500 }, factory);
}

function message(overrides: Record<string, unknown>) {
  return {
    stop_reason: 'end_turn',
    content: [
      {
        type: 'text',
        text: '{"category":"bug","confidence":0.8,"reason":"r"}',
      },
    ],
    usage: { input_tokens: 40, output_tokens: 12 },
    ...overrides,
  };
}

describe('AnthropicModel', () => {
  it('sends the built request with a JSON schema and reads the JSON answer', async () => {
    const create = jest.fn().mockResolvedValue(message({}));
    const response = await modelReturning(create).complete(call, API_KEY);

    expect(response).toEqual({
      output: { category: 'bug', confidence: 0.8, reason: 'r' },
      inputTokens: 40,
      outputTokens: 12,
    });
    const body = create.mock.calls[0][0];
    expect(body).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 1024,
      system: call.request.system,
      messages: [{ role: 'user', content: call.request.prompt }],
      output_config: {
        format: { type: 'json_schema', schema: call.request.schema },
      },
    });
    expect(JSON.stringify(body)).not.toContain(API_KEY);
  });

  it('turns a refusal and a truncated answer into fatal errors', async () => {
    await expect(
      modelReturning(
        jest.fn().mockResolvedValue(message({ stop_reason: 'refusal' })),
      ).complete(call, API_KEY),
    ).rejects.toThrow('The model declined this request');
    await expect(
      modelReturning(
        jest.fn().mockResolvedValue(message({ stop_reason: 'max_tokens' })),
      ).complete(call, API_KEY),
    ).rejects.toThrow('Model output exceeded the 1024-token limit');
  });

  it('refuses to call without a key', async () => {
    const create = jest.fn();
    await expect(
      modelReturning(create).complete(call, undefined),
    ).rejects.toThrow('no API key');
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'auth_expired'],
    [403, 'auth_expired'],
    [429, 'rate_limited'],
    [500, 'retryable'],
    [529, 'retryable'],
    [400, 'fatal'],
    [404, 'fatal'],
  ])('maps HTTP %i to %s', (status, kind) => {
    const error = APIError.generate(
      status,
      { error: { message: `leak ${API_KEY}` } },
      undefined,
      new Headers({ 'retry-after': '7' }),
    );
    const mapped = toActionError(error, 500);
    expect(mapped).toBeInstanceOf(ActionError);
    expect(mapped.kind).toBe(kind);
    expect(mapped.message).not.toContain(API_KEY);
    if (status === 429) expect(mapped.retryAfterMs).toBe(7000);
  });

  it('maps a timeout to a retryable timeout error and a lost connection to retryable', () => {
    const timeout = toActionError(new APIConnectionTimeoutError(), 500);
    expect(timeout).toBeInstanceOf(ModelTimeoutError);
    expect(timeout.message).toBe('AI request timed out after 500 ms');
    expect(timeout.kind).toBe('retryable');
    expect(toActionError(new APIConnectionError({}), 500).kind).toBe(
      'retryable',
    );
  });
});

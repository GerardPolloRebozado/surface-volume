import { ActionError } from '../../../workflow/actions.types';
import type { AiProviderId, OpenAiCompatibleProvider } from '../ai.providers';
import type { AiRequest } from '../ai.request';
import {
  ModelTimeoutError,
  type LanguageModel,
  type ModelCall,
  type ModelResponse,
} from './language-model';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface OpenAiCompatibleOptions {
  provider: AiProviderId;
  definition: OpenAiCompatibleProvider;
  baseUrl: string;
  timeoutMs: number;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === 'TimeoutError';
}

function retryAfterMs(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

export function statusError(response: Response): ActionError {
  const status = response.status;
  if (status === 401) {
    return new ActionError(
      'The AI provider rejected the API key (401)',
      'auth_expired',
    );
  }
  if (status === 403) {
    return new ActionError(
      'The AI provider refused this request for the key (403)',
      'fatal',
    );
  }
  if (status === 404) {
    return new ActionError(
      'The AI provider returned 404; check the model name and the base URL',
      'fatal',
    );
  }
  if (status === 429) {
    return new ActionError(
      'The AI provider is rate limiting this key',
      'rate_limited',
      retryAfterMs(response),
    );
  }
  if (status === 408 || status >= 500) {
    return new ActionError(
      `The AI provider is unavailable (${status})`,
      'retryable',
    );
  }
  if (status === 400 || status === 422) {
    return new ActionError(
      `The AI provider rejected the request (${status})`,
      'fatal',
    );
  }
  return new ActionError(`The AI provider returned ${status}`, 'fatal');
}

function messageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        isObject(part) && typeof part.text === 'string' ? part.text : '',
      )
      .join('');
  }
  return '';
}

function withoutFences(value: string): string {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
}

function tokens(usage: unknown, key: string): number {
  if (!isObject(usage)) return 0;
  const value = usage[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export class OpenAiCompatibleModel implements LanguageModel {
  readonly provider: AiProviderId;

  constructor(
    private readonly options: OpenAiCompatibleOptions,
    private readonly fetcher: FetchLike = (url, init) => fetch(url, init),
  ) {
    this.provider = options.provider;
  }

  body(request: AiRequest): Json {
    const { definition } = this.options;
    const system =
      definition.structuredOutput === 'json_schema'
        ? request.system
        : `${request.system}\nThe JSON must match this JSON schema: ${JSON.stringify(request.schema)}`;
    const responseFormat =
      definition.structuredOutput === 'json_schema'
        ? {
            type: 'json_schema',
            json_schema: {
              name: 'output',
              strict: true,
              schema: request.schema,
            },
          }
        : { type: 'json_object' };
    return {
      model: request.model,
      [definition.maxTokensParam]: request.maxOutputTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: request.prompt },
      ],
      response_format: responseFormat,
      stream: false,
    };
  }

  async complete(
    call: ModelCall,
    apiKey: string | undefined,
  ): Promise<ModelResponse> {
    if (!apiKey) {
      throw new ActionError('The AI connection has no API key', 'fatal');
    }
    const { request } = call;
    const payload = await this.send(
      '/chat/completions',
      apiKey,
      call.timeoutMs,
      this.body(request),
    );

    const choices = isObject(payload) ? payload.choices : undefined;
    const choice = Array.isArray(choices) ? (choices[0] as unknown) : undefined;
    if (!isObject(choice)) {
      throw new ActionError('The AI provider returned no answer', 'fatal');
    }
    const message = isObject(choice.message) ? choice.message : {};
    if (
      (typeof message.refusal === 'string' && message.refusal !== '') ||
      choice.finish_reason === 'content_filter'
    ) {
      throw new ActionError('The model declined this request', 'fatal');
    }
    if (choice.finish_reason === 'length') {
      throw new ActionError(
        `Model output exceeded the ${request.maxOutputTokens}-token limit`,
        'fatal',
      );
    }

    let output: unknown;
    try {
      output = JSON.parse(withoutFences(messageText(message.content)));
    } catch {
      throw new ActionError('The model did not return JSON', 'fatal');
    }
    if (!isObject(output)) {
      throw new ActionError('The model did not return a JSON object', 'fatal');
    }

    const usage = isObject(payload) ? payload.usage : undefined;
    return {
      output,
      inputTokens: tokens(usage, 'prompt_tokens'),
      outputTokens: tokens(usage, 'completion_tokens'),
    };
  }

  async verify(apiKey: string): Promise<void> {
    await this.send(
      this.options.definition.verifyPath,
      apiKey,
      this.options.timeoutMs,
    );
  }

  private async send(
    path: string,
    apiKey: string,
    timeoutMs: number,
    body?: Json,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${apiKey}`,
      accept: 'application/json',
    };
    if (body) headers['content-type'] = 'application/json';

    let response: Response;
    try {
      response = await this.fetcher(`${this.options.baseUrl}${path}`, {
        method: body ? 'POST' : 'GET',
        headers,
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (isTimeout(error)) throw new ModelTimeoutError(timeoutMs);
      throw new ActionError('Could not reach the AI provider', 'retryable');
    }

    if (!response.ok) throw statusError(response);

    try {
      return (await response.json()) as unknown;
    } catch (error) {
      if (isTimeout(error)) throw new ModelTimeoutError(timeoutMs);
      throw new ActionError(
        'The AI provider returned a response that is not JSON',
        'fatal',
      );
    }
  }
}

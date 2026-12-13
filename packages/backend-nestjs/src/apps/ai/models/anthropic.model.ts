import Anthropic, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import { ActionError } from '../../../workflow/actions.types';
import {
  ModelTimeoutError,
  type LanguageModel,
  type ModelCall,
  type ModelResponse,
} from './language-model';

export interface AnthropicModelOptions {
  baseUrl?: string;
  timeoutMs: number;
}

export type AnthropicClientFactory = (
  apiKey: string,
  timeoutMs: number,
) => Pick<Anthropic, 'beta' | 'models'>;

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

function retryAfterMs(error: APIError): number | undefined {
  const header = error.headers?.get('retry-after');
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

export function toActionError(error: unknown, timeoutMs: number): ActionError {
  if (error instanceof ActionError) return error;
  if (error instanceof APIConnectionTimeoutError) {
    return new ModelTimeoutError(timeoutMs);
  }
  if (error instanceof APIConnectionError) {
    return new ActionError('Could not reach the AI provider', 'retryable');
  }
  if (
    error instanceof AuthenticationError ||
    error instanceof PermissionDeniedError
  ) {
    return new ActionError(
      `The AI provider rejected the API key (${error.status})`,
      'auth_expired',
    );
  }
  if (error instanceof RateLimitError) {
    return new ActionError(
      'The AI provider is rate limiting this key',
      'rate_limited',
      retryAfterMs(error),
    );
  }
  if (error instanceof InternalServerError) {
    return new ActionError(
      `The AI provider is unavailable (${error.status})`,
      'retryable',
    );
  }
  if (error instanceof BadRequestError) {
    return new ActionError(
      'The AI provider rejected the request (400)',
      'fatal',
    );
  }
  if (error instanceof APIError) {
    return new ActionError(
      `The AI provider returned ${String(error.status)}`,
      'fatal',
    );
  }
  return new ActionError('The AI request failed', 'fatal');
}

export class AnthropicModel implements LanguageModel {
  readonly provider = 'anthropic' as const;

  constructor(
    private readonly options: AnthropicModelOptions,
    private readonly clientFor: AnthropicClientFactory = (apiKey, timeoutMs) =>
      new Anthropic({
        apiKey,
        authToken: null,
        baseURL: options.baseUrl,
        timeout: timeoutMs,
        maxRetries: 0,
      }),
  ) {}

  async complete(
    call: ModelCall,
    apiKey: string | undefined,
  ): Promise<ModelResponse> {
    if (!apiKey) {
      throw new ActionError('The AI connection has no API key', 'fatal');
    }
    const client = this.clientFor(apiKey, call.timeoutMs);
    const { request } = call;

    let message: Awaited<ReturnType<typeof client.beta.messages.create>>;
    try {
      message = await client.beta.messages.create({
        model: request.model,
        max_tokens: request.maxOutputTokens,
        system: request.system,
        messages: [{ role: 'user', content: request.prompt }],
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: request.schema },
        },
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        stream: false,
      });
    } catch (error) {
      throw toActionError(error, call.timeoutMs);
    }

    if (message.stop_reason === 'refusal') {
      throw new ActionError('The model declined this request', 'fatal');
    }
    if (message.stop_reason === 'max_tokens') {
      throw new ActionError(
        `Model output exceeded the ${request.maxOutputTokens}-token limit`,
        'fatal',
      );
    }

    const text = message.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('');
    let output: unknown;
    try {
      output = JSON.parse(text);
    } catch {
      throw new ActionError('The model did not return JSON', 'fatal');
    }
    if (!output || typeof output !== 'object' || Array.isArray(output)) {
      throw new ActionError('The model did not return a JSON object', 'fatal');
    }

    const usage = message.usage;
    return {
      output: output as Record<string, unknown>,
      inputTokens:
        usage.input_tokens +
        (usage.cache_read_input_tokens ?? 0) +
        (usage.cache_creation_input_tokens ?? 0),
      outputTokens: usage.output_tokens,
    };
  }

  async verify(apiKey: string): Promise<void> {
    try {
      await this.clientFor(apiKey, this.options.timeoutMs).models.list({
        limit: 1,
      });
    } catch (error) {
      throw toActionError(error, this.options.timeoutMs);
    }
  }
}

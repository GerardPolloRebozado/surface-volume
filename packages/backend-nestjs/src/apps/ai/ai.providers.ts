import { assertSafeBaseUrl } from '../../connections/egress';
import { ActionError } from '../../workflow/actions.types';
import type { AiConfig } from './ai.config';

export type AiProviderId =
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'mistral'
  | 'groq'
  | 'deepseek'
  | 'openrouter'
  | 'openai_compatible';

export type AiProvider = AiProviderId | 'deterministic';

export type StructuredOutput = 'json_schema' | 'json_object';
export type MaxTokensParam = 'max_tokens' | 'max_completion_tokens';

export interface AnthropicProvider {
  kind: 'anthropic';
  label: string;
}

export interface OpenAiCompatibleProvider {
  kind: 'openai_compatible';
  label: string;
  baseUrl?: string;
  structuredOutput: StructuredOutput;
  maxTokensParam: MaxTokensParam;
  verifyPath: string;
}

export type ProviderDefinition = AnthropicProvider | OpenAiCompatibleProvider;

export const AI_PROVIDERS: Record<AiProviderId, ProviderDefinition> = {
  anthropic: { kind: 'anthropic', label: 'Anthropic' },
  openai: {
    kind: 'openai_compatible',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    structuredOutput: 'json_schema',
    maxTokensParam: 'max_completion_tokens',
    verifyPath: '/models',
  },
  gemini: {
    kind: 'openai_compatible',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    structuredOutput: 'json_schema',
    maxTokensParam: 'max_tokens',
    verifyPath: '/models',
  },
  mistral: {
    kind: 'openai_compatible',
    label: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    structuredOutput: 'json_schema',
    maxTokensParam: 'max_tokens',
    verifyPath: '/models',
  },
  groq: {
    kind: 'openai_compatible',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    structuredOutput: 'json_object',
    maxTokensParam: 'max_tokens',
    verifyPath: '/models',
  },
  deepseek: {
    kind: 'openai_compatible',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    structuredOutput: 'json_object',
    maxTokensParam: 'max_tokens',
    verifyPath: '/models',
  },
  openrouter: {
    kind: 'openai_compatible',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    structuredOutput: 'json_object',
    maxTokensParam: 'max_tokens',
    verifyPath: '/key',
  },
  openai_compatible: {
    kind: 'openai_compatible',
    label: 'Other (OpenAI-compatible)',
    structuredOutput: 'json_object',
    maxTokensParam: 'max_tokens',
    verifyPath: '/models',
  },
};

export interface AiConnection {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isProviderId(value: string): value is AiProviderId {
  return Object.prototype.hasOwnProperty.call(AI_PROVIDERS, value);
}

export function readConnection(
  credentials: Record<string, unknown>,
  config: AiConfig,
): AiConnection {
  const provider = text(credentials.provider) || 'anthropic';
  if (!isProviderId(provider)) {
    throw new ActionError(`Unknown AI provider "${provider}"`, 'fatal');
  }
  const definition = AI_PROVIDERS[provider];

  const apiKey = text(credentials.apiKey);
  if (!apiKey) {
    throw new ActionError('The AI connection has no API key', 'fatal');
  }

  const model =
    text(credentials.model) || (provider === 'anthropic' ? config.model : '');
  if (!model) {
    throw new ActionError(
      `Enter the model name to use with ${definition.label}`,
      'fatal',
    );
  }

  if (definition.kind === 'anthropic') {
    return { provider, apiKey, model, baseUrl: config.anthropicBaseUrl };
  }
  if (definition.baseUrl) {
    return { provider, apiKey, model, baseUrl: definition.baseUrl };
  }

  const baseUrl = text(credentials.baseUrl);
  if (!baseUrl) {
    throw new ActionError(
      `Enter the base URL to use with ${definition.label}`,
      'fatal',
    );
  }
  try {
    return { provider, apiKey, model, baseUrl: assertSafeBaseUrl(baseUrl) };
  } catch (error) {
    throw new ActionError(
      `The AI base URL is not allowed: ${(error as Error).message}`,
      'fatal',
    );
  }
}

export const providerChoices: { value: string; label: string }[] =
  Object.entries(AI_PROVIDERS).map(([value, definition]) => ({
    value,
    label: definition.label,
  }));

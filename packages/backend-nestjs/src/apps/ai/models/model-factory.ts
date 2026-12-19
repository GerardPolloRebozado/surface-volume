import { ActionError } from '../../../workflow/actions.types';
import type { AiConfig } from '../ai.config';
import { AI_PROVIDERS, type AiConnection } from '../ai.providers';
import { AnthropicModel } from './anthropic.model';
import { DeterministicModel } from './deterministic.model';
import type { LanguageModel } from './language-model';
import { OpenAiCompatibleModel } from './openai-compatible.model';

export type ModelFor = (connection: AiConnection | undefined) => LanguageModel;

export function languageModels(config: AiConfig): ModelFor {
  const offline = new DeterministicModel();
  return (connection) => {
    if (config.mode === 'deterministic') return offline;
    if (!connection) {
      throw new ActionError('The AI node needs a connection', 'fatal');
    }
    const definition = AI_PROVIDERS[connection.provider];
    if (definition.kind === 'anthropic') {
      return new AnthropicModel({
        baseUrl: connection.baseUrl,
        timeoutMs: config.timeoutMs,
      });
    }
    return new OpenAiCompatibleModel({
      provider: connection.provider,
      definition,
      baseUrl: connection.baseUrl ?? '',
      timeoutMs: config.timeoutMs,
    });
  };
}

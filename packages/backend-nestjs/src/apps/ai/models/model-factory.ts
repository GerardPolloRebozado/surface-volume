import type { AiConfig } from '../ai.config';
import { AnthropicModel } from './anthropic.model';
import { DeterministicModel } from './deterministic.model';
import type { LanguageModel } from './language-model';

export function createLanguageModel(config: AiConfig): LanguageModel {
  return config.provider === 'anthropic'
    ? new AnthropicModel({
        baseUrl: config.baseUrl,
        timeoutMs: config.timeoutMs,
      })
    : new DeterministicModel();
}

import { ActionError } from '../../../workflow/actions.types';
import type { AiProvider } from '../ai.providers';
import type { AiRequest, AiTask } from '../ai.request';

export interface ModelCall {
  task: AiTask;
  request: AiRequest;
  timeoutMs: number;
}

export interface ModelResponse {
  output: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
}

export interface LanguageModel {
  readonly provider: AiProvider;
  complete(call: ModelCall, apiKey: string | undefined): Promise<ModelResponse>;
  verify(apiKey: string): Promise<void>;
}

export class ModelTimeoutError extends ActionError {
  constructor(timeoutMs: number) {
    super(`AI request timed out after ${timeoutMs} ms`, 'retryable');
  }
}

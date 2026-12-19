import type { AiConfig } from './ai.config';
import type { AiConnection } from './ai.providers';
import { buildRequest, type AiRequest, type AiTask } from './ai.request';
import { PromptLibrary } from './prompt-library';

export const committedPrompts = new PromptLibrary();

export function requestFor(
  task: AiTask,
  config: AiConfig,
  connection?: AiConnection,
): AiRequest {
  return buildRequest(task, config, committedPrompts.render(task), connection);
}

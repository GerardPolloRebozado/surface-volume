import { createHash } from 'node:crypto';
import type { AiConfig } from './ai.config';
import type { AiConnection, AiProvider } from './ai.providers';
import { toJsonSchema, type DeclaredField } from './ai.shape';
import type { RenderedPrompt } from './prompt-library';
import type { PiiCategory } from './guard';

export type AiTaskKind = 'classify' | 'extract';

export interface AiTask {
  kind: AiTaskKind;
  text: string;
  instructions: string;
  fields: DeclaredField[];
  dryRun: boolean;
  useCache: boolean;
  promptVersion?: string;
  piiCategories?: PiiCategory[];
}

export interface AiRequest {
  provider: AiProvider;
  model: string;
  promptVersion: string;
  maxOutputTokens: number;
  system: string;
  prompt: string;
  schemaInstruction: string;
  schema: Record<string, unknown>;
}

function target(
  config: AiConfig,
  connection: AiConnection | undefined,
): Pick<AiRequest, 'provider' | 'model'> {
  if (config.mode === 'deterministic') {
    return { provider: 'deterministic', model: config.model };
  }
  return connection
    ? { provider: connection.provider, model: connection.model }
    : { provider: 'anthropic', model: config.model };
}

export function buildRequest(
  task: AiTask,
  config: AiConfig,
  rendered: RenderedPrompt,
  connection?: AiConnection,
): AiRequest {
  return {
    ...target(config, connection),
    promptVersion: rendered.promptVersion,
    maxOutputTokens: config.maxOutputTokens,
    system: rendered.system,
    prompt: rendered.prompt,
    schemaInstruction: rendered.schemaInstruction,
    schema: toJsonSchema(task.fields),
  };
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stable((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

export function cacheKey(request: AiRequest): string {
  return createHash('sha256')
    .update(JSON.stringify(stable(request)))
    .digest('hex');
}

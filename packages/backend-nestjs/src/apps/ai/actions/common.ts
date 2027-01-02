import { ActionError } from '../../../workflow/actions.types';
import type { InputField } from '../../../workflow/fields.types';
import type { RunContext } from '../../../workflow/context.types';
import { aiRuntime } from '../ai.runtime';
import type { AiTask } from '../ai.request';
import { ShapeError } from '../ai.shape';
import { parsePiiCategories } from '../guard';

export const textField: InputField = {
  key: 'text',
  label: 'Text',
  type: 'text',
  required: true,
  helpText:
    'The text the model reads, usually a {{ }} reference to an earlier step.',
};

export const instructionsField: InputField = {
  key: 'instructions',
  label: 'Extra instructions',
  type: 'text',
  helpText: 'Optional guidance added to the prompt.',
};

export const piiCategoriesField: InputField = {
  key: 'pii_categories',
  label: 'Redact personal data',
  type: 'string',
  default: 'email, phone, card',
  helpText:
    'Fixed categories removed from the text before it is sent to the model and restored in the answer: email, phone, card. Comma-separated; empty means all three.',
};

export const promptVersionField: InputField = {
  key: 'promptVersion',
  label: 'Prompt version',
  type: 'string',
  helpText:
    'Pin the versioned instructions this node sends, e.g. classify@1. Leave empty to use the active version.',
};

export const dryRunField: InputField = {
  key: 'dryRun',
  label: 'Dry run',
  type: 'boolean',
  default: false,
  helpText:
    'Publish the request that would be sent under meta.request, without calling the model.',
};

export const useCacheField: InputField = {
  key: 'useCache',
  label: 'Reuse identical results',
  type: 'boolean',
  default: true,
  helpText:
    'Serve an identical earlier request from the cache instead of calling the model again.',
};

export function flag(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase();
    if (text === 'true' || text === '1' || text === 'yes') return true;
    if (text === 'false' || text === '0' || text === 'no') return false;
  }
  return fallback;
}

export function commonTask(
  inputs: Record<string, unknown>,
): Pick<
  AiTask,
  | 'text'
  | 'instructions'
  | 'dryRun'
  | 'useCache'
  | 'promptVersion'
  | 'piiCategories'
> {
  const text = inputs.text;
  let piiCategories;
  try {
    piiCategories = parsePiiCategories(inputs.pii_categories);
  } catch (error) {
    throw new ShapeError((error as Error).message);
  }
  const promptVersion =
    typeof inputs.promptVersion === 'string' ? inputs.promptVersion.trim() : '';
  return {
    text: typeof text === 'string' ? text : JSON.stringify(text ?? ''),
    instructions:
      typeof inputs.instructions === 'string' ? inputs.instructions.trim() : '',
    dryRun: flag(inputs.dryRun, false),
    useCache: flag(inputs.useCache, true),
    piiCategories,
    ...(promptVersion ? { promptVersion } : {}),
  };
}

function asActionError(error: unknown): unknown {
  return error instanceof ShapeError
    ? new ActionError(error.message, 'fatal')
    : error;
}

export async function runTask(
  build: (inputs: Record<string, unknown>) => AiTask,
  ctx: RunContext,
): Promise<Record<string, unknown>> {
  let task: AiTask;
  try {
    task = build(ctx.inputs);
  } catch (error) {
    throw asActionError(error);
  }
  if (!task.dryRun && task.text.trim() === '') {
    throw new ActionError('The text for the AI node is empty', 'fatal');
  }
  return aiRuntime().execute(task, ctx);
}

export function previewTask(
  build: (inputs: Record<string, unknown>) => AiTask,
  ctx: RunContext,
): Promise<unknown> {
  return Promise.resolve(aiRuntime().preview(build(ctx.inputs)));
}

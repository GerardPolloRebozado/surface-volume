import type { ActionDefinition } from '../../../workflow/actions.types';
import type { AiTask } from '../ai.request';
import {
  META_KEY,
  parseDeclaredFields,
  ShapeError,
  toOutputFields,
} from '../ai.shape';
import {
  commonTask,
  dryRunField,
  instructionsField,
  previewTask,
  piiCategoriesField,
  promptVersionField,
  runTask,
  textField,
  useCacheField,
} from './common';

export function extractTask(inputs: Record<string, unknown>): AiTask {
  const fields = parseDeclaredFields(inputs.fields);
  if (fields.length === 0) {
    throw new ShapeError('Declare at least one field to extract');
  }
  return { kind: 'extract', fields, ...commonTask(inputs) };
}

export const extract: ActionDefinition = {
  key: 'extract',
  name: 'Extract fields',
  description:
    'Reads a text and publishes the fields you declare, each with its type.',
  inputFields: [
    textField,
    {
      key: 'fields',
      label: 'Fields to publish',
      type: 'json',
      required: true,
      helpText:
        'JSON list of {"key", "type", "description"}; type is string, number, boolean or list. Each key becomes {{ this_step.key }}.',
      default:
        '[{"key":"invoiceNumber","type":"string"},{"key":"amount","type":"number"},{"key":"dueDate","type":"string"}]',
    },
    instructionsField,
    piiCategoriesField,
    promptVersionField,
    dryRunField,
    useCacheField,
  ],
  outputFields: toOutputFields([]),
  sample: {
    invoiceNumber: 'INV-2041',
    amount: 129.5,
    dueDate: '2026-12-31',
    [META_KEY]: {
      provider: 'deterministic',
      model: 'claude-opus-5-5',
      cached: false,
      dryRun: false,
      inputTokens: 90,
      outputTokens: 24,
    },
  },
  instanceOutputsFrom: 'fields',
  instanceOutputs: (inputs) =>
    toOutputFields(parseDeclaredFields(inputs.fields)),
  preview: (ctx) => previewTask(extractTask, ctx),
  run: (ctx) => runTask(extractTask, ctx),
};

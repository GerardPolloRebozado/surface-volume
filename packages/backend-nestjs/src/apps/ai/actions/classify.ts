import type { ActionDefinition } from '../../../workflow/actions.types';
import type { AiTask } from '../ai.request';
import {
  META_KEY,
  parseCategories,
  ShapeError,
  toOutputFields,
  type DeclaredField,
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

export function classifyFields(categories: string[]): DeclaredField[] {
  return [
    {
      key: 'category',
      type: 'string',
      description: 'Chosen category',
      choices: categories,
    },
    {
      key: 'confidence',
      type: 'number',
      description: 'Confidence from 0 to 1',
    },
    { key: 'reason', type: 'string', description: 'Short justification' },
  ];
}

export function classifyTask(inputs: Record<string, unknown>): AiTask {
  const categories = parseCategories(inputs.categories);
  if (categories.length < 2) {
    throw new ShapeError('Declare at least two categories');
  }
  return {
    kind: 'classify',
    fields: classifyFields(categories),
    ...commonTask(inputs),
  };
}

export const classify: ActionDefinition = {
  key: 'classify',
  name: 'Classify text',
  description:
    'Sorts a text into one of the categories you declare, with a confidence and a reason.',
  inputFields: [
    textField,
    {
      key: 'categories',
      label: 'Categories',
      type: 'json',
      required: true,
      helpText:
        'A JSON list or a comma-separated list, e.g. question, bug, praise, spam',
    },
    instructionsField,
    piiCategoriesField,
    promptVersionField,
    dryRunField,
    useCacheField,
  ],
  outputFields: toOutputFields(classifyFields([])),
  sample: {
    category: 'bug',
    confidence: 0.9,
    reason: 'The text mentions "bug".',
    [META_KEY]: {
      provider: 'deterministic',
      model: 'claude-opus-5-5',
      cached: false,
      dryRun: false,
      inputTokens: 80,
      outputTokens: 20,
    },
  },
  instanceOutputs: () => toOutputFields(classifyFields([])),
  preview: (ctx) => previewTask(classifyTask, ctx),
  run: (ctx) => runTask(classifyTask, ctx),
};

import type { ActionDefinition } from '../../../workflow';
import { ActionError } from '../../../workflow';
import { statusOutputFields, statusSample } from '../mastodon.outputs';
import { mastodonPlan, mastodonRun, stringValue } from '../mastodon.plan';

const idField = {
  key: 'id',
  label: 'Status id',
  type: 'string' as const,
  required: true,
  helpText: 'Use a reference from an earlier step, e.g. {{ trigger.statusId }}',
};

const statusOutputs = { id: '$.id', url: '$.url', createdAt: '$.created_at' };

export function statusAction(
  key: string,
  name: string,
  description: string,
  suffix: string,
  method: 'POST' | 'DELETE' = 'POST',
): ActionDefinition {
  const pathFor = (ctx: { inputs: Record<string, unknown> }) =>
    `/api/v1/statuses/${encodeURIComponent(stringValue(ctx.inputs.id))}${suffix}`;
  return {
    key,
    name,
    description,
    inputFields: [idField],
    outputFields: statusOutputFields,
    sample: statusSample,
    plan(ctx) {
      return mastodonPlan(ctx, {
        id: key,
        method,
        path: pathFor(ctx),
        outputs: statusOutputs,
      });
    },
    run(ctx) {
      return mastodonRun(ctx, pathFor(ctx), method);
    },
  };
}

export const deleteStatus = statusAction(
  'delete_status',
  'Delete a status',
  'Permanently removes one of your statuses.',
  '',
  'DELETE',
);

export const bookmarkStatus = statusAction(
  'bookmark_status',
  'Bookmark a status',
  'Adds a status to your bookmarks.',
  '/bookmark',
);

export const unbookmarkStatus = statusAction(
  'unbookmark_status',
  'Remove bookmark',
  'Removes a status from your bookmarks.',
  '/unbookmark',
);

export const pinStatus = statusAction(
  'pin_status',
  'Pin a status',
  'Pins one of your statuses to your profile.',
  '/pin',
);

export const unpinStatus = statusAction(
  'unpin_status',
  'Unpin a status',
  'Unpins a status from your profile.',
  '/unpin',
);

export const postPoll: ActionDefinition = {
  key: 'post_poll',
  name: 'Post a poll',
  description: 'Publishes a status with a poll attached.',
  inputFields: [
    {
      key: 'status',
      label: 'Question',
      type: 'text',
      required: true,
      helpText: 'The text shown above the poll options.',
    },
    {
      key: 'options',
      label: 'Options',
      type: 'string',
      required: true,
      helpText:
        'Separate options with commas. Between 2 and 4 options are allowed.',
    },
    {
      key: 'expiresIn',
      label: 'Duration (seconds)',
      type: 'number',
      default: 86400,
      helpText: 'How long the poll stays open, in seconds.',
    },
    { key: 'multiple', label: 'Multiple choices', type: 'boolean' },
  ],
  outputFields: statusOutputFields,
  sample: statusSample,

  plan(ctx) {
    return mastodonPlan(ctx, {
      id: 'poll',
      method: 'POST',
      path: '/api/v1/statuses',
      body: pollBody(ctx.inputs),
      outputs: statusOutputs,
    });
  },

  run(ctx) {
    return mastodonRun(ctx, '/api/v1/statuses', 'POST', pollBody(ctx.inputs));
  },
};

function pollBody(inputs: Record<string, unknown>): Record<string, unknown> {
  const options = stringValue(inputs.options)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (options.length < 2) {
    throw new ActionError('A poll needs at least two options', 'fatal');
  }
  const poll: Record<string, unknown> = {
    options,
    expires_in: Number(inputs.expiresIn) || 86400,
  };
  if (inputs.multiple === true || inputs.multiple === 'true') {
    poll.multiple = true;
  }
  return { status: stringValue(inputs.status), poll };
}

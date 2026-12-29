import type { ActionDefinition } from '../../../workflow';
import { accountOutputFields, accountSample } from '../mastodon.outputs';
import { mastodonPlan, mastodonRun, stringValue } from '../mastodon.plan';

const accountIdField = {
  key: 'id',
  label: 'Account id',
  type: 'string' as const,
  required: true,
  helpText: 'Use an output reference, e.g. {{ trigger.accountId }}',
};

const accountOutputs = {
  id: '$.id',
  acct: '$.acct',
  displayName: '$.display_name',
  followers: '$.followers_count',
  statuses: '$.statuses_count',
};

function accountAction(
  key: string,
  name: string,
  description: string,
  suffix: string,
): ActionDefinition {
  const pathFor = (ctx: { inputs: Record<string, unknown> }) =>
    `/api/v1/accounts/${encodeURIComponent(stringValue(ctx.inputs.id))}/${suffix}`;
  return {
    key,
    name,
    description,
    inputFields: [accountIdField],
    outputFields: accountOutputFields,
    sample: accountSample,
    plan(ctx) {
      return mastodonPlan(ctx, {
        id: key,
        method: 'POST',
        path: pathFor(ctx),
        outputs: accountOutputs,
      });
    },
    run(ctx) {
      return mastodonRun(ctx, pathFor(ctx), 'POST');
    },
  };
}

export const muteAccount = accountAction(
  'mute_account',
  'Mute an account',
  'Hides an account from your timelines and notifications.',
  'mute',
);

export const unmuteAccount = accountAction(
  'unmute_account',
  'Unmute an account',
  'Restores an account you previously muted.',
  'unmute',
);

export const blockAccount = accountAction(
  'block_account',
  'Block an account',
  'Blocks an account from interacting with you.',
  'block',
);

export const unblockAccount = accountAction(
  'unblock_account',
  'Unblock an account',
  'Removes a block from an account.',
  'unblock',
);

export const reportAccount: ActionDefinition = {
  key: 'report_account',
  name: 'Report an account',
  description: 'Sends a report to your instance moderators.',
  inputFields: [
    accountIdField,
    {
      key: 'comment',
      label: 'Reason',
      type: 'text',
      required: true,
      helpText: 'Explain what happened to the moderators.',
    },
    {
      key: 'statusIds',
      label: 'Status ids',
      type: 'string',
      helpText: 'Optional comma-separated status ids to include in the report.',
    },
  ],
  outputFields: [
    { key: 'id', label: 'Report id', type: 'string' },
    { key: 'comment', label: 'Reason', type: 'text' },
  ],
  sample: { id: '7', comment: 'Spam' },
  plan(ctx) {
    return mastodonPlan(ctx, {
      id: 'report',
      method: 'POST',
      path: '/api/v1/reports',
      body: reportBody(ctx.inputs),
      outputs: { id: '$.id', comment: '$.comment' },
    });
  },
  run(ctx) {
    return mastodonRun(ctx, '/api/v1/reports', 'POST', reportBody(ctx.inputs));
  },
};

function reportBody(inputs: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = {
    account_id: stringValue(inputs.id),
    comment: stringValue(inputs.comment),
  };
  const ids = stringValue(inputs.statusIds)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (ids.length > 0) body.status_ids = ids;
  return body;
}

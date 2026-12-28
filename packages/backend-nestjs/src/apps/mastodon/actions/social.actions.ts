import type { ActionDefinition } from '../../../workflow';
import { ActionError } from '../../../workflow';
import { accountOutputFields, accountSample } from '../mastodon.outputs';
import { mastodonPlan, mastodonRun, stringValue } from '../mastodon.plan';
import { statusAction } from './status.actions';

const idField = {
  key: 'id',
  label: 'Status or account id',
  type: 'string' as const,
  required: true,
  helpText: 'Use a reference from an earlier step, e.g. {{ trigger.statusId }}',
};

const accountOutputs = {
  id: '$.id',
  acct: '$.acct',
  displayName: '$.display_name',
  followers: '$.followers_count',
  statuses: '$.statuses_count',
};

export const favouriteStatus = statusAction(
  'favourite_status',
  'Favourite a status',
  'Adds a heart to a status.',
  '/favourite',
);

export const reblogStatus = statusAction(
  'reblog_status',
  'Boost a status',
  'Reblogs a status to your followers.',
  '/reblog',
);

export const followAccount: ActionDefinition = {
  key: 'follow_account',
  name: 'Follow an account',
  description: 'Follows an account by its id.',
  inputFields: [{ ...idField, label: 'Account id' }],
  outputFields: accountOutputFields,
  sample: accountSample,
  plan(ctx) {
    return mastodonPlan(ctx, {
      id: 'follow',
      method: 'POST',
      path: `/api/v1/accounts/${encodeURIComponent(stringValue(ctx.inputs.id))}/follow`,
      outputs: accountOutputs,
    });
  },
  run(ctx) {
    return mastodonRun(
      ctx,
      `/api/v1/accounts/${encodeURIComponent(stringValue(ctx.inputs.id))}/follow`,
      'POST',
    );
  },
};

export const createList: ActionDefinition = {
  key: 'create_list',
  name: 'Create a list',
  description: 'Creates a new list on your account.',
  inputFields: [
    { key: 'title', label: 'List title', type: 'string', required: true },
    {
      key: 'repliesPolicy',
      label: 'Replies',
      type: 'select',
      choices: [
        { value: 'followed', label: 'People I follow' },
        { value: 'list', label: 'People in this list' },
        { value: 'none', label: 'Nobody' },
      ],
    },
  ],
  outputFields: [
    { key: 'id', label: 'List id', type: 'string' },
    { key: 'title', label: 'Title', type: 'string' },
  ],
  sample: { id: '42', title: 'Friends' },
  plan(ctx) {
    return mastodonPlan(ctx, {
      id: 'list',
      method: 'POST',
      path: '/api/v1/lists',
      body: listBody(ctx.inputs),
      outputs: { id: '$.id', title: '$.title' },
    });
  },
  run(ctx) {
    return mastodonRun(ctx, '/api/v1/lists', 'POST', listBody(ctx.inputs));
  },
};

export const addToList: ActionDefinition = {
  key: 'add_to_list',
  name: 'Add account to list',
  description: 'Adds one account to an existing list.',
  inputFields: [
    { key: 'listId', label: 'List id', type: 'string', required: true },
    { ...idField, label: 'Account id' },
  ],
  outputFields: [
    { key: 'id', label: 'List id', type: 'string' },
    { key: 'title', label: 'Title', type: 'string' },
  ],
  sample: { id: '42', title: 'Friends' },
  plan(ctx) {
    return mastodonPlan(ctx, {
      id: 'member',
      method: 'POST',
      path: `/api/v1/lists/${encodeURIComponent(stringValue(ctx.inputs.listId))}/accounts`,
      body: { account_ids: [stringValue(ctx.inputs.id)] },
      outputs: { id: '$.id', title: '$.title' },
    });
  },
  run(ctx) {
    return mastodonRun(
      ctx,
      `/api/v1/lists/${encodeURIComponent(stringValue(ctx.inputs.listId))}/accounts`,
      'POST',
      { account_ids: [stringValue(ctx.inputs.id)] },
    );
  },
};

export const updateProfile: ActionDefinition = {
  key: 'update_profile',
  name: 'Update profile',
  description: 'Changes your display name and bio.',
  inputFields: [
    { key: 'displayName', label: 'Display name', type: 'string' },
    { key: 'note', label: 'Bio', type: 'text' },
  ],
  outputFields: accountOutputFields,
  sample: accountSample,
  plan(ctx) {
    const body = profileBody(ctx.inputs);
    if (Object.keys(body).length === 0) {
      throw new ActionError('Set a display name or bio to update', 'fatal');
    }
    return mastodonPlan(ctx, {
      id: 'profile',
      method: 'PATCH',
      path: '/api/v1/accounts/update_credentials',
      body,
      outputs: accountOutputs,
    });
  },
  run(ctx) {
    return mastodonRun(
      ctx,
      '/api/v1/accounts/update_credentials',
      'PATCH',
      profileBody(ctx.inputs),
    );
  },
};

function listBody(inputs: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = { title: stringValue(inputs.title) };
  if (inputs.repliesPolicy)
    body.replies_policy = stringValue(inputs.repliesPolicy);
  return body;
}

function profileBody(inputs: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (inputs.displayName) body.display_name = stringValue(inputs.displayName);
  if (inputs.note) body.note = stringValue(inputs.note);
  return body;
}

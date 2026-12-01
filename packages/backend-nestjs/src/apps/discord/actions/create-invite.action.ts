import type { ActionDefinition, RunContext } from '../../../workflow';
import { botHeaders, DISCORD_API } from '../discord.client';
import { inviteOutputFields, inviteSample } from '../discord.outputs';

function path(ctx: RunContext): string {
  return `/channels/${encodeURIComponent(String(ctx.inputs?.channelId ?? '').trim())}/invites`;
}

export const createInviteAction: ActionDefinition = {
  key: 'create_invite',
  name: 'Create an invite',
  description: 'Creates a temporary invite to a Discord channel.',
  inputFields: [
    { key: 'channelId', label: 'Channel id', type: 'string', required: true },
    {
      key: 'maxAge',
      label: 'Expires after (seconds)',
      type: 'number',
      default: 3600,
    },
    { key: 'maxUses', label: 'Maximum uses', type: 'number', default: 1 },
  ],
  outputFields: inviteOutputFields,
  sample: inviteSample,

  async run() {
    throw new Error('The Discord action is executed by the worker');
  },

  plan(ctx) {
    const body: Record<string, number> = {
      max_age: Number(ctx.inputs?.maxAge ?? 3600),
      max_uses: Number(ctx.inputs?.maxUses ?? 1),
    };
    return {
      calls: [
        {
          id: 'invite',
          method: 'POST',
          url: `${DISCORD_API}${path(ctx)}`,
          headers: botHeaders(ctx),
          body,
          outputs: { code: '$.code', url: '$.url' },
        },
      ],
    };
  },
};

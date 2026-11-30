import type { AppDefinition } from '../../workflow';
import { createInviteAction } from './actions/create-invite.action';
import { deleteMessageAction } from './actions/delete-message.action';
import { sendEmbedAction } from './actions/send-embed.action';
import { sendMessageAction } from './actions/send-message.action';
import { testDiscord, verifyDiscord } from './discord.client';
import { newMemberTrigger } from './triggers/new-member.trigger';
import { newMessageTrigger } from './triggers/new-message.trigger';
import { newThreadTrigger } from './triggers/new-thread.trigger';

export const discordApp: AppDefinition = {
  id: 'discord',
  name: 'Discord',
  auth: {
    type: 'custom',
    fields: [
      {
        key: 'webhookUrl',
        label: 'Webhook URL',
        type: 'string',
        required: false,
        secret: true,
        helpText:
          'An incoming webhook on discord.com or discordapp.com, used by send_message. Optional if you connect a bot token.',
      },
      {
        key: 'botToken',
        label: 'Bot token',
        type: 'string',
        required: false,
        secret: true,
        helpText:
          'A bot token from the Discord Developer Portal. Needed by all triggers and by the embed, delete and invite actions.',
      },
    ],
    test: testDiscord,
  },
  verify: verifyDiscord,
  triggers: {
    [newMessageTrigger.key]: newMessageTrigger,
    [newMemberTrigger.key]: newMemberTrigger,
    [newThreadTrigger.key]: newThreadTrigger,
  },
  actions: {
    [sendMessageAction.key]: sendMessageAction,
    [sendEmbedAction.key]: sendEmbedAction,
    [deleteMessageAction.key]: deleteMessageAction,
    [createInviteAction.key]: createInviteAction,
  },
};

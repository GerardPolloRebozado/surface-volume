import type { AppDefinition } from '../../workflow';
import { sendMessageAction } from './actions/send-message.action';
import { testDiscord, verifyDiscord } from './discord.client';
import { newMessageTrigger } from './triggers/new-message.trigger';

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
          'An incoming webhook on discord.com or discordapp.com, used by send_message.',
      },
      {
        key: 'botToken',
        label: 'Bot token',
        type: 'string',
        required: false,
        secret: true,
        helpText:
          'A bot token from the Discord Developer Portal, used by the new message trigger.',
      },
    ],
    test: testDiscord,
  },
  verify: verifyDiscord,
  triggers: { [newMessageTrigger.key]: newMessageTrigger },
  actions: { [sendMessageAction.key]: sendMessageAction },
};

import type { RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { findAction } from '../../index';
import { slackApp } from '../slack.app';
import { sendMessageAction } from './send-message.action';
import { setChannelTopicAction } from './set-channel-topic.action';

const context: RunContext = {
  inputs: { channel_id: 'C123', text: 'Hello', topic: 'Live now' },
  credential: {
    id: 'conn',
    userId: 'user',
    appId: 'slack',
    displayName: 'Ada',
    status: 'active',
    credentials: { accessToken: 'secret-token' },
  },
  store: {
    get: async () => undefined,
    set: async () => undefined,
    delete: async () => undefined,
  },
};

describe('slack actions', () => {
  it('registers both actions and keeps the pasted bot token', () => {
    expect(findAction('slack', 'send_message')?.key).toBe('send_message');
    expect(findAction('slack', 'set_channel_topic')?.key).toBe(
      'set_channel_topic',
    );
    expect(slackApp.auth.type).toBe('api_key');
    const token =
      slackApp.auth.type === 'api_key' ? slackApp.auth.fields[0] : undefined;
    expect(token?.helpText).toContain('chat:write');
    expect(token?.helpText).toContain('channels:manage');
    expect(token?.helpText).toContain('channels:history');
  });

  it('plans a post and then a permalink lookup', () => {
    const plan = sendMessageAction.plan!(context) as ActionPlan;
    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].url).toBe('https://slack.com/api/chat.postMessage');
    expect(plan.calls[0].headers?.Authorization).toBe('Bearer secret-token');
    expect(plan.calls[0].body).toEqual({ channel: 'C123', text: 'Hello' });
    expect(plan.calls[0].outputs).toEqual({
      message_ts: '$.ts',
      channel_id: '$.channel',
    });
    expect(plan.calls[1].method).toBe('GET');
    expect(plan.calls[1].url).toBe(
      'https://slack.com/api/chat.getPermalink?channel={{channel_id}}&message_ts={{message_ts}}',
    );
    expect(plan.calls[1].outputs).toEqual({ permalink: '$.permalink' });
    expect(JSON.stringify(plan.calls[0].body)).not.toContain('secret-token');
  });

  it('plans a topic update within 250 characters', () => {
    const plan = setChannelTopicAction.plan!(context) as ActionPlan;
    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].url).toBe(
      'https://slack.com/api/conversations.setTopic',
    );
    expect(plan.calls[0].body).toEqual({ channel: 'C123', topic: 'Live now' });
    expect(plan.calls[0].outputs).toEqual({
      channel_id: '$.channel.id',
      topic: '$.channel.topic.value',
    });
  });

  it('refuses a topic longer than 250 characters', () => {
    expect(() =>
      setChannelTopicAction.plan!({
        ...context,
        inputs: { channel_id: 'C123', topic: 'x'.repeat(251) },
      }),
    ).toThrow(expect.objectContaining({ kind: 'fatal' }));
  });

  it('refuses to plan when the connection has no token', () => {
    expect(() =>
      sendMessageAction.plan!({ ...context, credential: undefined }),
    ).toThrow(expect.objectContaining({ kind: 'auth_expired' }));
  });
});

import { createInviteAction } from './actions/create-invite.action';
import { deleteMessageAction } from './actions/delete-message.action';
import { sendEmbedAction } from './actions/send-embed.action';
import { sendMessageAction } from './actions/send-message.action';

const BOT = 'https://discord.com/api/v10';

const WEBHOOK = 'https://discord.com/api/webhooks/123456789/abcdef';

function context(webhookUrl = WEBHOOK) {
  return {
    inputs: { content: 'Hello {{ trigger.authorName }}' },
    credential: { credentials: { webhookUrl } },
  };
}

describe('discord send_message action', () => {
  it('builds a wait-for-response webhook call', () => {
    const plan = sendMessageAction.plan!(context() as never) as {
      calls: {
        url: string;
        method: string;
        headers: Record<string, string>;
        body: unknown;
        outputs: Record<string, string>;
      }[];
    };

    expect(plan.calls).toHaveLength(1);
    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].url).toBe(`${WEBHOOK}?wait=true`);
    expect(plan.calls[0].headers.Authorization).toBeUndefined();
    expect(plan.calls[0].body).toEqual({
      content: 'Hello {{ trigger.authorName }}',
    });
    expect(plan.calls[0].outputs).toEqual({
      id: '$.id',
      channelId: '$.channel_id',
    });
  });

  it('refuses a non-Discord webhook', () => {
    expect(() =>
      sendMessageAction.plan!(
        context('https://example.com/api/webhooks/1/x') as never,
      ),
    ).toThrow();
  });

  it('requires a webhook credential', () => {
    expect(() =>
      sendMessageAction.plan!({
        inputs: {},
        credential: { credentials: { botToken: 'x' } },
      } as never),
    ).toThrow('needs a webhook URL');
  });

  it('builds an embed call with a bot token', () => {
    const plan = sendEmbedAction.plan!({
      inputs: {
        channelId: 'chan-1',
        title: 'Release',
        description: 'Shipped',
        url: 'https://example.com/1',
        color: '123',
      },
      credential: { credentials: { botToken: 'bot-token' } },
    } as never) as {
      calls: {
        url: string;
        method: string;
        headers: Record<string, string>;
        body: unknown;
      }[];
    };

    expect(plan.calls[0].url).toBe(`${BOT}/channels/chan-1/messages`);
    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].headers.Authorization).toBe('Bot bot-token');
    expect(plan.calls[0].body).toEqual({
      embeds: [
        {
          title: 'Release',
          description: 'Shipped',
          url: 'https://example.com/1',
          color: 123,
        },
      ],
    });
  });

  it('builds a delete call', () => {
    const plan = deleteMessageAction.plan!({
      inputs: { channelId: 'chan-1', messageId: 'msg-1' },
      credential: { credentials: { botToken: 'bot-token' } },
    } as never) as { calls: { url: string; method: string }[] };

    expect(plan.calls[0].method).toBe('DELETE');
    expect(plan.calls[0].url).toBe(`${BOT}/channels/chan-1/messages/msg-1`);
  });

  it('builds an invite call with bounded defaults', () => {
    const plan = createInviteAction.plan!({
      inputs: { channelId: 'chan-1' },
      credential: { credentials: { botToken: 'bot-token' } },
    } as never) as {
      calls: { url: string; body: unknown; outputs: Record<string, string> }[];
    };

    expect(plan.calls[0].url).toBe(`${BOT}/channels/chan-1/invites`);
    expect(plan.calls[0].body).toEqual({ max_age: 3600, max_uses: 1 });
    expect(plan.calls[0].outputs).toEqual({ code: '$.code', url: '$.url' });
  });
});

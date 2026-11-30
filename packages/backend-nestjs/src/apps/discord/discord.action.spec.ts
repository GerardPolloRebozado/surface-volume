import { sendMessageAction } from './actions/send-message.action';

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
});

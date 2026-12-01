import {
  assertDiscordWebhookUrl,
  readCredential,
  verifyDiscord,
} from './discord.client';

const WEBHOOK = 'https://discord.com/api/webhooks/123456789/abcdef';

describe('discord webhook validation', () => {
  it('accepts the two Discord webhook hosts', () => {
    expect(assertDiscordWebhookUrl(WEBHOOK)).toBe(WEBHOOK);
    expect(
      assertDiscordWebhookUrl(WEBHOOK.replace('discord.com', 'discordapp.com')),
    ).toBe(WEBHOOK.replace('discord.com', 'discordapp.com'));
  });

  it.each([
    'http://discord.com/api/webhooks/123/abc',
    'https://discord.com.evil.example/api/webhooks/123/abc',
    'https://127.0.0.1/api/webhooks/123/abc',
    'https://discord.com/api/channels/123/abc',
    'https://user:pass@discord.com/api/webhooks/123/abc',
  ])('rejects %s', (value) => {
    expect(() => assertDiscordWebhookUrl(value)).toThrow();
  });

  it('reads either credential', () => {
    expect(readCredential({ webhookUrl: WEBHOOK })).toEqual({
      webhookUrl: WEBHOOK,
      botToken: undefined,
    });
    expect(readCredential({ botToken: ' token ' })).toEqual({
      webhookUrl: undefined,
      botToken: 'token',
    });
    expect(() => readCredential({})).toThrow(
      'needs a webhook URL or a bot token',
    );
  });
});

describe('discord verify', () => {
  const original = global.fetch;

  afterEach(() => {
    global.fetch = original;
  });

  it('uses the bot identity when a token is present', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: '42',
        username: 'surface-bot',
        discriminator: '0',
      }),
    }) as never;

    await expect(
      verifyDiscord({ botToken: 'bot-token', webhookUrl: WEBHOOK }),
    ).resolves.toEqual({
      externalAccountId: '42',
      displayName: 'surface-bot',
      scopes: [],
    });
    expect(global.fetch).toHaveBeenCalledWith(
      'https://discord.com/api/v10/users/@me',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bot bot-token' }),
      }),
    );
  });

  it('derives a stable id from a webhook URL', async () => {
    global.fetch = jest.fn() as never;
    await expect(verifyDiscord({ webhookUrl: WEBHOOK })).resolves.toEqual({
      externalAccountId: 'webhook:123456789',
      displayName: 'Discord webhook',
      scopes: [],
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

import { sendEmailAction } from './send-email.action';
import type { ActionPlan } from '../../../workflow/action-plan';
import type { RunContext } from '../../../workflow';

const context: RunContext = {
  inputs: {
    to: 'ada@example.com',
    subject: 'New album',
    body: 'Hello',
  },
  credential: {
    id: 'conn',
    userId: 'user',
    appId: 'gmail',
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

describe('gmail send_email action', () => {
  it('plans one POST whose raw body is the RFC 2822 message', () => {
    const plan = sendEmailAction.plan!(context) as ActionPlan;
    expect(plan.calls).toHaveLength(1);
    const call = plan.calls[0];
    expect(call.method).toBe('POST');
    expect(call.url).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    );
    expect(call.headers?.Authorization).toBe('Bearer secret-token');
    expect(call.retryable).toBe(false);
    expect(call.outputs).toEqual({
      message_id: '$.id',
      thread_id: '$.threadId',
    });
    const raw = (call.body as { raw: string }).raw;
    const message = Buffer.from(raw, 'base64url').toString('utf8');
    expect(message).toContain('To: ada@example.com');
    expect(message).toContain('Subject: New album');
    expect(message).toContain('Hello');
    expect(JSON.stringify(call.body)).not.toContain('secret-token');
  });

  it('refuses to plan when the connection has no token', () => {
    expect(() =>
      sendEmailAction.plan!({ ...context, credential: undefined }),
    ).toThrow(expect.objectContaining({ kind: 'auth_expired' }));
  });

  it('keeps headers ASCII and encodes a unicode body', () => {
    const plan = sendEmailAction.plan!({
      ...context,
      inputs: {
        to: 'José <jose@example.com>',
        subject: `Nouvel album ${'é'.repeat(40)}`,
        body: 'L’album « Amélie » est sorti.\nLien: https://open.spotify.com/album/x',
      },
    }) as ActionPlan;
    const message = Buffer.from(
      (plan.calls[0].body as { raw: string }).raw,
      'base64url',
    ).toString('utf8');
    const header = message.split('\r\n\r\n')[0];
    expect([...Buffer.from(header)].some((byte) => byte > 127)).toBe(false);
    expect(header).toContain('<jose@example.com>');
    const words = message.match(/=\?UTF-8\?B\?[A-Za-z0-9+/=]*\?=/g) ?? [];
    expect(words.length).toBeGreaterThan(1);
    expect(words.every((word) => word.length <= 75)).toBe(true);
    expect(header).toContain('Content-Transfer-Encoding: base64');
    expect(/(^|[^\r])\n/.test(message)).toBe(false);
    const payload = message.split('\r\n\r\n')[1].replace(/\r\n/g, '');
    expect(Buffer.from(payload, 'base64').toString('utf8')).toBe(
      'L’album « Amélie » est sorti.\r\nLien: https://open.spotify.com/album/x',
    );
  });
});

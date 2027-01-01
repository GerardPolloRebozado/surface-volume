import { VerifyEmailMail } from './email-verification.mailer';

describe('VerifyEmailMail', () => {
  it('puts the confirmation link in the message', () => {
    const mail = new VerifyEmailMail();
    expect(
      mail.render({
        email: 'user@example.com',
        url: 'http://localhost:8080/verify-email?token=abc',
        userId: 'u1',
        expiresAt: new Date('2026-12-31T00:00:00.000Z'),
      }),
    ).toEqual({
      subject: 'Confirm your email address',
      template: 'verify-email',
      context: { url: 'http://localhost:8080/verify-email?token=abc' },
    });
  });
});

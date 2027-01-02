import {
  EmailVerificationMailer,
  VerifyEmailMail,
} from './email-verification.mailer';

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

  it('renders the English template by default', () => {
    const mail = new VerifyEmailMail().render({
      url: 'https://example.test/verify-email?token=x',
    } as never);
    expect(mail).toEqual({
      subject: 'Confirm your email address',
      template: 'verify-email',
      context: { url: 'https://example.test/verify-email?token=x' },
    });
  });

  it('selects the localized template and subject per locale', () => {
    const cases = [
      ['fr', 'verify-email.fr', 'Confirmez votre adresse e-mail'],
      ['ca', 'verify-email.ca', 'Confirmeu la vostra adreça electrònica'],
      ['es', 'verify-email.es', 'Confirma tu dirección de correo'],
      ['fr-CA', 'verify-email.fr', 'Confirmez votre adresse e-mail'],
    ] as const;
    for (const [locale, template, subject] of cases) {
      const mail = new VerifyEmailMail().render({
        url: 'https://example.test/verify-email?token=x',
        locale,
      } as never);
      expect(mail.template).toBe(template);
      expect(mail.subject).toBe(subject);
    }
  });

  it('sends with the stored user locale', async () => {
    const sent: unknown[] = [];
    const users = {
      findByEmail: jest.fn(async () => ({ locale: 'fr-CA' })),
    };
    const mailer = {
      send: jest.fn(async (mailable: unknown, args: unknown) => {
        sent.push([mailable, args]);
      }),
    };
    const registry = { registerHandler: jest.fn() };
    const handler = new EmailVerificationMailer(
      users as never,
      mailer as never,
      registry as never,
    );

    await handler.send({
      email: 'user@example.com',
      url: 'https://example.test/verify-email?token=x',
    } as never);

    expect(users.findByEmail).toHaveBeenCalledWith('user@example.com');
    expect(sent[0][1]).toMatchObject({
      to: 'user@example.com',
      data: { locale: 'fr' },
    });
  });

  it('falls back to English when the user lookup fails', async () => {
    const mailer = { send: jest.fn(async () => undefined) };
    const users = {
      findByEmail: jest.fn(async () => {
        throw new Error('db down');
      }),
    };
    const handler = new EmailVerificationMailer(
      users as never,
      mailer as never,
      { registerHandler: jest.fn() } as never,
    );

    await handler.send({
      email: 'user@example.com',
      url: 'https://example.test/verify-email?token=x',
    } as never);

    expect(mailer.send).toHaveBeenCalledWith(
      VerifyEmailMail,
      expect.objectContaining({
        data: expect.objectContaining({ locale: 'en' }),
      }),
    );
  });
});

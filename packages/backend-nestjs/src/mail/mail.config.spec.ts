import {
  DEFAULT_MAIL_FROM,
  GMAIL_SMTP_HOST,
  GMAIL_SMTP_PORT,
  gmailSmtpOptions,
  mailFrom,
} from './mail.config';

describe('mailFrom', () => {
  it('keeps the current default when MAIL_FROM and GMAIL_USER are unset', () => {
    expect(mailFrom({})).toBe(DEFAULT_MAIL_FROM);
  });

  it('uses MAIL_FROM when it is set', () => {
    expect(mailFrom({ MAIL_FROM: 'Surface <dev@localhost>' })).toBe(
      'Surface <dev@localhost>',
    );
  });

  it('uses GMAIL_USER when MAIL_FROM is unset', () => {
    expect(mailFrom({ GMAIL_USER: 'persona.epitech@gmail.com' })).toBe(
      'persona.epitech@gmail.com',
    );
  });
});

describe('gmailSmtpOptions', () => {
  it('returns nothing when Gmail credentials are unset', () => {
    expect(gmailSmtpOptions({})).toBeUndefined();
    expect(
      gmailSmtpOptions({ GMAIL_USER: '  ', GMAIL_APP_PASSWORD: '' }),
    ).toBeUndefined();
  });

  it('refuses a half-configured Gmail sender', () => {
    expect(() =>
      gmailSmtpOptions({ GMAIL_USER: 'persona.epitech@gmail.com' }),
    ).toThrow('GMAIL_USER and GMAIL_APP_PASSWORD must both be set');
    expect(() => gmailSmtpOptions({ GMAIL_APP_PASSWORD: 'abcd efgh' })).toThrow(
      'GMAIL_USER and GMAIL_APP_PASSWORD must both be set',
    );
  });

  it('sends through Gmail SMTP with the app password', () => {
    expect(
      gmailSmtpOptions({
        GMAIL_USER: ' persona.epitech@gmail.com ',
        GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
      }),
    ).toEqual({
      host: GMAIL_SMTP_HOST,
      port: GMAIL_SMTP_PORT,
      auth: {
        user: 'persona.epitech@gmail.com',
        pass: 'abcdefghijklmnop',
      },
    });
  });
});

import {
  DEFAULT_MAIL_FROM,
  mailFrom,
  smtpTransportOptions,
} from './mail.config';

describe('mailFrom', () => {
  it('keeps the current default when MAIL_FROM is unset', () => {
    expect(mailFrom({})).toBe(DEFAULT_MAIL_FROM);
  });

  it('keeps the current default when MAIL_FROM is blank', () => {
    expect(mailFrom({ MAIL_FROM: '   ' })).toBe(DEFAULT_MAIL_FROM);
  });

  it('uses MAIL_FROM when it is set', () => {
    expect(mailFrom({ MAIL_FROM: 'Surface <dev@localhost>' })).toBe(
      'Surface <dev@localhost>',
    );
  });
});

describe('smtpTransportOptions', () => {
  it('returns nothing when SMTP_URL is unset or blank', () => {
    expect(smtpTransportOptions(undefined)).toBeUndefined();
    expect(smtpTransportOptions('')).toBeUndefined();
    expect(smtpTransportOptions('   ')).toBeUndefined();
  });

  it('uses opportunistic STARTTLS for the Compose Mailpit host', () => {
    expect(smtpTransportOptions('smtp://mailpit:1025')).toEqual({
      url: 'smtp://mailpit:1025',
      startTls: 'opportunistic',
    });
  });

  it('uses opportunistic STARTTLS for a host-run Mailpit', () => {
    expect(smtpTransportOptions('smtp://localhost:1025')).toEqual({
      url: 'smtp://localhost:1025',
      startTls: 'opportunistic',
    });
  });

  it('keeps the library STARTTLS default for a remote host', () => {
    expect(smtpTransportOptions('smtps://smtp.example.com:465')).toEqual({
      url: 'smtps://smtp.example.com:465',
    });
  });
});

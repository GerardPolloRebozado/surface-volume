import type { SmtpTransportOptions } from '@nestjs/mail';

export const DEFAULT_MAIL_FROM = 'Accounts <accounts@example.com>';
export const GMAIL_SMTP_HOST = 'smtp.gmail.com';
export const GMAIL_SMTP_PORT = 587;

export function mailFrom(
  env: Record<string, string | undefined> = process.env,
): string {
  const from = env.MAIL_FROM?.trim();
  if (from) return from;
  const user = env.GMAIL_USER?.trim();
  if (user) return user;
  return DEFAULT_MAIL_FROM;
}

export function gmailSmtpOptions(
  env: Record<string, string | undefined> = process.env,
): SmtpTransportOptions | undefined {
  const user = env.GMAIL_USER?.trim();
  const pass = env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!user && !pass) return undefined;
  if (!user || !pass) {
    throw new Error('GMAIL_USER and GMAIL_APP_PASSWORD must both be set');
  }
  return {
    host: GMAIL_SMTP_HOST,
    port: GMAIL_SMTP_PORT,
    auth: { user, pass },
  };
}

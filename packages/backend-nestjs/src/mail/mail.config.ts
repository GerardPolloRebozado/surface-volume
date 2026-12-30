import type { SmtpTransportOptions } from '@nestjs/mail';

export const DEFAULT_MAIL_FROM = 'Accounts <accounts@example.com>';

const LOCAL_SMTP_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'mailpit']);

export function mailFrom(
  env: Record<string, string | undefined> = process.env,
): string {
  const value = env.MAIL_FROM?.trim();
  return value ? value : DEFAULT_MAIL_FROM;
}

export function smtpTransportOptions(
  url: string | undefined,
): SmtpTransportOptions | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  const hostname = new URL(trimmed).hostname.replace(/^\[|\]$/g, '');
  if (LOCAL_SMTP_HOSTS.has(hostname)) {
    return { url: trimmed, startTls: 'opportunistic' };
  }
  return { url: trimmed };
}

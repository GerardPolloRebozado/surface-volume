import { createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_SIGNATURE_AGE_SEC = 5 * 60;

function header(headers: Record<string, unknown>, name: string): string {
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(value)) return String(value[0] ?? '');
  return typeof value === 'string' ? value : '';
}

export function verifySlackSignature(
  rawBody: Buffer,
  headers: Record<string, unknown>,
  signingSecret: string,
  now: Date = new Date(),
): boolean {
  const timestamp = header(headers, 'x-slack-request-timestamp');
  const signature = header(headers, 'x-slack-signature');
  if (!signingSecret || !/^\d+$/.test(timestamp) || !signature) return false;

  const ageSec = Math.abs(now.getTime() / 1000 - Number(timestamp));
  if (ageSec > MAX_SIGNATURE_AGE_SEC) return false;

  const expected = `v0=${createHmac('sha256', signingSecret)
    .update(`v0:${timestamp}:`)
    .update(rawBody)
    .digest('hex')}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

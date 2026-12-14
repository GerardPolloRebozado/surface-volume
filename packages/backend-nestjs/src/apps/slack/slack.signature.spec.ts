import { createHmac } from 'node:crypto';
import { verifySlackSignature } from './slack.signature';

const secret = 'test-signing-secret';
const now = new Date('2026-12-02T10:00:00Z');
const ts = String(Math.floor(now.getTime() / 1000));
const body = Buffer.from('{"type":"event_callback"}');

function sign(raw: Buffer, timestamp = ts, key = secret): string {
  return `v0=${createHmac('sha256', key).update(`v0:${timestamp}:${raw.toString()}`).digest('hex')}`;
}

function headers(signature: string, timestamp = ts) {
  return {
    'x-slack-request-timestamp': timestamp,
    'x-slack-signature': signature,
  };
}

describe('verifySlackSignature', () => {
  it('accepts a valid signature', () => {
    expect(verifySlackSignature(body, headers(sign(body)), secret, now)).toBe(
      true,
    );
  });

  it('rejects a tampered body', () => {
    const tampered = Buffer.from('{"type":"event_callback","x":1}');
    expect(
      verifySlackSignature(tampered, headers(sign(body)), secret, now),
    ).toBe(false);
  });

  it('rejects a signature made with another secret', () => {
    expect(
      verifySlackSignature(body, headers(sign(body, ts, 'other')), secret, now),
    ).toBe(false);
  });

  it('rejects a timestamp older than five minutes', () => {
    const stale = String(Number(ts) - 301);
    expect(
      verifySlackSignature(
        body,
        headers(sign(body, stale), stale),
        secret,
        now,
      ),
    ).toBe(false);
  });

  it('rejects missing headers and an empty secret', () => {
    expect(verifySlackSignature(body, {}, secret, now)).toBe(false);
    expect(verifySlackSignature(body, headers(sign(body)), '', now)).toBe(
      false,
    );
  });
});

import { createSign, generateKeyPairSync } from 'node:crypto';
import {
  createLinkToken,
  pkceChallenge,
  verifyIdToken,
  verifyLinkToken,
  type Jwk,
} from './oidc-crypto';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = publicKey.export({ format: 'jwk' }) as Jwk;

function sign(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): string {
  const input =
    Buffer.from(JSON.stringify(header)).toString('base64url') +
    '.' +
    Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createSign('RSA-SHA256')
    .update(input)
    .sign(privateKey)
    .toString('base64url');
  return `${input}.${signature}`;
}

const now = Date.parse('2026-12-07T12:00:00.000Z');

const claims = {
  iss: 'https://idp.example.com',
  aud: 'surface-volume',
  sub: 'provider-user-1',
  exp: Math.floor(now / 1000) + 600,
  iat: Math.floor(now / 1000),
  nonce: 'single-use-state',
  email: 'user@example.com',
  email_verified: true,
};

const options = {
  jwks: [{ ...jwk, kid: 'key-1', alg: 'RS256' }],
  issuer: claims.iss,
  audience: claims.aud,
  nonce: claims.nonce,
  now,
};

function token(extra: Record<string, unknown> = {}): string {
  return sign(
    { alg: 'RS256', typ: 'JWT', kid: 'key-1' },
    { ...claims, ...extra },
  );
}

describe('oidc crypto', () => {
  it('derives the RFC 7636 PKCE challenge', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(pkceChallenge(verifier)).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('verifies a signed ID token', () => {
    expect(verifyIdToken(token(), options).sub).toBe(claims.sub);
  });

  it.each([
    ['a different issuer', { iss: 'https://evil.example.com' }],
    ['a different audience', { aud: 'other-client' }],
    ['a replayed nonce', { nonce: 'another-state' }],
    ['an expired expiry', { exp: Math.floor(now / 1000) - 120 }],
    ['a missing subject', { sub: '' }],
  ])('rejects %s', (_label, extra) => {
    expect(() => verifyIdToken(token(extra), options)).toThrow();
  });

  it('rejects an unsigned token', () => {
    const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;
    expect(() => verifyIdToken(unsigned, options)).toThrow(
      'Unsupported ID token algorithm',
    );
  });

  it('rejects a token signed by another key', () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const input =
      Buffer.from(
        JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'key-1' }),
      ).toString('base64url') +
      '.' +
      Buffer.from(JSON.stringify(claims)).toString('base64url');
    const forged = `${input}.${createSign('RSA-SHA256').update(input).sign(other.privateKey).toString('base64url')}`;
    expect(() => verifyIdToken(forged, options)).toThrow(
      'Invalid ID token signature',
    );
  });

  it('round-trips and rejects tampered or expired link tokens', () => {
    const value = createLinkToken(
      { provider: 'epitech', sub: 'sub-1', email: 'user@example.com' },
      'test-secret',
      now,
    );
    expect(verifyLinkToken(value, 'test-secret', now + 60_000)).toMatchObject({
      provider: 'epitech',
      sub: 'sub-1',
      email: 'user@example.com',
    });
    expect(() =>
      verifyLinkToken(`${value.slice(0, -2)}xx`, 'test-secret', now),
    ).toThrow('Invalid link token');
    expect(() => verifyLinkToken(value, 'test-secret', now + 601_000)).toThrow(
      'Invalid link token',
    );
  });
});

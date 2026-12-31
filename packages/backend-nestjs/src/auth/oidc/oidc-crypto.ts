import {
  constants,
  createHash,
  createHmac,
  createPublicKey,
  createVerify,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export interface Jwk {
  kty: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
}

export interface IdTokenClaims {
  iss: string;
  aud: string | string[];
  sub: string;
  exp: number;
  iat: number;
  nbf?: number;
  nonce?: string;
  azp?: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  preferredUsername?: string;
  locale?: string;
}

export interface LinkTokenClaims {
  purpose: 'oidc_link';
  provider: string;
  sub: string;
  email: string;
  jti: string;
  iat: number;
  exp: number;
}

const SIGNING_ALGORITHMS: Record<
  string,
  { hash: string; kind: 'rsa' | 'pss' | 'ec'; namedCurve?: string }
> = {
  RS256: { hash: 'sha256', kind: 'rsa' },
  RS384: { hash: 'sha384', kind: 'rsa' },
  RS512: { hash: 'sha512', kind: 'rsa' },
  PS256: { hash: 'sha256', kind: 'pss' },
  PS384: { hash: 'sha384', kind: 'pss' },
  PS512: { hash: 'sha512', kind: 'pss' },
  ES256: { hash: 'sha256', kind: 'ec', namedCurve: 'prime256v1' },
  ES384: { hash: 'sha384', kind: 'ec', namedCurve: 'secp384r1' },
  ES512: { hash: 'sha512', kind: 'ec', namedCurve: 'secp521r1' },
};

const ALLOWED_ALGORITHMS = Object.keys(SIGNING_ALGORITHMS);
const CLOCK_SKEW_SECONDS = 60;

export function randomOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

function decodePart(part: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(
    Buffer.from(part, 'base64url').toString('utf8'),
  );
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JWT part');
  }
  return parsed as Record<string, unknown>;
}

function signingInput(token: string): { input: string; signature: Buffer } {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new Error('Malformed JWT');
  }
  return {
    input: `${parts[0]}.${parts[1]}`,
    signature: Buffer.from(parts[2], 'base64url'),
  };
}

export function verifyIdToken(
  token: string,
  options: {
    jwks: Jwk[];
    issuer: string;
    audience: string;
    nonce: string;
    now: number;
    supportedAlgorithms?: string[];
  },
): IdTokenClaims {
  const { input, signature } = signingInput(token);
  const header = decodePart(token.split('.')[0]);
  const alg = header.alg;
  if (
    typeof alg !== 'string' ||
    !ALLOWED_ALGORITHMS.includes(alg) ||
    (options.supportedAlgorithms && !options.supportedAlgorithms.includes(alg))
  ) {
    throw new Error('Unsupported ID token algorithm');
  }
  if (header.typ !== undefined && header.typ !== 'JWT') {
    throw new Error('Unsupported ID token type');
  }

  const jwk = options.jwks.find(
    (key) =>
      (!header.kid || key.kid === header.kid) &&
      (!key.alg || key.alg === alg) &&
      key.use !== 'enc',
  );
  if (!jwk) throw new Error('No matching OIDC signing key');

  const spec = SIGNING_ALGORITHMS[alg];
  let key;
  try {
    key = createPublicKey({ key: jwk as JsonWebKey, format: 'jwk' });
  } catch {
    throw new Error('Invalid OIDC signing key');
  }
  if (
    spec.namedCurve &&
    jwk.kty === 'EC' &&
    key.asymmetricKeyDetails?.namedCurve !== spec.namedCurve
  ) {
    throw new Error('Unexpected OIDC signing key curve');
  }

  const verifier = createVerify(spec.hash);
  verifier.update(input);
  verifier.end();
  const verified =
    spec.kind === 'pss'
      ? verifier.verify(
          {
            key,
            padding: constants.RSA_PKCS1_PSS_PADDING,
            saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
          },
          signature,
        )
      : spec.kind === 'ec'
        ? verifier.verify({ key, dsaEncoding: 'ieee-p1363' }, signature)
        : verifier.verify(key, signature);
  if (!verified) throw new Error('Invalid ID token signature');

  const payload = decodePart(token.split('.')[1]);
  const now = options.now / 1000;
  if (payload.iss !== options.issuer)
    throw new Error('Invalid ID token issuer');
  const audience = payload.aud;
  const audienceMatches =
    audience === options.audience ||
    (Array.isArray(audience) && audience.includes(options.audience));
  if (!audienceMatches) throw new Error('Invalid ID token audience');
  if (payload.azp !== undefined && payload.azp !== options.audience) {
    throw new Error('Invalid ID token authorized party');
  }
  if (
    typeof payload.exp !== 'number' ||
    typeof payload.iat !== 'number' ||
    payload.exp <= now - CLOCK_SKEW_SECONDS ||
    payload.iat > now + CLOCK_SKEW_SECONDS ||
    (payload.nbf !== undefined &&
      typeof payload.nbf === 'number' &&
      payload.nbf > now + CLOCK_SKEW_SECONDS)
  ) {
    throw new Error('ID token is expired or not yet valid');
  }
  if (payload.nonce !== options.nonce)
    throw new Error('Invalid ID token nonce');
  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('ID token has no subject');
  }

  return {
    iss: payload.iss,
    aud: audience as string | string[],
    sub: payload.sub,
    exp: payload.exp,
    iat: payload.iat,
    ...(typeof payload.nbf === 'number' ? { nbf: payload.nbf } : {}),
    ...(typeof payload.nonce === 'string' ? { nonce: payload.nonce } : {}),
    ...(typeof payload.azp === 'string' ? { azp: payload.azp } : {}),
    ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
    ...(typeof payload.email_verified === 'boolean'
      ? { emailVerified: payload.email_verified }
      : {}),
    ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
    ...(typeof payload.preferred_username === 'string'
      ? { preferredUsername: payload.preferred_username }
      : {}),
    ...(typeof payload.locale === 'string' ? { locale: payload.locale } : {}),
  };
}

export function createLinkToken(
  claims: Omit<LinkTokenClaims, 'purpose' | 'jti' | 'iat' | 'exp'>,
  secret: string,
  now: number,
  ttlSeconds = 600,
): string {
  const payload: LinkTokenClaims = {
    ...claims,
    purpose: 'oidc_link',
    jti: randomOpaqueToken(16),
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + ttlSeconds,
  };
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const input = `${header}.${body}`;
  const signature = createHmac('sha256', secret)
    .update(input)
    .digest('base64url');
  return `${input}.${signature}`;
}

export function verifyLinkToken(
  token: string,
  secret: string,
  now: number,
): LinkTokenClaims {
  const { input, signature } = signingInput(token);
  const expected = createHmac('sha256', secret).update(input).digest();
  if (
    signature.length !== expected.length ||
    !timingSafeEqual(signature, expected)
  ) {
    throw new Error('Invalid link token');
  }
  const payload = decodePart(token.split('.')[1]) as unknown as LinkTokenClaims;
  if (
    payload.purpose !== 'oidc_link' ||
    typeof payload.exp !== 'number' ||
    payload.exp * 1000 <= now ||
    typeof payload.provider !== 'string' ||
    typeof payload.sub !== 'string' ||
    typeof payload.email !== 'string'
  ) {
    throw new Error('Invalid link token');
  }
  return payload;
}

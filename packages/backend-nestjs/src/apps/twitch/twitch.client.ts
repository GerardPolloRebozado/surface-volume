import {
  ActionError,
  type AppCredential,
  type OAuthTokens,
  type RunContext,
  type VerifiedCredential,
} from '../../workflow';

const VALIDATE_URL = 'https://id.twitch.tv/oauth2/validate';
const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const DEFAULT_TOKEN_LIFETIME_MS = 3_600_000;

export const TWITCH_ACCOUNT_SCOPES = [
  'user:write:chat',
  'channel:manage:broadcast',
  'moderator:read:followers',
] as const;

interface TwitchValidation {
  client_id?: unknown;
  login?: unknown;
  user_id?: unknown;
  scopes?: unknown;
  expires_in?: unknown;
}

interface TwitchTokenResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
}

export function twitchClientId(): string {
  const clientId = process.env.TWITCH_CLIENT_ID;
  if (!clientId) {
    throw new ActionError('Twitch OAuth client is not configured', 'fatal');
  }
  return clientId;
}

export function getAccessToken(ctx: RunContext): string {
  return readToken(ctx.credential?.credentials?.accessToken);
}

export function twitchHeaders(ctx: RunContext): Record<string, string> {
  return {
    Authorization: `Bearer ${getAccessToken(ctx)}`,
    'Client-Id': twitchClientId(),
  };
}

export async function verifyTwitch(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const token = readToken(credentials.accessToken);
  const clientId = twitchClientId();
  const response = await send('validate', VALIDATE_URL, {
    headers: { Authorization: `OAuth ${token}` },
  });
  if (response.status === 401) {
    throw new ActionError('Twitch rejected the token', 'auth_expired');
  }
  await failUnlessOk('validate', response);

  const body = (await response.json()) as TwitchValidation;
  if (body.client_id !== clientId) {
    throw new ActionError(
      'The Twitch token was issued for another application',
      'fatal',
    );
  }
  if (typeof body.user_id !== 'string' || body.user_id.length === 0) {
    throw new ActionError('Twitch validation missed the user id', 'fatal');
  }

  const granted = Array.isArray(body.scopes)
    ? body.scopes.filter((scope): scope is string => typeof scope === 'string')
    : [];
  const missing = TWITCH_ACCOUNT_SCOPES.filter(
    (scope) => !granted.includes(scope),
  );
  if (missing.length > 0) {
    throw new ActionError(
      `The Twitch token is missing scopes: ${missing.join(', ')}`,
      'fatal',
    );
  }

  const login =
    typeof body.login === 'string' && body.login.length > 0
      ? body.login
      : body.user_id;
  return {
    externalAccountId: body.user_id,
    displayName: login,
    scopes: granted,
    expiresAt: new Date(expiresAtFrom(body.expires_in)),
  };
}

export async function refreshTwitch(
  credential: AppCredential,
): Promise<OAuthTokens> {
  const refreshToken = credential.credentials.refreshToken;
  if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
    throw new ActionError('Missing Twitch refresh token', 'auth_expired');
  }
  const clientId = twitchClientId();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientSecret) {
    throw new ActionError('Twitch OAuth client is not configured', 'fatal');
  }

  const response = await send('refresh', TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  if (response.status === 400 || response.status === 401) {
    throw new ActionError('Twitch rejected the refresh token', 'auth_expired');
  }
  await failUnlessOk('refresh', response);

  const body = (await response.json()) as TwitchTokenResponse;
  if (typeof body.access_token !== 'string' || body.access_token.length === 0) {
    throw new ActionError(
      'Twitch refresh missed the access token',
      'retryable',
    );
  }
  return {
    accessToken: body.access_token,
    refreshToken:
      typeof body.refresh_token === 'string' && body.refresh_token.length > 0
        ? body.refresh_token
        : refreshToken,
    expiresAt: expiresAtFrom(body.expires_in),
  };
}

function readToken(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ActionError('Missing Twitch access token', 'auth_expired');
  }
  return value;
}

function expiresAtFrom(expiresIn: unknown): number {
  const seconds = Number(expiresIn);
  return Number.isFinite(seconds) && seconds > 0
    ? Date.now() + seconds * 1000
    : Date.now() + DEFAULT_TOKEN_LIFETIME_MS;
}

async function send(
  operation: string,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw new ActionError(
      `Twitch ${operation} failed: ${(error as Error).message}`,
      'retryable',
    );
  }
}

async function failUnlessOk(
  operation: string,
  response: Response,
): Promise<void> {
  if (response.ok) return;
  if (response.status === 429) {
    throw new ActionError(
      'Twitch rate limit',
      'rate_limited',
      retryAfterMs(response),
    );
  }
  throw new ActionError(
    `Twitch ${operation} status ${response.status}`,
    response.status >= 500 ? 'retryable' : 'fatal',
  );
}

function retryAfterMs(response: Response): number | undefined {
  const retryAfter = Number(response.headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  const reset = Number(response.headers.get('ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) {
    const wait = reset * 1000 - Date.now();
    return wait > 0 ? wait : undefined;
  }
  return undefined;
}

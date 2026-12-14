import {
  ActionError,
  type AppCredential,
  type AuthDefinition,
  type OAuthTokens,
  type VerifiedCredential,
} from '../../workflow';
import { requireAccessToken } from './google.client';

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const TOKEN_INFO_URL = 'https://oauth2.googleapis.com/tokeninfo';

export function googleOAuth(
  service: string,
  scopes: string[],
  accessTokenHelp: string,
): AuthDefinition {
  return {
    type: 'oauth2',
    provider: 'google',
    authorizeUrl: AUTHORIZE_URL,
    tokenUrl: TOKEN_URL,
    scopes,
    pkce: true,
    refresh: (credential) => refreshGoogleToken(credential, service),
    fields: [
      {
        key: 'accessToken',
        label: 'Access token',
        type: 'string',
        required: true,
        secret: true,
        helpText: `Google OAuth access token. ${accessTokenHelp} The token lasts about an hour.`,
      },
      {
        key: 'refreshToken',
        label: 'Refresh token',
        type: 'string',
        required: false,
        secret: true,
        helpText:
          'Google OAuth refresh token. Without it the connection stops working when the access token expires.',
      },
    ],
  };
}

export async function verifyGoogleAccount(
  service: string,
  credentials: Record<string, unknown>,
  readEmail: (token: string) => Promise<unknown>,
): Promise<VerifiedCredential> {
  const token = requireAccessToken(credentials, service);
  const email = await readEmail(token);
  if (typeof email !== 'string' || email.length === 0) {
    throw new ActionError(`${service} missed the account email`, 'fatal');
  }
  const info = await readTokenInfo(token);
  return {
    externalAccountId: email,
    displayName: email,
    scopes: info.scopes,
    expiresAt: info.expiresAt,
  };
}

/** Exchanges a refresh token at Google's token endpoint. */
export async function refreshGoogleToken(
  credential: AppCredential,
  service: string,
): Promise<OAuthTokens> {
  const refreshToken = credential.credentials.refreshToken;
  if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
    throw new ActionError(`Missing ${service} refresh token`, 'auth_expired');
  }
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new ActionError('Google OAuth client is not configured', 'fatal');
  }

  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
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
  } catch (error) {
    throw new ActionError(
      `${service} refresh failed: ${(error as Error).message}`,
      'retryable',
    );
  }
  if (response.status === 400 || response.status === 401) {
    throw new ActionError(
      `${service} rejected the refresh token`,
      'auth_expired',
    );
  }
  if (!response.ok) {
    throw new ActionError(
      `${service} refresh status ${response.status}`,
      response.status >= 500 ? 'retryable' : 'fatal',
    );
  }

  const body = (await response.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
  };
  if (typeof body.access_token !== 'string' || body.access_token.length === 0) {
    throw new ActionError(
      `${service} refresh missed the access token`,
      'retryable',
    );
  }
  const expiresIn = Number(body.expires_in);
  return {
    accessToken: body.access_token,
    refreshToken:
      typeof body.refresh_token === 'string'
        ? body.refresh_token
        : refreshToken,
    expiresAt:
      Number.isFinite(expiresIn) && expiresIn > 0
        ? Date.now() + expiresIn * 1000
        : Date.now() + 3_600_000,
  };
}

/** Reads granted scopes and remaining lifetime; empty on any failure. */
export async function readTokenInfo(token: string): Promise<{
  scopes: string[];
  expiresAt?: Date;
}> {
  let response: Response;
  try {
    response = await fetch(
      `${TOKEN_INFO_URL}?access_token=${encodeURIComponent(token)}`,
    );
  } catch {
    return { scopes: [] };
  }
  if (!response.ok) return { scopes: [] };
  const body = (await response.json()) as {
    scope?: unknown;
    expires_in?: unknown;
  };
  const scopes =
    typeof body.scope === 'string' ? body.scope.split(' ').filter(Boolean) : [];
  const expiresIn = Number(body.expires_in);
  const expiresAt =
    Number.isFinite(expiresIn) && expiresIn > 0
      ? new Date(Date.now() + expiresIn * 1000)
      : undefined;
  return { scopes, expiresAt };
}

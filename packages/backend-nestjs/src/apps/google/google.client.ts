import { ActionError } from '../../workflow';
import type { AppCredential, OAuthTokens, RunContext } from '../../workflow';

const TOKEN_INFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Reads the OAuth access token from the run context, or fails as auth_expired. */
export function getAccessToken(ctx: RunContext, service: string): string {
  const token = ctx.credential?.credentials?.accessToken;
  if (typeof token !== 'string' || token.length === 0) {
    throw new ActionError(`Missing ${service} access token`, 'auth_expired');
  }
  return token;
}

export class GoogleApiError extends ActionError {
  constructor(
    message: string,
    kind: ActionError['kind'],
    public status: number,
    retryAfterMs?: number,
  ) {
    super(message, kind, retryAfterMs);
  }
}

/** GETs a Google API URL and maps failures to {@link ActionError} kinds. */
export async function googleGet<T>(
  service: string,
  url: string,
  token: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
  } catch (err) {
    throw new ActionError(
      `${service} request failed: ${(err as Error).message}`,
      'retryable',
    );
  }
  if (res.ok) {
    return (await res.json()) as T;
  }
  const detail = await res.text().catch(() => '');
  const message = `${service} API ${res.status}: ${detail}`.trim();
  if (res.status === 401) {
    throw new GoogleApiError(message, 'auth_expired', res.status);
  }
  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after'));
    throw new GoogleApiError(
      message,
      'rate_limited',
      res.status,
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : undefined,
    );
  }
  if (res.status >= 500) {
    throw new GoogleApiError(message, 'retryable', res.status);
  }
  throw new GoogleApiError(message, 'fatal', res.status);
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

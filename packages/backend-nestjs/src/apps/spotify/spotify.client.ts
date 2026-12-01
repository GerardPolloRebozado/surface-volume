import {
  ActionError,
  type AppCredential,
  type OAuthTokens,
  type RunContext,
  type VerifiedCredential,
} from '../../workflow';

const API = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

export const SPOTIFY_ACCOUNT_SCOPES = [
  'user-follow-read',
  'user-library-read',
  'playlist-modify-public',
  'playlist-modify-private',
] as const;

/** Reads the OAuth access token from the run context, or fails as auth_expired. */
export function getAccessToken(ctx: RunContext): string {
  const token = ctx.credential?.credentials?.accessToken;
  if (typeof token !== 'string' || token.length === 0) {
    throw new ActionError('Missing Spotify access token', 'auth_expired');
  }
  return token;
}

interface SpotifyProfile {
  id?: string;
  display_name?: string;
}

/**
 * Confirms the access token with Spotify and returns a stable account id.
 * The profile call is what connect and Test use.
 */
export async function verifySpotify(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const token = readToken(credentials.accessToken);
  const profile = await spotifyGet<SpotifyProfile>(token, '/me');
  const id = profile.id;
  if (typeof id !== 'string' || id.length === 0) {
    throw new ActionError('Spotify profile missed the user id', 'fatal');
  }
  const displayName =
    typeof profile.display_name === 'string' && profile.display_name.length > 0
      ? profile.display_name
      : id;
  return {
    externalAccountId: id,
    displayName,
    scopes: [...SPOTIFY_ACCOUNT_SCOPES],
  };
}

/** Exchanges a refresh token at Spotify's token endpoint. */
export async function refreshSpotify(
  credential: AppCredential,
): Promise<OAuthTokens> {
  const refreshToken = credential.credentials.refreshToken;
  if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
    throw new ActionError('Missing Spotify refresh token', 'auth_expired');
  }
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new ActionError('Spotify OAuth client is not configured', 'fatal');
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
      `Spotify refresh failed: ${(error as Error).message}`,
      'retryable',
    );
  }
  if (response.status === 400 || response.status === 401) {
    throw new ActionError('Spotify rejected the refresh token', 'auth_expired');
  }
  if (!response.ok) {
    throw new ActionError(
      `Spotify refresh status ${response.status}`,
      response.status >= 500 ? 'retryable' : 'fatal',
    );
  }

  const body = (await response.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
    scope?: unknown;
  };
  if (typeof body.access_token !== 'string' || body.access_token.length === 0) {
    throw new ActionError(
      'Spotify refresh missed the access token',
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

function readToken(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ActionError('Missing Spotify access token', 'auth_expired');
  }
  return value;
}

async function spotifyGet<T>(token: string, path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
  } catch (error) {
    throw new ActionError(
      `Spotify request failed: ${(error as Error).message}`,
      'retryable',
    );
  }
  if (response.status === 401 || response.status === 403) {
    throw new ActionError('Spotify rejected the token', 'auth_expired');
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'));
    throw new ActionError(
      'Spotify rate limit',
      'rate_limited',
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : undefined,
    );
  }
  if (!response.ok) {
    throw new ActionError(
      `Spotify API ${response.status}`,
      response.status >= 500 ? 'retryable' : 'fatal',
    );
  }
  return (await response.json()) as T;
}

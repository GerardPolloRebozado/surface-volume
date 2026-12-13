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
  'user-library-modify',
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

export async function spotifyGet<T>(token: string, path: string): Promise<T> {
  const url = path.startsWith(`${API}/`) ? path : `${API}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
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
  if (response.status === 401) {
    throw new ActionError('Spotify rejected the token', 'auth_expired');
  }
  if (response.status === 403) {
    throw await forbiddenError(response);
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

const DEAD_GRANT_MESSAGES = [/scope/i, /not be registered/i];

async function forbiddenError(response: Response): Promise<ActionError> {
  const message = await errorMessage(response);
  if (DEAD_GRANT_MESSAGES.some((pattern) => pattern.test(message))) {
    return new ActionError(
      'Spotify denied access to this account',
      'auth_expired',
    );
  }
  return new ActionError('Spotify refused the request (403)', 'fatal');
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = JSON.parse(await response.text()) as {
      error?: { message?: unknown };
    };
    return typeof body.error?.message === 'string' ? body.error.message : '';
  } catch {
    return '';
  }
}

export interface SpotifyPage<T> {
  items?: T[];
  next?: string | null;
}

export interface CollectedItems<T> {
  items: T[];
  complete: boolean;
}

export async function collectPages<T>(
  token: string,
  firstPath: string,
  maxPages: number,
  pageOf: (body: unknown) => SpotifyPage<T> | undefined = (body) =>
    body as SpotifyPage<T>,
): Promise<CollectedItems<T>> {
  const items: T[] = [];
  let path: string | null | undefined = firstPath;
  for (let page = 0; page < maxPages && path; page++) {
    const body: SpotifyPage<T> | undefined = pageOf(
      await spotifyGet<unknown>(token, path),
    );
    items.push(...(body?.items ?? []));
    path = nextPath(body?.next);
  }
  return { items, complete: !path };
}

function nextPath(next: string | null | undefined): string | null {
  if (typeof next !== 'string' || next.length === 0) return null;
  if (!next.startsWith(`${API}/`)) {
    throw new ActionError('Spotify returned an unexpected next page', 'fatal');
  }
  return next;
}

export interface SpotifyArtist {
  id: string;
  name?: string;
}

export interface SpotifyShow {
  id: string;
  name?: string;
}

export const MAX_LIBRARY_PAGES = 10;

export async function listFollowedArtists(
  token: string,
): Promise<CollectedItems<SpotifyArtist>> {
  return collectPages<SpotifyArtist>(
    token,
    '/me/following?type=artist&limit=50',
    MAX_LIBRARY_PAGES,
    (body) => (body as { artists?: SpotifyPage<SpotifyArtist> }).artists,
  );
}

export async function listSavedShows(
  token: string,
): Promise<CollectedItems<SpotifyShow>> {
  const { items, complete } = await collectPages<{ show?: SpotifyShow }>(
    token,
    '/me/shows?limit=50',
    MAX_LIBRARY_PAGES,
  );
  return {
    items: items
      .map((saved) => saved.show)
      .filter((show): show is SpotifyShow => typeof show?.id === 'string'),
    complete,
  };
}

export type ReleaseGroup = 'album' | 'single';

export interface SpotifyAlbum {
  id: string;
  name?: string;
  album_type?: string;
  release_date?: string;
  release_date_precision?: string;
  images?: { url?: string }[];
  external_urls?: { spotify?: string };
  artists?: SpotifyArtist[];
}

export const ARTIST_ALBUMS_PAGE_SIZE = 10;
export const MAX_ALBUM_TRACK_PAGES = 4;

export async function listLatestReleases(
  token: string,
  artistId: string,
  group: ReleaseGroup,
): Promise<SpotifyAlbum[]> {
  const params = new URLSearchParams({
    include_groups: group,
    limit: String(ARTIST_ALBUMS_PAGE_SIZE),
  });
  const page = await spotifyGet<SpotifyPage<SpotifyAlbum>>(
    token,
    `/artists/${encodeURIComponent(artistId)}/albums?${params}`,
  );
  return (page.items ?? []).filter(
    (album): album is SpotifyAlbum => typeof album?.id === 'string',
  );
}

export async function listAlbumTrackUris(
  token: string,
  albumId: string,
): Promise<string[]> {
  const { items } = await collectPages<{ uri?: string }>(
    token,
    `/albums/${encodeURIComponent(albumId)}/tracks?limit=50`,
    MAX_ALBUM_TRACK_PAGES,
  );
  return items
    .map((track) => track.uri)
    .filter((uri): uri is string => typeof uri === 'string');
}

export interface SpotifyEpisode {
  id: string;
  name?: string;
  description?: string;
  release_date?: string;
  release_date_precision?: string;
  duration_ms?: number;
  external_urls?: { spotify?: string };
}

export const SHOW_EPISODES_PAGE_SIZE = 20;

export async function listLatestEpisodes(
  token: string,
  showId: string,
): Promise<SpotifyEpisode[]> {
  const page = await spotifyGet<SpotifyPage<SpotifyEpisode | null>>(
    token,
    `/shows/${encodeURIComponent(showId)}/episodes?limit=${SHOW_EPISODES_PAGE_SIZE}`,
  );
  return (page.items ?? []).filter(
    (episode): episode is SpotifyEpisode => typeof episode?.id === 'string',
  );
}

export async function getShowName(
  token: string,
  showId: string,
): Promise<string> {
  const show = await spotifyGet<{ name?: unknown }>(
    token,
    `/shows/${encodeURIComponent(showId)}`,
  );
  return typeof show.name === 'string' ? show.name : '';
}

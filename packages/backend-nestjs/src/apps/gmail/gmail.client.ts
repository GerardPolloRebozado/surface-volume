import type { RunContext } from '../../workflow';
import {
  getAccessToken as getGoogleAccessToken,
  googleGet,
} from '../google/google.client';
import {
  ActionError,
  type AppCredential,
  type OAuthTokens,
  type RunContext,
  type VerifiedCredential,
} from '../../workflow';

const BASE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const PAGE_SIZE = 100;

export interface GmailMessagePartBody {
  size?: number;
  data?: string;
  attachmentId?: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: GmailMessagePartBody;
  parts?: GmailMessagePart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart;
}

interface ListResponse {
  messages?: { id: string; threadId: string }[];
  nextPageToken?: string;
}

/** Reads the OAuth access token from the run context, or fails as auth_expired. */
export function getAccessToken(ctx: RunContext): string {
  return getGoogleAccessToken(ctx, 'Gmail');
}

function gmailGet<T>(token: string, path: string): Promise<T> {
  return googleGet<T>('Gmail', `${BASE_URL}${path}`, token);
}

export interface MessageIdPage {
  ids: string[];
  /** false when `maxPages` was reached and more results exist. */
  complete: boolean;
}

/** Lists message IDs matching `q`, newest first, following at most `maxPages` pages. */
export async function listAllMessageIds(
  token: string,
  q: string,
  maxPages = 5,
  pageSize = PAGE_SIZE,
): Promise<MessageIdPage> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({ q, maxResults: String(pageSize) });
    if (pageToken) params.set('pageToken', pageToken);
    const body = await gmailGet<ListResponse>(token, `/messages?${params}`);
    for (const m of body.messages ?? []) ids.push(m.id);
    pageToken = body.nextPageToken;
    if (!pageToken) return { ids, complete: true };
  }
  return { ids, complete: false };
}

/** Like {@link listAllMessageIds} but returns only the IDs. */
export async function listMessageIds(
  token: string,
  q: string,
  maxPages = 5,
  pageSize = PAGE_SIZE,
): Promise<string[]> {
  return (await listAllMessageIds(token, q, maxPages, pageSize)).ids;
}

export function getMessage(token: string, id: string): Promise<GmailMessage> {
  return gmailGet<GmailMessage>(
    token,
    `/messages/${encodeURIComponent(id)}?format=full`,
  );
}

const TOKEN_INFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

interface GmailProfile {
  emailAddress?: string;
}

/**
 * Confirms the access token with Gmail and returns a stable account id.
 * The profile call is what connect and Test use. Token info supplies the
 * scopes and the remaining lifetime, which the profile response does not.
 */
export async function verifyGmail(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const token = readToken(credentials.accessToken);
  const profile = await gmailGet<GmailProfile>(token, '/profile');
  const email = profile.emailAddress;
  if (typeof email !== 'string' || email.length === 0) {
    throw new ActionError('Gmail profile missed the email address', 'fatal');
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
export async function refreshGmail(
  credential: AppCredential,
): Promise<OAuthTokens> {
  const refreshToken = credential.credentials.refreshToken;
  if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
    throw new ActionError('Missing Gmail refresh token', 'auth_expired');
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
      `Gmail refresh failed: ${(error as Error).message}`,
      'retryable',
    );
  }
  if (response.status === 400 || response.status === 401) {
    throw new ActionError('Gmail rejected the refresh token', 'auth_expired');
  }
  if (!response.ok) {
    throw new ActionError(
      `Gmail refresh status ${response.status}`,
      response.status >= 500 ? 'retryable' : 'fatal',
    );
  }

  const body = (await response.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
  };
  if (typeof body.access_token !== 'string' || body.access_token.length === 0) {
    throw new ActionError('Gmail refresh missed the access token', 'retryable');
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
    throw new ActionError('Missing Gmail access token', 'auth_expired');
  }
  return value;
}

async function readTokenInfo(token: string): Promise<{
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

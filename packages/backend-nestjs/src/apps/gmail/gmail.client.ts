import {
  getAccessToken as getGoogleAccessToken,
  googleGet,
  readTokenInfo,
  refreshGoogleToken,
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
export function refreshGmail(credential: AppCredential): Promise<OAuthTokens> {
  return refreshGoogleToken(credential, 'Gmail');
}

function readToken(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ActionError('Missing Gmail access token', 'auth_expired');
  }
  return value;
}

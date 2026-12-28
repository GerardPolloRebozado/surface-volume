import type { RunContext, VerifiedCredential } from '../../workflow';
import { verifyGoogleAccount } from '../google/google.auth';
import {
  collectPages,
  getAccessToken as getGoogleAccessToken,
  googleGet,
} from '../google/google.client';

export const GMAIL_SERVICE = 'Gmail';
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
  return getGoogleAccessToken(ctx, GMAIL_SERVICE);
}

function gmailGet<T>(token: string, path: string): Promise<T> {
  return googleGet<T>(GMAIL_SERVICE, `${BASE_URL}${path}`, token);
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
  const { items, complete } = await collectPages(
    maxPages,
    async (pageToken) => {
      const params = new URLSearchParams({ q, maxResults: String(pageSize) });
      if (pageToken) params.set('pageToken', pageToken);
      const body = await gmailGet<ListResponse>(token, `/messages?${params}`);
      return { items: body.messages, nextPageToken: body.nextPageToken };
    },
  );
  return { ids: items.map((m) => m.id), complete };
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

export async function recentMessages(
  token: string,
  query: string,
  limit = 3,
): Promise<GmailMessage[]> {
  const ids = await listMessageIds(token, query, 1, limit);
  const messages: GmailMessage[] = [];
  for (const id of ids) messages.push(await getMessage(token, id));
  return messages;
}

interface GmailProfile {
  emailAddress?: string;
}

/** Confirms the access token with Gmail; the profile email is the account id. */
export function verifyGmail(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  return verifyGoogleAccount(GMAIL_SERVICE, credentials, async (token) => {
    const profile = await gmailGet<GmailProfile>(token, '/profile');
    return profile.emailAddress;
  });
}

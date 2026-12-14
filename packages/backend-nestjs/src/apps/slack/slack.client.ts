import { ActionError } from '../../workflow';
import type { RunContext, VerifiedCredential } from '../../workflow';

export const SLACK_API = 'https://slack.com/api';

const AUTH_ERRORS = new Set([
  'invalid_auth',
  'not_authed',
  'token_revoked',
  'token_expired',
  'account_inactive',
  'missing_scope',
]);

interface SlackResponse {
  ok: boolean;
  error?: string;
}

export interface SlackChannel {
  id: string;
  name?: string;
}

interface AuthTestResponse extends SlackResponse {
  team_id?: string;
  team?: string;
  user?: string;
  bot_id?: string;
}

interface BotInfoResponse extends SlackResponse {
  bot?: { app_id?: string };
}

interface ChannelListResponse extends SlackResponse {
  channels?: SlackChannel[];
  response_metadata?: { next_cursor?: string };
}

interface UserInfoResponse extends SlackResponse {
  user?: {
    name?: string;
    real_name?: string;
    profile?: { display_name?: string };
  };
}

export interface SlackMessage {
  ts?: string;
  text?: string;
  user?: string;
}

interface MessageListResponse extends SlackResponse {
  messages?: SlackMessage[];
}

interface PermalinkResponse extends SlackResponse {
  permalink?: string;
}

export function readAccessToken(credentials: Record<string, unknown>): string {
  const token = credentials.accessToken;
  if (typeof token !== 'string' || token.length === 0) {
    throw new ActionError('Missing Slack access token', 'auth_expired');
  }
  return token;
}

export function getAccessToken(ctx: RunContext): string {
  return readAccessToken(ctx.credential?.credentials ?? {});
}

function retryAfterMs(res: Response): number | undefined {
  const seconds = Number(res.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
}

export async function slackFetch<T extends SlackResponse>(
  token: string,
  method: string,
  params: Record<string, string> = {},
): Promise<T> {
  const url = new URL(`${SLACK_API}/${method}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
  } catch (err) {
    throw new ActionError(
      `Slack request failed: ${(err as Error).message}`,
      'retryable',
    );
  }
  if (res.status === 429) {
    throw new ActionError(
      `Slack ${method} rate limited`,
      'rate_limited',
      retryAfterMs(res),
    );
  }
  if (res.status >= 500) {
    throw new ActionError(`Slack ${method} ${res.status}`, 'retryable');
  }
  if (!res.ok) {
    throw new ActionError(`Slack ${method} ${res.status}`, 'fatal');
  }
  const body = (await res.json()) as T;
  if (body.ok) return body;
  const error = body.error ?? 'unknown_error';
  const message = `Slack ${method}: ${error}`;
  if (AUTH_ERRORS.has(error)) throw new ActionError(message, 'auth_expired');
  if (error === 'ratelimited') {
    throw new ActionError(message, 'rate_limited', retryAfterMs(res));
  }
  throw new ActionError(message, 'fatal');
}

export function readSigningSecret(
  credentials: Record<string, unknown>,
): string {
  const secret = credentials.signingSecret;
  return typeof secret === 'string' ? secret.trim() : '';
}

export function slackAccountId(appId: string, teamId: string): string {
  return `${appId}:${teamId}`;
}

export async function verifySlack(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  if (!readSigningSecret(credentials)) {
    throw new ActionError('Slack signing secret is required', 'fatal');
  }
  const token = readAccessToken(credentials);
  const auth = await slackFetch<AuthTestResponse>(token, 'auth.test');
  if (!auth.team_id) {
    throw new ActionError('Slack auth.test returned no team', 'fatal');
  }
  if (!auth.bot_id) {
    throw new ActionError(
      'Use the Bot User OAuth Token (xoxb-…), not a user token',
      'fatal',
    );
  }
  const bot = await slackFetch<BotInfoResponse>(token, 'bots.info', {
    bot: auth.bot_id,
  });
  const appId = bot.bot?.app_id;
  if (!appId) {
    throw new ActionError('Slack bots.info returned no app id', 'fatal');
  }
  const team = auth.team ?? auth.team_id;
  return {
    externalAccountId: slackAccountId(appId, auth.team_id),
    displayName: auth.user ? `${team} (@${auth.user})` : team,
    scopes: [],
  };
}

export async function listPublicChannels(
  token: string,
  maxPages = 5,
): Promise<SlackChannel[]> {
  const channels: SlackChannel[] = [];
  let cursor = '';
  for (let page = 0; page < maxPages; page += 1) {
    const params: Record<string, string> = {
      types: 'public_channel',
      exclude_archived: 'true',
      limit: '200',
    };
    if (cursor) params.cursor = cursor;
    const res = await slackFetch<ChannelListResponse>(
      token,
      'conversations.list',
      params,
    );
    channels.push(...(res.channels ?? []));
    cursor = res.response_metadata?.next_cursor ?? '';
    if (!cursor) break;
  }
  return channels;
}

export async function getUserName(
  token: string,
  userId: string,
): Promise<string> {
  if (!userId) return '';
  try {
    const res = await slackFetch<UserInfoResponse>(token, 'users.info', {
      user: userId,
    });
    return (
      res.user?.profile?.display_name ||
      res.user?.real_name ||
      res.user?.name ||
      ''
    );
  } catch {
    return '';
  }
}

export async function getPermalink(
  token: string,
  channelId: string,
  messageTs: string,
): Promise<string> {
  try {
    const res = await slackFetch<PermalinkResponse>(
      token,
      'chat.getPermalink',
      { channel: channelId, message_ts: messageTs },
    );
    return res.permalink ?? '';
  } catch {
    return '';
  }
}

async function findMessage(
  token: string,
  method: 'conversations.history' | 'conversations.replies',
  params: Record<string, string>,
  messageTs: string,
): Promise<SlackMessage | null> {
  try {
    const res = await slackFetch<MessageListResponse>(token, method, params);
    return res.messages?.find((message) => message.ts === messageTs) ?? null;
  } catch {
    return null;
  }
}

export async function getMessage(
  token: string,
  channelId: string,
  messageTs: string,
): Promise<SlackMessage | null> {
  const topLevel = await findMessage(
    token,
    'conversations.history',
    { channel: channelId, latest: messageTs, inclusive: 'true', limit: '1' },
    messageTs,
  );
  if (topLevel) return topLevel;
  return findMessage(
    token,
    'conversations.replies',
    { channel: channelId, ts: messageTs, limit: '200' },
    messageTs,
  );
}

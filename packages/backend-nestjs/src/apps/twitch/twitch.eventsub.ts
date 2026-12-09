import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  ActionError,
  type IncomingWebhook,
  type WebhookResponse,
} from '../../workflow';
import { twitchClientId } from './twitch.client';

const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const HELIX = 'https://api.twitch.tv/helix';
const MAX_MESSAGE_AGE_MS = 10 * 60 * 1000;

export const EVENTSUB_HEADERS = {
  id: 'twitch-eventsub-message-id',
  timestamp: 'twitch-eventsub-message-timestamp',
  signature: 'twitch-eventsub-message-signature',
  type: 'twitch-eventsub-message-type',
} as const;

export type EventSubMessageType =
  'notification' | 'webhook_callback_verification' | 'revocation';

export interface EventSubSubscription {
  type: string;
  version: string;
  condition: Record<string, string>;
  forbiddenMessage?: string;
}

export function eventSubMessageType(
  req: IncomingWebhook,
): EventSubMessageType | undefined {
  const type = header(req, EVENTSUB_HEADERS.type);
  return type === 'notification' ||
    type === 'webhook_callback_verification' ||
    type === 'revocation'
    ? type
    : undefined;
}

export function verifyEventSubSignature(
  req: IncomingWebhook,
  secret: string | undefined,
  now: number = Date.now(),
): boolean {
  if (!secret) return false;
  const id = header(req, EVENTSUB_HEADERS.id);
  const timestamp = header(req, EVENTSUB_HEADERS.timestamp);
  const signature = header(req, EVENTSUB_HEADERS.signature);
  if (!id || !timestamp || !signature) return false;

  const sentAt = Date.parse(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > MAX_MESSAGE_AGE_MS) {
    return false;
  }

  const expected = Buffer.from(
    `sha256=${createHmac('sha256', secret)
      .update(id)
      .update(timestamp)
      .update(req.rawBody)
      .digest('hex')}`,
  );
  const received = Buffer.from(signature);
  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  );
}

export function eventSubNotification<T extends object>(
  req: IncomingWebhook,
): Partial<T> | undefined {
  if (eventSubMessageType(req) !== 'notification') return undefined;
  const event = (req.body as { event?: unknown } | null)?.event;
  return event && typeof event === 'object' ? (event as Partial<T>) : undefined;
}

export function eventSubText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function eventSubChallenge(
  req: IncomingWebhook,
): WebhookResponse | null {
  if (eventSubMessageType(req) !== 'webhook_callback_verification') {
    return null;
  }
  const challenge = (req.body as { challenge?: unknown } | null)?.challenge;
  if (typeof challenge !== 'string' || challenge.length === 0) {
    return {
      status: 400,
      body: 'Missing challenge',
      contentType: 'text/plain',
    };
  }
  return { status: 200, body: challenge, contentType: 'text/plain' };
}

export function assertEventSubCallback(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ActionError('APP_URL is not a valid URL', 'fatal');
  }
  if (parsed.protocol !== 'https:' || (parsed.port && parsed.port !== '443')) {
    throw new ActionError(
      'Twitch EventSub needs APP_URL to be a public HTTPS URL on port 443',
      'fatal',
    );
  }
  return parsed.toString();
}

export async function createEventSubSubscription(
  subscription: EventSubSubscription,
  callback: string,
  secret: string,
): Promise<string> {
  const { forbiddenMessage, ...request } = subscription;
  const response = await helixApp(
    '/eventsub/subscriptions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...request,
        transport: {
          method: 'webhook',
          callback: assertEventSubCallback(callback),
          secret,
        },
      }),
    },
    forbiddenMessage ? [403] : [],
  );
  if (response.status === 403 && forbiddenMessage) {
    throw new ActionError(forbiddenMessage, 'fatal');
  }
  const body = (await response.json()) as { data?: { id?: unknown }[] };
  const id = body.data?.[0]?.id;
  if (typeof id !== 'string' || id.length === 0) {
    throw new ActionError(
      'Twitch did not return a subscription id',
      'retryable',
    );
  }
  return id;
}

export async function deleteEventSubSubscription(id: string): Promise<void> {
  await helixApp(
    `/eventsub/subscriptions?id=${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    [404],
  );
}

export async function helixAppGet<T>(path: string): Promise<T> {
  const response = await helixApp(path, { method: 'GET' });
  return (await response.json()) as T;
}

export async function twitchAppToken(): Promise<string> {
  const clientId = twitchClientId();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientSecret) {
    throw new ActionError('Twitch OAuth client is not configured', 'fatal');
  }
  const response = await send(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  if (!response.ok) {
    throw statusError('app token', response);
  }
  const body = (await response.json()) as { access_token?: unknown };
  if (typeof body.access_token !== 'string' || body.access_token.length === 0) {
    throw new ActionError('Twitch app token response was empty', 'retryable');
  }
  return body.access_token;
}

async function helixApp(
  path: string,
  init: RequestInit,
  acceptedStatuses: number[] = [],
): Promise<Response> {
  const token = await twitchAppToken();
  const response = await send(`${HELIX}${path}`, {
    ...init,
    headers: {
      ...(init.headers as Record<string, string> | undefined),
      Authorization: `Bearer ${token}`,
      'Client-Id': twitchClientId(),
      Accept: 'application/json',
    },
  });
  if (response.ok || acceptedStatuses.includes(response.status)) {
    return response;
  }
  throw statusError(path.split('?')[0], response);
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw new ActionError(
      `Twitch request failed: ${(error as Error).message}`,
      'retryable',
    );
  }
}

function statusError(operation: string, response: Response): ActionError {
  if (response.status === 429) {
    return new ActionError(
      'Twitch rate limit',
      'rate_limited',
      retryAfterMs(response),
    );
  }
  return new ActionError(
    `Twitch ${operation} status ${response.status}`,
    response.status >= 500 ? 'retryable' : 'fatal',
  );
}

function retryAfterMs(response: Response): number | undefined {
  const reset = Number(response.headers.get('ratelimit-reset'));
  if (!Number.isFinite(reset) || reset <= 0) return undefined;
  const wait = reset * 1000 - Date.now();
  return wait > 0 ? wait : undefined;
}

function header(req: IncomingWebhook, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

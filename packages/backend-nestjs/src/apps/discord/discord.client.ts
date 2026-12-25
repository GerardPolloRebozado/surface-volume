import { assertSafeBaseUrl } from '../../connections/egress';
import { retryAfterMs } from '../shared/http';
import { ActionError } from '../../workflow';
import type {
  AuthContext,
  RunContext,
  VerifiedCredential,
} from '../../workflow';

export const DISCORD_API = 'https://discord.com/api/v10';
const WEBHOOK_HOSTS = new Set(['discord.com', 'discordapp.com']);

export interface DiscordCredential {
  webhookUrl?: string;
  botToken?: string;
}

export interface DiscordUser {
  id: string;
  username: string;
  discriminator?: string;
}

export function readCredential(
  credentials: Record<string, unknown>,
): DiscordCredential {
  const webhookUrl = credentials.webhookUrl;
  const botToken = credentials.botToken;
  if (typeof webhookUrl !== 'string' && typeof botToken !== 'string') {
    throw new ActionError(
      'Discord needs a webhook URL or a bot token',
      'auth_expired',
    );
  }
  return {
    webhookUrl:
      typeof webhookUrl === 'string' && webhookUrl.trim()
        ? webhookUrl.trim()
        : undefined,
    botToken:
      typeof botToken === 'string' && botToken.trim()
        ? botToken.trim()
        : undefined,
  };
}

export function contextCredential(ctx: RunContext): DiscordCredential {
  return readCredential(ctx.credential?.credentials ?? {});
}

export function assertDiscordWebhookUrl(value: string): string {
  const safe = assertSafeBaseUrl(value);
  const url = new URL(safe);
  if (!WEBHOOK_HOSTS.has(url.hostname)) {
    throw new ActionError('The webhook URL must be on discord.com', 'fatal');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (
    parts.length !== 4 ||
    parts[0] !== 'api' ||
    parts[1] !== 'webhooks' ||
    !parts[2] ||
    !parts[3]
  ) {
    throw new ActionError(
      'The webhook URL must be /api/webhooks/{id}/{token}',
      'fatal',
    );
  }
  return url.toString();
}

export function botTokenOf(credential: DiscordCredential): string {
  if (!credential.botToken) {
    throw new ActionError(
      'Discord needs a bot token for this trigger',
      'auth_expired',
    );
  }
  return credential.botToken;
}

export function discordInputId(ctx: RunContext, key: string): string {
  return encodeURIComponent(String(ctx.inputs?.[key] ?? '').trim());
}

export function botAuthHeaders(ctx: RunContext): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bot ${botTokenOf(contextCredential(ctx))}`,
  };
}

export function botHeaders(ctx: RunContext): Record<string, string> {
  return {
    ...botAuthHeaders(ctx),
    'Content-Type': 'application/json',
  };
}

export async function discordGet<T>(token: string, path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${DISCORD_API}${path}`, {
      headers: { Authorization: `Bot ${token}`, Accept: 'application/json' },
    });
  } catch (error) {
    throw new ActionError(
      `Discord request failed: ${(error as Error).message}`,
      'retryable',
    );
  }
  if (response.ok) return (await response.json()) as T;

  const detail = await response.text().catch(() => '');
  const message = `Discord API ${response.status}: ${detail}`.trim();
  if (response.status === 401) throw new ActionError(message, 'auth_expired');
  if (response.status === 429) {
    throw new ActionError(message, 'rate_limited', retryAfterMs(response));
  }
  if (response.status >= 500) throw new ActionError(message, 'retryable');
  throw new ActionError(message, 'fatal');
}

export async function verifyDiscord(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const credential = readCredential(credentials);
  if (credential.botToken) {
    const user = await discordGet<DiscordUser>(
      credential.botToken,
      '/users/@me',
    );
    const name =
      user.discriminator && user.discriminator !== '0'
        ? `${user.username}#${user.discriminator}`
        : user.username;
    return { externalAccountId: user.id, displayName: name, scopes: [] };
  }

  const webhook = assertDiscordWebhookUrl(credential.webhookUrl!);
  const id = new URL(webhook).pathname.split('/').filter(Boolean)[2];
  return {
    externalAccountId: `webhook:${id}`,
    displayName: 'Discord webhook',
    scopes: [],
  };
}

export async function testDiscord(ctx: AuthContext): Promise<void> {
  await verifyDiscord(ctx.credential?.credentials ?? {});
}

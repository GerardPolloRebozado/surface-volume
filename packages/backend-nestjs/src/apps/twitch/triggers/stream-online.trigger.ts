import {
  ActionError,
  type IncomingWebhook,
  type RunContext,
  type TriggerEvent,
  type WebhookTrigger,
} from '../../../workflow';
import {
  createEventSubSubscription,
  deleteEventSubSubscription,
  eventSubChallenge,
  eventSubMessageType,
  helixAppGet,
  verifyEventSubSignature,
} from '../twitch.eventsub';

const LOGIN = /^[a-z0-9_]{1,25}$/;

interface StreamOnlineEvent {
  id?: unknown;
  broadcaster_user_id?: unknown;
  broadcaster_user_login?: unknown;
  broadcaster_user_name?: unknown;
  started_at?: unknown;
}

interface ChannelInfo {
  title: string;
  game_name: string;
}

export const streamOnline: WebhookTrigger = {
  key: 'stream_online',
  name: 'Stream goes live',
  description: 'Fires when a chosen Twitch streamer starts streaming.',
  type: 'webhook',
  inputFields: [
    {
      key: 'broadcaster_login',
      label: 'Channel name',
      type: 'string',
      required: true,
      helpText: 'Twitch channel name, as in twitch.tv/<name>.',
    },
  ],
  outputFields: [
    { key: 'broadcaster_id', label: 'Broadcaster ID', type: 'string' },
    { key: 'broadcaster_name', label: 'Broadcaster name', type: 'string' },
    { key: 'title', label: 'Title', type: 'string' },
    { key: 'game_name', label: 'Category', type: 'string' },
    { key: 'started_at', label: 'Started at', type: 'datetime' },
    { key: 'stream_url', label: 'Stream URL', type: 'string' },
  ],
  sample: {
    broadcaster_id: '1337',
    broadcaster_name: 'Cool_User',
    title: 'Ranked grind',
    game_name: 'VALORANT',
    started_at: '2026-12-07T18:00:00Z',
    stream_url: 'https://www.twitch.tv/cool_user',
  },

  async subscribe(ctx, endpoint) {
    const broadcasterId = await resolveBroadcasterId(ctx);
    const subscriptionId = await createEventSubSubscription(
      {
        type: 'stream.online',
        version: '1',
        condition: { broadcaster_user_id: broadcasterId },
      },
      endpoint.url,
      endpoint.secret,
    );
    return { subscriptionId };
  },

  async unsubscribe(_ctx, subscriptionId) {
    await deleteEventSubSubscription(subscriptionId);
  },

  verify(req, secrets) {
    return verifyEventSubSignature(req, secrets.signingSecret);
  },

  handshake: eventSubChallenge,

  async parse(req) {
    if (eventSubMessageType(req) !== 'notification') return [];
    const event = notificationEvent(req);
    if (!event) return [];
    return [await toStreamEvent(event)];
  },
};

export function broadcasterLogin(ctx: RunContext): string {
  const raw = ctx.inputs?.broadcaster_login;
  const login =
    typeof raw === 'string'
      ? raw
          .trim()
          .replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '')
          .replace(/\/.*$/, '')
          .toLowerCase()
      : '';
  if (!LOGIN.test(login)) {
    throw new ActionError(
      'broadcaster_login is not a Twitch channel name',
      'fatal',
    );
  }
  return login;
}

async function resolveBroadcasterId(ctx: RunContext): Promise<string> {
  const login = broadcasterLogin(ctx);
  const body = await helixAppGet<{ data?: { id?: unknown }[] }>(
    `/users?login=${encodeURIComponent(login)}`,
  );
  const id = body.data?.[0]?.id;
  if (typeof id !== 'string' || id.length === 0) {
    throw new ActionError(`No Twitch channel named ${login}`, 'fatal');
  }
  return id;
}

function notificationEvent(
  req: IncomingWebhook,
): StreamOnlineEvent | undefined {
  const event = (req.body as { event?: unknown } | null)?.event;
  return event && typeof event === 'object'
    ? (event as StreamOnlineEvent)
    : undefined;
}

async function toStreamEvent(event: StreamOnlineEvent): Promise<TriggerEvent> {
  const broadcasterId = text(event.broadcaster_user_id);
  const login = text(event.broadcaster_user_login);
  const startedAt = text(event.started_at);
  const channel = await channelInfo(broadcasterId);
  return {
    id: text(event.id) || `${broadcasterId}:${startedAt}`,
    occurredAt: startedAt || undefined,
    data: {
      broadcaster_id: broadcasterId,
      broadcaster_name: text(event.broadcaster_user_name) || login,
      title: channel.title,
      game_name: channel.game_name,
      started_at: startedAt,
      stream_url: login ? `https://www.twitch.tv/${login}` : '',
    },
  };
}

async function channelInfo(broadcasterId: string): Promise<ChannelInfo> {
  if (!broadcasterId) return { title: '', game_name: '' };
  try {
    const body = await helixAppGet<{
      data?: { title?: unknown; game_name?: unknown }[];
    }>(`/channels?broadcaster_id=${encodeURIComponent(broadcasterId)}`);
    const channel = body.data?.[0];
    return {
      title: text(channel?.title),
      game_name: text(channel?.game_name),
    };
  } catch {
    return { title: '', game_name: '' };
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

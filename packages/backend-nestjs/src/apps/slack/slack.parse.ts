import type { TriggerEvent } from '../../workflow';

const ACCEPTED_SUBTYPES = new Set([
  '',
  'thread_broadcast',
  'file_share',
  'bot_message',
]);

export interface SlackMessageEvent {
  teamId: string;
  channel: string;
  ts: string;
  user: string;
  text: string;
  threadTs: string;
  isBot: boolean;
}

export interface MessageFilterInputs {
  channel_id?: unknown;
  contains?: unknown;
  ignore_bots?: unknown;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function eventTeamId(body: unknown): string {
  return str(record(body)?.team_id);
}

export function eventAppId(body: unknown): string {
  return str(record(body)?.api_app_id);
}

export function asMessageEvent(body: unknown): SlackMessageEvent | null {
  const envelope = record(body);
  if (!envelope || envelope.type !== 'event_callback') return null;
  const event = record(envelope.event);
  if (!event || event.type !== 'message') return null;
  if (event.channel_type !== 'channel') return null;

  const subtype = str(event.subtype);
  if (!ACCEPTED_SUBTYPES.has(subtype)) return null;

  const channel = str(event.channel);
  const ts = str(event.ts);
  if (!channel || !ts) return null;

  return {
    teamId: str(envelope.team_id),
    channel,
    ts,
    user: str(event.user),
    text: str(event.text),
    threadTs: str(event.thread_ts),
    isBot: Boolean(event.bot_id) || subtype === 'bot_message',
  };
}

export function matchesInputs(
  message: SlackMessageEvent,
  inputs: MessageFilterInputs,
): boolean {
  if (message.channel !== str(inputs.channel_id).trim()) return false;
  if (inputs.ignore_bots !== false && message.isBot) return false;
  const keyword = str(inputs.contains).trim().toLowerCase();
  return !keyword || message.text.toLowerCase().includes(keyword);
}

export interface SlackReactionEvent {
  channel: string;
  messageTs: string;
  emoji: string;
  user: string;
  itemUser: string;
}

export interface ReactionFilterInputs {
  channel_id?: unknown;
  emoji?: unknown;
}

export interface SlackEventRoute {
  triggerKey: string;
  channel: string;
}

export function asReactionEvent(body: unknown): SlackReactionEvent | null {
  const envelope = record(body);
  if (!envelope || envelope.type !== 'event_callback') return null;
  const event = record(envelope.event);
  if (!event || event.type !== 'reaction_added') return null;
  const item = record(event.item);
  if (!item || item.type !== 'message') return null;

  const channel = str(item.channel);
  const messageTs = str(item.ts);
  const emoji = str(event.reaction);
  if (!channel || !messageTs || !emoji) return null;

  return {
    channel,
    messageTs,
    emoji,
    user: str(event.user),
    itemUser: str(event.item_user),
  };
}

export function normalizeEmoji(value: unknown): string {
  return str(value)
    .trim()
    .replace(/^:+|:+$/g, '')
    .toLowerCase();
}

export function matchesReactionInputs(
  reaction: SlackReactionEvent,
  inputs: ReactionFilterInputs,
): boolean {
  const channel = str(inputs.channel_id).trim();
  if (channel && channel !== reaction.channel) return false;
  const wanted = normalizeEmoji(inputs.emoji);
  if (!wanted) return false;
  const emoji = reaction.emoji.toLowerCase();
  return emoji === wanted || emoji.split('::')[0] === wanted;
}

export function slackEventRoute(body: unknown): SlackEventRoute | null {
  const message = asMessageEvent(body);
  if (message) {
    return { triggerKey: 'new_channel_message', channel: message.channel };
  }
  const reaction = asReactionEvent(body);
  if (reaction) {
    return { triggerKey: 'reaction_added', channel: reaction.channel };
  }
  return null;
}

export function routeAccepts(route: SlackEventRoute, inputs: unknown): boolean {
  const channel = str(record(inputs)?.channel_id).trim();
  return !channel || channel === route.channel;
}

export function tsToIso(ts: string): string | undefined {
  const seconds = Number(ts);
  return Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000).toISOString()
    : undefined;
}

export function toMessageEvent(
  message: SlackMessageEvent,
  extras: { userName: string; permalink: string },
): TriggerEvent {
  return {
    id: `${message.channel}:${message.ts}`,
    occurredAt: tsToIso(message.ts),
    data: {
      message_ts: message.ts,
      channel_id: message.channel,
      user_id: message.user,
      user_name: extras.userName,
      text: message.text,
      permalink: extras.permalink,
      thread_ts: message.threadTs,
    },
  };
}

export function toReactionEvent(
  reaction: SlackReactionEvent,
  extras: { messageText: string; messageAuthorId: string; permalink: string },
): TriggerEvent {
  return {
    id: `${reaction.channel}:${reaction.messageTs}:${reaction.emoji}:${reaction.user}`,
    data: {
      emoji: reaction.emoji,
      reacting_user_id: reaction.user,
      message_ts: reaction.messageTs,
      message_text: extras.messageText,
      message_author_id: reaction.itemUser || extras.messageAuthorId,
      channel_id: reaction.channel,
      permalink: extras.permalink,
    },
  };
}

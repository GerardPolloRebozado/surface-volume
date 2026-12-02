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

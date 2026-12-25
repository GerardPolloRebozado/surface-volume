import type { TriggerEvent } from '../../workflow';
import { newestBy, newerBy } from '../shared/poll-cursor';

export { newestBy, newerBy };

export const MESSAGE_CURSOR = 'messages:seen';

export interface DiscordMessage {
  id: string;
  channel_id?: string;
  content?: string;
  created_at?: string;
  author?: { id?: string; username?: string; bot?: boolean };
}

export function asMessages(outputs: Record<string, unknown>): DiscordMessage[] {
  const value = outputs?.messages;
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is DiscordMessage =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as DiscordMessage).id === 'string',
  );
}

export function newestMessageId(
  messages: DiscordMessage[],
): string | undefined {
  return newestBy(messages, (message) => message.id);
}

export function newerMessages(
  messages: DiscordMessage[],
  cursor: string,
): DiscordMessage[] {
  return newerBy(messages, (message) => message.id, cursor);
}

export function humanMessages(messages: DiscordMessage[]): DiscordMessage[] {
  return messages.filter((message) => message.author?.bot !== true);
}

export function toMessageEvent(message: DiscordMessage): TriggerEvent {
  return {
    id: message.id,
    occurredAt: message.created_at,
    data: {
      messageId: message.id,
      channelId: String(message.channel_id ?? ''),
      authorId: String(message.author?.id ?? ''),
      authorName: String(message.author?.username ?? ''),
      content: String(message.content ?? ''),
      createdAt: String(message.created_at ?? ''),
    },
  };
}

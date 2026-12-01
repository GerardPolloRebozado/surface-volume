import type { TriggerEvent } from '../../workflow';

export const MESSAGE_CURSOR = 'messages:seen';

export interface DiscordMessage {
  id: string;
  channel_id?: string;
  content?: string;
  created_at?: string;
  author?: { id?: string; username?: string; bot?: boolean };
}

export function newestBy<T>(
  items: T[],
  idOf: (item: T) => string | undefined,
): string | undefined {
  const ids = items.map(idOf).filter((id): id is string => Boolean(id));
  return ids.sort((a, b) => (newer(a, b) ? 1 : a === b ? 0 : -1)).at(-1);
}

export function newerBy<T>(
  items: T[],
  idOf: (item: T) => string | undefined,
  cursor: string,
): T[] {
  return items.filter((item) => {
    const id = idOf(item);
    return Boolean(id) && newer(id!, cursor);
  });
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

function newer(left: string, right: string): boolean {
  try {
    return BigInt(left) > BigInt(right);
  } catch {
    return left > right;
  }
}

export function newestMessageId(
  messages: DiscordMessage[],
): string | undefined {
  const ids = messages
    .map((message) => message.id)
    .sort((a, b) => (newer(a, b) ? 1 : a === b ? 0 : -1));
  return ids.at(-1);
}

export function newerMessages(
  messages: DiscordMessage[],
  cursor: string,
): DiscordMessage[] {
  return messages.filter((message) => newer(message.id, cursor));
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

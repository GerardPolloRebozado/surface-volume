import type { OutputField } from '../../workflow';

export const messageOutputFields: OutputField[] = [
  { key: 'message_ts', label: 'Message timestamp', type: 'string' },
  { key: 'channel_id', label: 'Channel id', type: 'string' },
  { key: 'user_id', label: 'Author id', type: 'string' },
  { key: 'user_name', label: 'Author name', type: 'string' },
  { key: 'text', label: 'Text', type: 'text' },
  { key: 'permalink', label: 'Permalink', type: 'string' },
  { key: 'thread_ts', label: 'Thread timestamp', type: 'string' },
];

export const messageSample: Record<string, unknown> = {
  message_ts: '1764633600.000100',
  channel_id: 'C0123456789',
  user_id: 'U0123456789',
  user_name: 'ana',
  text: 'urgent: the build is red',
  permalink: 'https://example.slack.com/archives/C0123456789/p1764633600000100',
  thread_ts: '',
};

export const reactionOutputFields: OutputField[] = [
  { key: 'emoji', label: 'Emoji', type: 'string' },
  { key: 'reacting_user_id', label: 'Reacting user id', type: 'string' },
  { key: 'message_ts', label: 'Message timestamp', type: 'string' },
  { key: 'message_text', label: 'Message text', type: 'text' },
  { key: 'message_author_id', label: 'Message author id', type: 'string' },
  { key: 'channel_id', label: 'Channel id', type: 'string' },
  { key: 'permalink', label: 'Permalink', type: 'string' },
];

export const reactionSample: Record<string, unknown> = {
  emoji: 'ticket',
  reacting_user_id: 'U0123456789',
  message_ts: '1764633600.000100',
  message_text: 'The export button is broken on Safari',
  message_author_id: 'U0987654321',
  channel_id: 'C0123456789',
  permalink: 'https://example.slack.com/archives/C0123456789/p1764633600000100',
};

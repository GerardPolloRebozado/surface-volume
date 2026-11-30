import type { OutputField } from '../../workflow';

export const messageOutputFields: OutputField[] = [
  { key: 'id', label: 'Message id', type: 'string' },
  { key: 'channelId', label: 'Channel id', type: 'string' },
  { key: 'authorId', label: 'Author id', type: 'string' },
  { key: 'authorName', label: 'Author name', type: 'string' },
  { key: 'content', label: 'Content', type: 'text' },
  { key: 'createdAt', label: 'Created at', type: 'string' },
];

export const messageSample = {
  id: '109460000000000001',
  channelId: '109460000000000002',
  authorId: '109460000000000003',
  authorName: 'friend',
  content: 'Hello from Discord',
  createdAt: '2026-11-30T10:00:00.000Z',
};

export const sentMessageOutputFields: OutputField[] = [
  { key: 'id', label: 'Message id', type: 'string' },
  { key: 'channelId', label: 'Channel id', type: 'string' },
];

export const sentMessageSample = {
  id: '109460000000000004',
  channelId: '109460000000000002',
};

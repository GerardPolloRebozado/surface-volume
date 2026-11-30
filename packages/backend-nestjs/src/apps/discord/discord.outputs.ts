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

export const deletedMessageOutputFields: OutputField[] = [];

export const deletedMessageSample = {};

export const inviteOutputFields: OutputField[] = [
  { key: 'code', label: 'Invite code', type: 'string' },
  { key: 'url', label: 'Invite URL', type: 'string' },
];

export const inviteSample = {
  code: 'abc123',
  url: 'https://discord.gg/abc123',
};

export const memberOutputFields: OutputField[] = [
  { key: 'userId', label: 'User id', type: 'string' },
  { key: 'username', label: 'Username', type: 'string' },
  { key: 'joinedAt', label: 'Joined at', type: 'string' },
];

export const memberSample = {
  userId: '109460000000000005',
  username: 'newfriend',
  joinedAt: '2026-11-30T11:00:00.000Z',
};

export const threadOutputFields: OutputField[] = [
  { key: 'threadId', label: 'Thread id', type: 'string' },
  { key: 'name', label: 'Name', type: 'string' },
  { key: 'channelId', label: 'Parent channel id', type: 'string' },
  { key: 'createdAt', label: 'Created at', type: 'string' },
];

export const threadSample = {
  threadId: '109460000000000006',
  name: 'release-discussion',
  channelId: '109460000000000002',
  createdAt: '2026-11-30T11:00:00.000Z',
};

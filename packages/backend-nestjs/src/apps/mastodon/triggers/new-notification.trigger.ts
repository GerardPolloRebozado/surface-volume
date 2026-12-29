import type {
  PollingPlan,
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import {
  contextCredential,
  type MastodonNotification,
} from '../mastodon.client';
import { seedOrAdvanceSnowflake } from '../../shared/poll-cursor';
import {
  NOTIFICATION_CURSOR,
  notificationId,
  toNotificationEvent,
} from '../mastodon.parse';
import {
  notificationOutputFields,
  notificationSample,
} from '../mastodon.outputs';

const TYPES = [
  { value: 'mention', label: 'Mentions' },
  { value: 'status', label: 'New statuses' },
  { value: 'reblog', label: 'Boosts' },
  { value: 'favourite', label: 'Favourites' },
  { value: 'follow', label: 'New followers' },
  { value: 'poll', label: 'Poll results' },
];
const LIMIT = 80;

function selectedTypes(ctx: RunContext): string[] {
  const raw = ctx.inputs?.types;
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const allowed = new Set(TYPES.map((item) => item.value));
  const selected = values
    .map((value) => String(value).trim())
    .filter((value) => allowed.has(value));
  return selected.length > 0 ? selected : ['mention', 'status'];
}

function asList(outputs: Record<string, unknown>): MastodonNotification[] {
  const value = outputs?.notifications;
  return Array.isArray(value) ? (value as MastodonNotification[]) : [];
}

export const newNotificationTrigger: PollingTrigger = {
  key: 'new_notification',
  name: 'New notification',
  description: 'Fires for new notifications on the connected Mastodon account.',
  type: 'polling',
  defaultIntervalSec: 60,
  inputFields: [
    {
      key: 'types',
      label: 'Notification types',
      type: 'select',
      list: true,
      default: ['mention', 'status'],
      choices: TYPES,
      helpText: 'Leave empty to watch mentions and new statuses.',
    },
  ],
  outputFields: notificationOutputFields,
  sample: notificationSample,

  async plan(ctx: RunContext): Promise<PollingPlan> {
    const credential = contextCredential(ctx);
    const cursor = await ctx.store.get<string>(NOTIFICATION_CURSOR);
    const params = new URLSearchParams({ limit: String(LIMIT) });
    for (const type of selectedTypes(ctx)) params.append('types[]', type);
    if (cursor) params.set('since_id', cursor);

    return {
      calls: [
        {
          id: 'notifications',
          method: 'GET',
          url: `${credential.instanceUrl}/api/v1/notifications?${params.toString()}`,
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${credential.accessToken}`,
          },
          outputs: { notifications: '$' },
        },
      ],
    };
  },

  async map(
    outputs: Record<string, unknown>,
    ctx: RunContext,
  ): Promise<TriggerEvent[]> {
    const newer = await seedOrAdvanceSnowflake(
      ctx.store,
      NOTIFICATION_CURSOR,
      asList(outputs),
      notificationId,
    );
    if (newer === undefined) return [];
    return newer.map(toNotificationEvent);
  },
};

import {
  ActionError,
  type RunContext,
  type TriggerEvent,
  type WebhookTrigger,
} from '../../../workflow';
import {
  createEventSubSubscription,
  deleteEventSubSubscription,
  eventSubChallenge,
  eventSubNotification,
  eventSubText as text,
  verifyEventSubSignature,
} from '../twitch.eventsub';

interface ChannelFollowEvent {
  user_id: unknown;
  user_login: unknown;
  user_name: unknown;
  broadcaster_user_id: unknown;
  followed_at: unknown;
}

export const newFollower: WebhookTrigger = {
  key: 'new_follower',
  name: 'New follower',
  description: "Fires when someone follows the connected user's channel.",
  type: 'webhook',
  inputFields: [],
  outputFields: [
    { key: 'follower_id', label: 'Follower ID', type: 'string' },
    { key: 'follower_name', label: 'Follower name', type: 'string' },
    { key: 'followed_at', label: 'Followed at', type: 'datetime' },
  ],
  sample: {
    follower_id: '1234',
    follower_name: 'Cool_User',
    followed_at: '2026-12-07T18:00:00Z',
  },

  async subscribe(ctx, endpoint) {
    const channelId = connectedChannelId(ctx);
    const subscriptionId = await createEventSubSubscription(
      {
        type: 'channel.follow',
        version: '2',
        condition: {
          broadcaster_user_id: channelId,
          moderator_user_id: channelId,
        },
        forbiddenMessage:
          'Twitch refused to share your followers. Reconnect your Twitch account and approve the moderator:read:followers permission.',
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
    const event = eventSubNotification<ChannelFollowEvent>(req);
    return event ? [toFollowEvent(event)] : [];
  },
};

function connectedChannelId(ctx: RunContext): string {
  const id = ctx.credential?.externalAccountId;
  if (typeof id !== 'string' || !/^\d+$/.test(id)) {
    throw new ActionError(
      'New follower needs a Twitch connection; select one on the trigger',
      'fatal',
    );
  }
  return id;
}

function toFollowEvent(event: Partial<ChannelFollowEvent>): TriggerEvent {
  const followerId = text(event.user_id);
  const followedAt = text(event.followed_at);
  return {
    id: `${text(event.broadcaster_user_id)}:${followerId}:${followedAt}`,
    occurredAt: followedAt || undefined,
    data: {
      follower_id: followerId,
      follower_name: text(event.user_name) || text(event.user_login),
      followed_at: followedAt,
    },
  };
}

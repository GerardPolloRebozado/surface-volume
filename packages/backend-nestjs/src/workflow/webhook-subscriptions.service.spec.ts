jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
}));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./run-context', () => ({ RunContextService: class {} }));

import { ActionError } from './actions.types';
import type { PrismaService } from '../prisma/prisma.service';
import type { RunContextService } from './run-context';
import {
  WebhookSubscriptionsService,
  webhookUrl,
  type SubscribableTrigger,
} from './webhook-subscriptions.service';
import { streamOnline } from '../apps/twitch/triggers/stream-online.trigger';

const trigger: SubscribableTrigger = {
  id: 'trigger-1',
  workflowId: 'wf-1',
  appId: 'twitch',
  triggerKey: 'stream_online',
  connectionId: 'conn-1',
  inputs: { broadcaster_login: 'cool_user' },
  webhookToken: 'token-1',
  externalSubscriptionId: null,
};

function service() {
  const update = jest.fn(async () => ({}));
  const build = jest.fn(async (input: { inputs: unknown }) => ({
    inputs: input.inputs,
  }));
  const prisma = { workflowTrigger: { update } } as unknown as PrismaService;
  const contexts = { build } as unknown as RunContextService;
  return {
    subscriptions: new WebhookSubscriptionsService(prisma, contexts),
    update,
    build,
  };
}

describe('webhook subscriptions', () => {
  const env = { ...process.env };

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...env };
  });

  it('builds the public hook url from APP_URL', () => {
    process.env.APP_URL = 'https://api.example.com/';
    expect(webhookUrl('abc')).toBe('https://api.example.com/hooks/abc');
  });

  it('knows which triggers manage their own endpoint', () => {
    const { subscriptions } = service();
    expect(subscriptions.managesEndpoint('twitch', 'stream_online')).toBe(true);
    expect(subscriptions.managesEndpoint('gmail', 'new_starred_email')).toBe(
      false,
    );
  });

  it('subscribes with the hook url and secret, then stores the id', async () => {
    process.env.APP_URL = 'https://api.example.com';
    const subscribe = jest
      .spyOn(streamOnline, 'subscribe')
      .mockResolvedValue({ subscriptionId: 'sub-1' });
    const { subscriptions, update, build } = service();

    await subscriptions.subscribe(trigger, 'secret-1');

    expect(build).toHaveBeenCalledWith(
      expect.objectContaining({ connectionId: 'conn-1', nodeId: 'trigger' }),
    );
    expect(subscribe).toHaveBeenCalledWith(expect.anything(), {
      url: 'https://api.example.com/hooks/token-1',
      secret: 'secret-1',
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'trigger-1' },
      data: { externalSubscriptionId: 'sub-1' },
    });
  });

  it('lets a subscribe failure reach the caller', async () => {
    jest
      .spyOn(streamOnline, 'subscribe')
      .mockRejectedValue(new ActionError('No Twitch channel named x', 'fatal'));
    const { subscriptions, update } = service();

    await expect(subscriptions.subscribe(trigger, 'secret-1')).rejects.toThrow(
      'No Twitch channel named x',
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('removes the subscription and clears its id', async () => {
    const unsubscribe = jest
      .spyOn(streamOnline, 'unsubscribe')
      .mockResolvedValue(undefined);
    const { subscriptions, update } = service();

    await subscriptions.unsubscribe({
      ...trigger,
      externalSubscriptionId: 'sub-1',
    });

    expect(unsubscribe).toHaveBeenCalledWith(expect.anything(), 'sub-1');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'trigger-1' },
      data: { externalSubscriptionId: null },
    });
  });

  it('records an unsubscribe failure instead of throwing', async () => {
    jest
      .spyOn(streamOnline, 'unsubscribe')
      .mockRejectedValue(new ActionError('Twitch rate limit', 'rate_limited'));
    const { subscriptions, update } = service();

    await expect(
      subscriptions.unsubscribe({
        ...trigger,
        externalSubscriptionId: 'sub-1',
      }),
    ).resolves.toBeUndefined();
    expect(update).toHaveBeenCalledWith({
      where: { id: 'trigger-1' },
      data: {
        lastError:
          'Could not remove the provider subscription: Twitch rate limit',
      },
    });
  });

  it('does nothing when there is no subscription to remove', async () => {
    const unsubscribe = jest.spyOn(streamOnline, 'unsubscribe');
    const { subscriptions, update } = service();

    await subscriptions.unsubscribe(trigger);

    expect(unsubscribe).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});

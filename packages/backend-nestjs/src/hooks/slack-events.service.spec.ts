import 'reflect-metadata';
import { createHmac } from 'node:crypto';

class UnauthorizedException extends Error {}
class ServiceUnavailableException extends Error {}

jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  Logger: class {
    warn = jest.fn();
  },
  UnauthorizedException,
  ServiceUnavailableException,
}));

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./hooks.service', () => ({ HooksService: class {} }));

import type { PrismaService } from '../prisma/prisma.service';
import type { HooksService, WebhookRequest } from './hooks.service';
import { SlackEventsService } from './slack-events.service';

const SECRET = 'slack-signing-secret';

function signed(body: unknown, secret = SECRET): WebhookRequest {
  const raw = Buffer.from(JSON.stringify(body));
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = `v0=${createHmac('sha256', secret).update(`v0:${ts}:${raw.toString()}`).digest('hex')}`;
  return {
    method: 'POST',
    headers: {
      'x-slack-request-timestamp': ts,
      'x-slack-signature': signature,
    },
    query: {},
    body,
    rawBody: raw,
  };
}

const messageBody = {
  type: 'event_callback',
  team_id: 'T1',
  event: {
    type: 'message',
    channel_type: 'channel',
    channel: 'C123',
    user: 'U1',
    text: 'hello',
    ts: '1700000000.000100',
  },
};

const reactionBody = {
  type: 'event_callback',
  team_id: 'T1',
  event: {
    type: 'reaction_added',
    user: 'U2',
    reaction: 'ticket',
    item: { type: 'message', channel: 'C123', ts: '1700000000.000100' },
  },
};

interface TriggerRow {
  id: string;
  workflowId: string;
  versionId: string;
  connectionId: string;
  appId: string;
  triggerKey: string;
  inputs: Record<string, unknown>;
}

function trigger(id: string): TriggerRow {
  return {
    id,
    workflowId: `wf-${id}`,
    versionId: `v-${id}`,
    connectionId: `conn-${id}`,
    appId: 'slack',
    triggerKey: 'new_channel_message',
    inputs: { channel_id: 'C123' },
  };
}

function setup(rows: TriggerRow[]) {
  const findMany = jest.fn(async () => rows);
  const deliver = jest.fn(async () => 1);
  const prisma = { workflowTrigger: { findMany } } as unknown as PrismaService;
  const hooks = { deliver } as unknown as HooksService;
  return { service: new SlackEventsService(prisma, hooks), findMany, deliver };
}

describe('SlackEventsService', () => {
  const original = process.env.SLACK_SIGNING_SECRET;

  beforeEach(() => {
    process.env.SLACK_SIGNING_SECRET = SECRET;
  });

  afterAll(() => {
    if (original === undefined) delete process.env.SLACK_SIGNING_SECRET;
    else process.env.SLACK_SIGNING_SECRET = original;
  });

  it('answers the url_verification challenge', async () => {
    const { service, findMany } = setup([]);
    await expect(
      service.receive(signed({ type: 'url_verification', challenge: 'abc' })),
    ).resolves.toEqual({ status: 200, body: { challenge: 'abc' } });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('rejects a bad signature before reading the body', async () => {
    const { service, findMany } = setup([trigger('a')]);
    await expect(
      service.receive(signed(messageBody, 'wrong-secret')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('refuses events when no signing secret is configured', async () => {
    delete process.env.SLACK_SIGNING_SECRET;
    const { service } = setup([]);
    await expect(service.receive(signed(messageBody))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('looks up enabled triggers by team and trigger key, and delivers to each', async () => {
    const { service, findMany, deliver } = setup([trigger('a'), trigger('b')]);
    await expect(service.receive(signed(messageBody))).resolves.toEqual({
      status: 200,
      body: { ok: true },
    });
    expect(findMany).toHaveBeenCalledWith({
      where: {
        appId: 'slack',
        triggerKey: 'new_channel_message',
        type: 'webhook',
        enabled: true,
        connection: { externalAccountId: 'T1', status: 'active' },
      },
    });
    expect(deliver).toHaveBeenCalledTimes(2);
    expect(deliver.mock.calls.map((call) => (call as unknown[])[2])).toEqual([
      expect.objectContaining({ workflowId: 'wf-a', body: messageBody }),
      expect.objectContaining({ workflowId: 'wf-b', body: messageBody }),
    ]);
  });

  it('skips triggers watching another channel and keeps any-channel triggers', async () => {
    const other = { ...trigger('other'), inputs: { channel_id: 'C999' } };
    const any = {
      ...trigger('any'),
      triggerKey: 'reaction_added',
      inputs: { emoji: 'ticket' },
    };
    const { service, findMany, deliver } = setup([other, any]);
    await service.receive(signed(reactionBody));
    expect(findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ triggerKey: 'reaction_added' }),
    });
    expect(deliver).toHaveBeenCalledTimes(1);
    expect((deliver.mock.calls[0] as unknown[])[0]).toBe(any);
  });

  it('keeps delivering when one trigger fails', async () => {
    const { service, deliver } = setup([trigger('a'), trigger('b')]);
    deliver.mockRejectedValueOnce(new Error('boom'));
    await expect(service.receive(signed(messageBody))).resolves.toEqual({
      status: 200,
      body: { ok: true },
    });
    expect(deliver).toHaveBeenCalledTimes(2);
  });

  it('acknowledges events it does not handle without a lookup', async () => {
    const { service, findMany } = setup([trigger('a')]);
    const edit = {
      ...messageBody,
      event: { ...messageBody.event, subtype: 'message_changed' },
    };
    await expect(service.receive(signed(edit))).resolves.toEqual({
      status: 200,
      body: { ok: true },
    });
    expect(findMany).not.toHaveBeenCalled();
  });
});

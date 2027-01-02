import 'reflect-metadata';
import { createHmac } from 'node:crypto';

class UnauthorizedException extends Error {}
class NotFoundException extends Error {}

jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  Logger: class {
    warn = jest.fn();
  },
  UnauthorizedException,
  NotFoundException,
}));

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../connections/connection-crypto.service', () => ({
  ConnectionCryptoService: class {},
}));
jest.mock('./hooks.service', () => ({ HooksService: class {} }));

import type { ConnectionCryptoService } from '../connections/connection-crypto.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { HooksService, WebhookRequest } from './hooks.service';
import { SlackEventsService } from './slack-events.service';

const APP = 'A0APP1';

function signed(body: unknown, secret: string): WebhookRequest {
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
  api_app_id: APP,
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
  api_app_id: APP,
  team_id: 'T1',
  event: {
    type: 'reaction_added',
    user: 'U2',
    reaction: 'ticket',
    item: { type: 'message', channel: 'C123', ts: '1700000000.000100' },
  },
};

interface ConnectionRow {
  id: string;
  credentialsEnc: Uint8Array;
  keyVersion: number;
  userId: string;
  appId: string;
  externalAccountId: string;
}

interface TriggerRow {
  id: string;
  workflowId: string;
  versionId: string;
  connectionId: string;
  appId: string;
  triggerKey: string;
  inputs: Record<string, unknown>;
}

function connection(id: string, signingSecret: string): ConnectionRow {
  return {
    id,
    credentialsEnc: Buffer.from(
      JSON.stringify({ accessToken: 'xoxb-1', signingSecret }),
    ),
    keyVersion: 1,
    userId: 'user-1',
    appId: 'slack',
    externalAccountId: 'team-1',
  };
}

function trigger(id: string, overrides: Partial<TriggerRow> = {}): TriggerRow {
  return {
    id,
    workflowId: `wf-${id}`,
    versionId: `v-${id}`,
    connectionId: 'conn-1',
    appId: 'slack',
    triggerKey: 'new_channel_message',
    inputs: { channel_id: 'C123' },
    ...overrides,
  };
}

function setup(connections: ConnectionRow[], triggers: TriggerRow[] = []) {
  const findConnections = jest.fn(async () => connections);
  const findTriggers = jest.fn(async () => triggers);
  const deliver = jest.fn(async () => 1);
  const prisma = {
    connection: { findMany: findConnections },
    workflowTrigger: { findMany: findTriggers },
  } as unknown as PrismaService;
  const crypto = {
    decrypt: (blob: Uint8Array) =>
      JSON.parse(Buffer.from(blob).toString()) as Record<string, unknown>,
    decryptForConnection: (_identity: unknown, blob: Uint8Array) =>
      JSON.parse(Buffer.from(blob).toString()) as Record<string, unknown>,
  } as unknown as ConnectionCryptoService;
  const hooks = { deliver } as unknown as HooksService;
  return {
    service: new SlackEventsService(prisma, crypto, hooks),
    findConnections,
    findTriggers,
    deliver,
  };
}

describe('SlackEventsService', () => {
  it('answers the url_verification challenge signed by a connection of that app', async () => {
    const { service, findConnections, findTriggers } = setup([
      connection('conn-1', 'secret-1'),
    ]);
    await expect(
      service.receive(
        APP,
        signed({ type: 'url_verification', challenge: 'abc' }, 'secret-1'),
      ),
    ).resolves.toEqual({ status: 200, body: { challenge: 'abc' } });
    expect(findConnections).toHaveBeenCalledWith({
      where: {
        appId: 'slack',
        status: 'active',
        externalAccountId: { startsWith: `${APP}:` },
      },
      select: {
        id: true,
        credentialsEnc: true,
        keyVersion: true,
        userId: true,
        appId: true,
        externalAccountId: true,
      },
    });
    expect(findTriggers).not.toHaveBeenCalled();
  });

  it('rejects a challenge no connection can verify', async () => {
    const { service } = setup([connection('conn-1', 'secret-1')]);
    await expect(
      service.receive(
        APP,
        signed({ type: 'url_verification', challenge: 'abc' }, 'other'),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an app id that is not a Slack app id', async () => {
    const { service, findConnections } = setup([]);
    await expect(
      service.receive('../x', signed(messageBody, 'secret-1')),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findConnections).not.toHaveBeenCalled();
  });

  it('rejects an event whose api_app_id differs from the URL', async () => {
    const { service, findConnections } = setup([
      connection('conn-1', 'secret-1'),
    ]);
    await expect(
      service.receive('A0OTHER', signed(messageBody, 'secret-1')),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findConnections).not.toHaveBeenCalled();
  });

  it('rejects an event with a bad signature before looking up triggers', async () => {
    const { service, findTriggers } = setup([connection('conn-1', 'secret-1')]);
    await expect(
      service.receive(APP, signed(messageBody, 'wrong')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findTriggers).not.toHaveBeenCalled();
  });

  it('delivers only to triggers on connections whose secret verified', async () => {
    const { service, findConnections, findTriggers, deliver } = setup(
      [connection('conn-1', 'secret-1'), connection('conn-2', 'secret-2')],
      [trigger('a'), trigger('b')],
    );
    await expect(
      service.receive(APP, signed(messageBody, 'secret-1')),
    ).resolves.toEqual({ status: 200, body: { ok: true } });
    expect(findConnections).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ externalAccountId: `${APP}:T1` }),
      }),
    );
    expect(findTriggers).toHaveBeenCalledWith({
      where: {
        appId: 'slack',
        triggerKey: 'new_channel_message',
        type: 'webhook',
        enabled: true,
        connectionId: { in: ['conn-1'] },
      },
    });
    expect(deliver).toHaveBeenCalledTimes(2);
    expect(deliver.mock.calls.map((call) => (call as unknown[])[2])).toEqual([
      expect.objectContaining({ workflowId: 'wf-a', body: messageBody }),
      expect.objectContaining({ workflowId: 'wf-b', body: messageBody }),
    ]);
  });

  it('skips triggers watching another channel and keeps any-channel triggers', async () => {
    const other = trigger('other', {
      triggerKey: 'reaction_added',
      inputs: { channel_id: 'C999', emoji: 'ticket' },
    });
    const any = trigger('any', {
      triggerKey: 'reaction_added',
      inputs: { emoji: 'ticket' },
    });
    const { service, findTriggers, deliver } = setup(
      [connection('conn-1', 'secret-1')],
      [other, any],
    );
    await service.receive(APP, signed(reactionBody, 'secret-1'));
    expect(findTriggers).toHaveBeenCalledWith({
      where: expect.objectContaining({ triggerKey: 'reaction_added' }),
    });
    expect(deliver).toHaveBeenCalledTimes(1);
    expect((deliver.mock.calls[0] as unknown[])[0]).toBe(any);
  });

  it('keeps delivering when one trigger fails', async () => {
    const { service, deliver } = setup(
      [connection('conn-1', 'secret-1')],
      [trigger('a'), trigger('b')],
    );
    deliver.mockRejectedValueOnce(new Error('boom'));
    await expect(
      service.receive(APP, signed(messageBody, 'secret-1')),
    ).resolves.toEqual({ status: 200, body: { ok: true } });
    expect(deliver).toHaveBeenCalledTimes(2);
  });

  it('acknowledges verified events it does not handle without a trigger lookup', async () => {
    const { service, findTriggers } = setup([connection('conn-1', 'secret-1')]);
    const edit = {
      ...messageBody,
      event: { ...messageBody.event, subtype: 'message_changed' },
    };
    await expect(
      service.receive(APP, signed(edit, 'secret-1')),
    ).resolves.toEqual({ status: 200, body: { ok: true } });
    expect(findTriggers).not.toHaveBeenCalled();
  });
});

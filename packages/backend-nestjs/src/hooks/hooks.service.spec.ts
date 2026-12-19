jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  NotFoundException: class NotFoundException extends Error {},
  UnauthorizedException: class UnauthorizedException extends Error {},
}));
jest.mock('../admin/access-policy', () => ({ AccessPolicy: class {} }));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../workflow/run-context', () => ({ RunContextService: class {} }));
jest.mock('../triggers/triggers.service', () => ({
  TriggersService: class {},
}));
jest.mock('../connections/connection-crypto.service', () => ({
  ConnectionCryptoService: class {},
}));

import { UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { AccessPolicy } from '../admin/access-policy';
import type { ConnectionCryptoService } from '../connections/connection-crypto.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { TriggersService } from '../triggers/triggers.service';
import type { RunContextService } from '../workflow/run-context';
import { HooksService } from './hooks.service';

const SECRET = 'a'.repeat(64);

function challengeRequest(secret: string) {
  const body = { challenge: 'challenge-value' };
  const rawBody = Buffer.from(JSON.stringify(body));
  const timestamp = new Date().toISOString();
  return {
    method: 'POST',
    headers: {
      'twitch-eventsub-message-id': 'message-1',
      'twitch-eventsub-message-timestamp': timestamp,
      'twitch-eventsub-message-signature': `sha256=${createHmac(
        'sha256',
        secret,
      )
        .update(`message-1${timestamp}`)
        .update(rawBody)
        .digest('hex')}`,
      'twitch-eventsub-message-type': 'webhook_callback_verification',
    },
    query: {},
    body,
    rawBody,
  };
}

function hooks() {
  const prisma = {
    workflowTrigger: {
      findUnique: jest.fn(async () => ({
        id: 'trigger-1',
        workflowId: 'wf-1',
        appId: 'twitch',
        connectionId: null,
        workflow: { userId: 'user-1' },
        triggerKey: 'stream_online',
        enabled: true,
        webhookSecretEnc: Buffer.from('encrypted'),
      })),
    },
  } as unknown as PrismaService;
  const crypto = {
    decrypt: () => ({ secret: SECRET }),
  } as unknown as ConnectionCryptoService;
  const access = { block: async () => null } as unknown as AccessPolicy;
  return new HooksService(
    access,
    prisma,
    {} as RunContextService,
    {} as TriggersService,
    crypto,
  );
}

describe('hooks handshake', () => {
  it('answers a signed challenge as plain text', async () => {
    await expect(
      hooks().receive('token', challengeRequest(SECRET)),
    ).resolves.toEqual({
      status: 200,
      body: 'challenge-value',
      contentType: 'text/plain',
    });
  });

  it('checks the signature before answering a challenge', async () => {
    await expect(
      hooks().receive('token', challengeRequest('b'.repeat(64))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

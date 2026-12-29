import 'reflect-metadata';

jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  NotFoundException: class extends Error {},
  BadRequestException: class BadRequestException extends Error {},
  ConflictException: class ConflictException extends Error {},
}));

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { CustomConnectorService } from './custom-connector.service';
import type { CustomConnectorSpec } from './custom-connector.types';

const spec: CustomConnectorSpec = {
  name: 'Acme CRM',
  auth: { type: 'none' },
  actions: [
    {
      key: 'ping',
      name: 'Ping',
      inputs: [],
      outputs: [{ key: 'id', label: 'Id', type: 'string' }],
      calls: [
        {
          method: 'GET',
          url: 'https://api.acme.test/ping',
          outputs: { id: '$.id' },
        },
      ],
    },
  ],
  triggers: [],
};

function makePrisma(ownerId = 'user-1') {
  const rows = [
    {
      id: 'connector-1',
      ownerId,
      name: spec.name,
      slug: 'acme',
      status: 'active',
      activeVersionId: 'version-1',
      activeVersion: { version: 1, spec },
    },
  ];
  return {
    customConnector: {
      findMany: jest.fn().mockResolvedValue(rows),
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; ownerId: string } }) =>
          rows.find(
            (row) => row.id === where.id && row.ownerId === where.ownerId,
          ) ?? null,
      ),
    },
  };
}

describe('CustomConnectorService', () => {
  it('registers active custom apps in the lookup after init', async () => {
    const service = new CustomConnectorService(makePrisma() as never);
    await service.onModuleInit();

    expect(service.lookup('custom_connector-1')?.id).toBe('custom_connector-1');
    expect(service.lookup('gmail')).toBeUndefined();
  });

  it('checks ownership before a custom app can be connected', async () => {
    const service = new CustomConnectorService(makePrisma() as never);
    await service.onModuleInit();

    expect(await service.owns('user-1', 'custom_connector-1')).toBe(true);
    expect(await service.owns('user-2', 'custom_connector-1')).toBe(false);
    expect(await service.owns('user-2', 'gmail')).toBe(true);
  });

  it('lists only the current user custom apps', async () => {
    const prisma = makePrisma();
    const service = new CustomConnectorService(prisma as never);
    await service.onModuleInit();

    const apps = await service.appsForUser('user-1');
    expect(apps).toHaveLength(1);
    expect(apps[0].actions.ping.key).toBe('ping');
    expect(prisma.customConnector.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ ownerId: 'user-1' }),
      }),
    );
  });

  it('rejects an invalid spec as a bad request', async () => {
    const prisma = makePrisma();
    const service = new CustomConnectorService(prisma as never);
    const invalid = { ...spec, actions: [], triggers: [] };

    await expect(
      service.create('user-1', { slug: 'acme', spec: invalid } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a slug the owner already uses as a conflict', async () => {
    const duplicate = new Prisma.PrismaClientKnownRequestError('duplicate', {
      code: 'P2002',
      clientVersion: 'test',
    });
    const prisma = {
      ...makePrisma(),
      $transaction: jest.fn().mockRejectedValue(duplicate),
    };
    const service = new CustomConnectorService(prisma as never);

    await expect(
      service.create('user-1', { slug: 'acme', spec } as never),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

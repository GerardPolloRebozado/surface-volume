import { NotFoundException } from '@nestjs/common';
import {
  DEFAULT_RUN_RETENTION_DAYS,
  GdprService,
  redactDefinition,
  retentionDays,
} from './gdpr.service';

describe('GDPR helpers', () => {
  it('redacts credential and secret fields at any depth', () => {
    const result = redactDefinition({
      trigger: {
        id: 't1',
        credentialId: 'connection-1',
        inputs: { token: 'abc', query: 'invoice' },
      },
      nodes: [
        {
          type: 'action',
          credentialId: 'connection-2',
          webhook: { url: 'https://example.com/hook', secret: 's' },
        },
      ],
    });

    expect(result).toEqual({
      trigger: { id: 't1', inputs: { query: 'invoice' } },
      nodes: [{ type: 'action' }],
    });
  });

  it('defaults retention to 90 days and rejects invalid values', () => {
    expect(retentionDays()).toBe(DEFAULT_RUN_RETENTION_DAYS);
    expect(retentionDays('14')).toBe(14);
    expect(retentionDays('0')).toBe(DEFAULT_RUN_RETENTION_DAYS);
    expect(retentionDays('nope')).toBe(DEFAULT_RUN_RETENTION_DAYS);
  });
});

describe('GdprService', () => {
  const originalKey = process.env.CONNECTION_KEY;

  beforeAll(() => {
    process.env.CONNECTION_KEY = 'test-key-for-hmac';
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.CONNECTION_KEY;
    else process.env.CONNECTION_KEY = originalKey;
  });

  it('throws when exporting an unknown user', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new GdprService(prisma as never);
    await expect(service.export('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('exports user data without credentials', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          email: 'user@example.com',
          username: 'user',
          displayName: null,
          locale: 'en',
          timezone: 'UTC',
          role: 'user',
          status: 'active',
          createdAt: new Date('2026-01-01T00:00:00Z'),
        }),
      },
      userIdentity: { findMany: jest.fn().mockResolvedValue([]) },
      connection: { findMany: jest.fn().mockResolvedValue([]) },
      workflowVersion: {
        findMany: jest.fn().mockResolvedValue([
          {
            version: 1,
            definition: {
              trigger: { id: 't1', credentialId: 'c1' },
              nodes: [],
              links: [],
            },
            workflow: { id: 'w1', name: 'Demo', status: 'off' },
          },
        ]),
      },
      workflowRun: { findMany: jest.fn().mockResolvedValue([]) },
      consent: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new GdprService(prisma as never);

    const result = await service.export('u1');

    expect(result.schemaVersion).toBe(1);
    expect(result.user.email).toBe('user@example.com');
    expect(result.workflows[0].definition.trigger).toEqual({ id: 't1' });
    expect(prisma.connection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.not.objectContaining({ credentialsEnc: true }),
      }),
    );
  });

  it('de-identifies records and destroys connections on erasure', async () => {
    const tx = {
      connection: {
        count: jest.fn().mockResolvedValue(2),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      workflow: {
        count: jest.fn().mockResolvedValue(3),
        updateMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      workflowRun: {
        count: jest.fn().mockResolvedValue(5),
        deleteMany: jest.fn().mockResolvedValue({ count: 5 }),
      },
      loginAttempt: { deleteMany: jest.fn().mockResolvedValue({ count: 6 }) },
      consent: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      dataRequest: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({}),
      },
      auditLog: {
        updateMany: jest.fn().mockResolvedValue({ count: 4 }),
        create: jest.fn().mockResolvedValue({}),
      },
      template: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      workflowVersion: {
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      user: { delete: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ email: 'User@Example.com' }),
      },
      $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    };
    const service = new GdprService(prisma as never);

    const result = await service.erase('u1');

    expect(result).toEqual({
      status: 'done',
      subjectHash: expect.any(String),
      connectionsDeleted: 2,
      workflowsDeleted: 3,
      runsDeleted: 5,
    });
    expect(tx.consent.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: { userId: null },
    });
    expect(tx.auditLog.updateMany).toHaveBeenCalledWith({
      where: { actorId: 'u1' },
      data: { actorId: null },
    });
    expect(tx.template.updateMany).toHaveBeenCalledWith({
      where: { authorId: 'u1' },
      data: { authorId: null, shareToken: null, visibility: 'private' },
    });
    expect(tx.connection.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
    });
    expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('prunes old runs and clears old event payloads', async () => {
    const prisma = {
      workflowRun: { deleteMany: jest.fn().mockResolvedValue({ count: 7 }) },
      triggerEvent: { updateMany: jest.fn().mockResolvedValue({ count: 3 }) },
    };
    const service = new GdprService(prisma as never);

    const result = await service.prune(new Date('2026-12-12T00:00:00Z'));

    expect(result.runsDeleted).toBe(7);
    expect(result.payloadsCleared).toBe(3);
    expect(prisma.workflowRun.deleteMany).toHaveBeenCalledWith({
      where: { queuedAt: { lt: new Date('2026-09-13T00:00:00Z') } },
    });
  });
});

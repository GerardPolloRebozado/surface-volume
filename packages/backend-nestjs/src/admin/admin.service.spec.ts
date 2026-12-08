import 'reflect-metadata';

jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  BadRequestException: class extends Error {},
  ConflictException: class extends Error {},
  NotFoundException: class extends Error {},
  Logger: class {
    warn() {}
  },
}));

jest.mock('@nestjs/mail', () => ({ Mailer: class {} }));

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../audit/audit.service', () => ({ AuditService: class {} }));

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AdminService } from './admin.service';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import { UserRole, UserStatus } from '../generated/prisma/client';

const actor = { id: 'admin-1' };

function makePrisma(overrides: {
  users?: Record<string, unknown>;
  adminsElsewhere?: number;
}) {
  const tx = {
    user: {
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    workflowTrigger: {
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    disabledApp: {
      upsert: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    connection: { update: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(overrides.users?.target ?? null),
      count: jest.fn().mockResolvedValue(overrides.adminsElsewhere ?? 1),
      update: tx.user.update,
      updateMany: tx.user.updateMany,
    },
    connection: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'conn-1',
        disabledByAdminAt: null,
      }),
      update: tx.connection.update,
    },
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    tx,
  };
  return prisma;
}

const audit = {
  record: jest.fn().mockResolvedValue({}),
} as unknown as AuditService;

const mailer = { send: jest.fn().mockResolvedValue({}) };

function service(prisma: ReturnType<typeof makePrisma>): AdminService {
  return new AdminService(
    prisma as unknown as PrismaService,
    audit,
    mailer as never,
  );
}

const activeUser = {
  id: 'user-1',
  email: 'user@example.com',
  role: UserRole.user,
  status: UserStatus.active,
  tokenVersion: 0,
};

describe('AdminService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('suspends a user, bumps tokenVersion, pauses only enabled triggers and audits the actor', async () => {
    const prisma = makePrisma({ users: { target: activeUser } });

    await service(prisma).suspendUser(actor, 'user-1', 'Spam in workflows');

    expect(prisma.tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        status: UserStatus.suspended,
        suspensionReason: 'Spam in workflows',
        tokenVersion: { increment: 1 },
      }),
    });
    expect(prisma.tx.workflowTrigger.updateMany).toHaveBeenCalledWith({
      where: { enabled: true, workflow: { userId: 'user-1' } },
      data: { enabled: false, nextRunAt: null, pausedBySuspension: true },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        action: 'admin.user.suspend',
        targetId: 'user-1',
      }),
      prisma.tx,
    );
  });

  it('reactivates only the triggers that suspension paused', async () => {
    const prisma = makePrisma({
      users: { target: { ...activeUser, status: UserStatus.suspended } },
    });

    await service(prisma).reactivateUser(actor, 'user-1');

    expect(prisma.tx.workflowTrigger.updateMany).toHaveBeenCalledWith({
      where: { pausedBySuspension: true, workflow: { userId: 'user-1' } },
      data: expect.objectContaining({
        enabled: true,
        pausedBySuspension: false,
      }),
    });
  });

  it('refuses to suspend the last active administrator', async () => {
    const prisma = makePrisma({
      users: { target: { ...activeUser, role: UserRole.admin } },
      adminsElsewhere: 0,
    });

    await expect(
      service(prisma).suspendUser(actor, 'user-1', 'Spam in workflows'),
    ).rejects.toThrow(ConflictException);
    expect(prisma.tx.user.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses to demote the last active administrator', async () => {
    const prisma = makePrisma({
      users: { target: { ...activeUser, role: UserRole.admin } },
      adminsElsewhere: 0,
    });

    await expect(
      service(prisma).setUserRole(actor, 'user-1', UserRole.user),
    ).rejects.toThrow(ConflictException);
  });

  it('allows demoting an administrator when another active administrator exists', async () => {
    const prisma = makePrisma({
      users: { target: { ...activeUser, role: UserRole.admin } },
      adminsElsewhere: 1,
    });

    await service(prisma).setUserRole(actor, 'user-1', UserRole.user);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'admin.user.demote' }),
      prisma.tx,
    );
  });

  it('rejects an unknown user', async () => {
    const prisma = makePrisma({});
    await expect(
      service(prisma).suspendUser(actor, 'missing', 'Spam in workflows'),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects disabling an app that is not in the catalogue', async () => {
    const prisma = makePrisma({});
    await expect(
      service(prisma).setAppDisabled(actor, 'no-such-app', true),
    ).rejects.toThrow(NotFoundException);
  });

  it('disables a catalogue app and audits it', async () => {
    const prisma = makePrisma({});
    await service(prisma).setAppDisabled(actor, 'mastodon', true);
    expect(prisma.tx.disabledApp.upsert).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.app.disable',
        targetId: 'mastodon',
      }),
      prisma.tx,
    );
  });
});

describe('AdminService self-action guards', () => {
  beforeEach(() => jest.clearAllMocks());

  it('refuses to suspend the administrator own account', async () => {
    const prisma = makePrisma({
      users: { target: { ...activeUser, role: UserRole.admin } },
    });
    await expect(
      service(prisma).suspendUser(
        { id: 'user-1' },
        'user-1',
        'Spam in workflows',
      ),
    ).rejects.toThrow(ConflictException);
    expect(prisma.tx.user.update).not.toHaveBeenCalled();
  });

  it('refuses to remove the administrator own admin role', async () => {
    const prisma = makePrisma({
      users: { target: { ...activeUser, role: UserRole.admin } },
    });
    await expect(
      service(prisma).setUserRole({ id: 'user-1' }, 'user-1', UserRole.user),
    ).rejects.toThrow(ConflictException);
  });
});

describe('AdminService.listUsers', () => {
  function listPrisma(total = 0, rows: unknown[] = []) {
    const findMany = jest.fn().mockResolvedValue(rows);
    const count = jest.fn().mockResolvedValue(total);
    const prisma = {
      user: { findMany, count },
      $transaction: jest.fn((operations: Promise<unknown>[]) =>
        Promise.all(operations),
      ),
    };
    return { prisma, findMany, count };
  }

  function listService(prisma: unknown): AdminService {
    return new AdminService(prisma as PrismaService, audit, mailer as never);
  }

  it('defaults to 25 rows from the start and counts the matches', async () => {
    const { prisma, findMany, count } = listPrisma(3);
    const page = await listService(prisma).listUsers({});
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 25 }),
    );
    expect(count).toHaveBeenCalled();
    expect(page).toEqual({ items: [], total: 3, limit: 25, offset: 0 });
  });

  it('searches email and username case-insensitively and escapes LIKE wildcards', async () => {
    const { prisma, findMany } = listPrisma();
    await listService(prisma).listUsers({ q: '  100%_real\\  ' });
    const where = findMany.mock.calls[0][0].where;
    expect(where.AND[0]).toEqual({
      OR: [
        { email: { contains: '100\\%\\_real\\\\', mode: 'insensitive' } },
        { username: { contains: '100\\%\\_real\\\\', mode: 'insensitive' } },
      ],
    });
  });

  it('filters by a known status and role', async () => {
    const { prisma, findMany } = listPrisma();
    await listService(prisma).listUsers({ status: 'suspended', role: 'admin' });
    const where = findMany.mock.calls[0][0].where;
    expect(where.AND[1]).toEqual({ status: 'suspended' });
    expect(where.AND[2]).toEqual({ role: 'admin' });
  });

  it('rejects an unknown status or role, and out-of-range paging', async () => {
    const svc = listService(listPrisma().prisma);
    await expect(svc.listUsers({ status: 'deleted-ish' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(svc.listUsers({ role: 'owner' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(svc.listUsers({ limit: '500' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(svc.listUsers({ offset: '-1' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('maps verification and counts into each row and never returns the password hash', async () => {
    const createdAt = new Date();
    const row = {
      id: 'user-1',
      email: 'a@example.com',
      username: 'ana',
      role: UserRole.user,
      status: UserStatus.active,
      emailVerifiedAt: new Date(),
      createdAt,
      _count: { workflows: 2, connections: 1 },
      passwordHash: 'secret',
    };
    const { prisma } = listPrisma(1, [row]);
    const page = await listService(prisma).listUsers({});
    expect(page.items[0]).toEqual({
      id: 'user-1',
      email: 'a@example.com',
      username: 'ana',
      role: UserRole.user,
      status: UserStatus.active,
      emailVerified: true,
      createdAt,
      workflowCount: 2,
      connectionCount: 1,
    });
    expect(JSON.stringify(page)).not.toContain('secret');
  });
});

describe('AdminService user responses', () => {
  beforeEach(() => jest.clearAllMocks());

  it('never returns the password hash or token version from a suspension', async () => {
    const prisma = makePrisma({ users: { target: activeUser } });
    prisma.tx.user.update.mockResolvedValue({
      ...activeUser,
      email: 'user@example.com',
      username: 'user',
      status: UserStatus.suspended,
      passwordHash: 'argon2-secret',
      createdAt: new Date(0),
    });

    const result = await service(prisma).suspendUser(
      actor,
      'user-1',
      'Spam in workflows',
    );

    expect(result).toEqual({
      id: 'user-1',
      email: 'user@example.com',
      username: 'user',
      role: UserRole.user,
      status: UserStatus.suspended,
      createdAt: new Date(0),
      notified: true,
    });
    expect(JSON.stringify(result)).not.toMatch(/argon2-secret|tokenVersion/);
  });
});

describe('AdminService suspension reason and notice', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires a non-empty reason', async () => {
    const prisma = makePrisma({ users: { target: activeUser } });
    await expect(
      service(prisma).suspendUser(actor, 'user-1', '   '),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service(prisma).suspendUser(actor, 'user-1', undefined),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.tx.user.update).not.toHaveBeenCalled();
  });

  it('rejects a reason longer than 500 characters', async () => {
    const prisma = makePrisma({ users: { target: activeUser } });
    await expect(
      service(prisma).suspendUser(actor, 'user-1', 'x'.repeat(501)),
    ).rejects.toThrow(BadRequestException);
  });

  it('emails the user the reason and reports the notice as sent', async () => {
    const prisma = makePrisma({ users: { target: activeUser } });
    const result = await service(prisma).suspendUser(
      actor,
      'user-1',
      '  Spam in workflows  ',
    );
    expect(mailer.send).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        to: 'user@example.com',
        data: { reason: 'Spam in workflows' },
      }),
    );
    expect(result.notified).toBe(true);
  });

  it('keeps the suspension when the email cannot be delivered', async () => {
    const prisma = makePrisma({ users: { target: activeUser } });
    mailer.send.mockRejectedValueOnce(new Error('smtp down'));
    const result = await service(prisma).suspendUser(
      actor,
      'user-1',
      'Spam in workflows',
    );
    expect(prisma.tx.user.update).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalled();
    expect(result.notified).toBe(false);
  });

  it('clears the stored reason on reactivation', async () => {
    const prisma = makePrisma({
      users: { target: { ...activeUser, status: UserStatus.suspended } },
    });
    await service(prisma).reactivateUser(actor, 'user-1');
    expect(prisma.tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        status: UserStatus.active,
        suspensionReason: null,
        suspendedAt: null,
      },
    });
  });
});

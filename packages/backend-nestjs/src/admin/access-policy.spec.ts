import 'reflect-metadata';

jest.mock('@nestjs/common', () => ({ Injectable: () => () => undefined }));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

import { AccessPolicy } from './access-policy';
import type { PrismaService } from '../prisma/prisma.service';

function makePrisma(state: {
  userStatus?: string;
  disabledApp?: boolean;
  connectionDisabled?: boolean;
}) {
  return {
    user: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          state.userStatus === undefined ? null : { status: state.userStatus },
        ),
    },
    disabledApp: {
      findUnique: jest
        .fn()
        .mockResolvedValue(state.disabledApp ? { appId: 'mastodon' } : null),
    },
    connection: {
      findUnique: jest.fn().mockResolvedValue({
        disabledByAdminAt: state.connectionDisabled ? new Date() : null,
      }),
    },
  };
}

function policy(state: Parameters<typeof makePrisma>[0]) {
  return new AccessPolicy(makePrisma(state) as unknown as PrismaService);
}

const subject = {
  userId: 'user-1',
  appId: 'mastodon',
  connectionId: 'conn-1',
};

describe('AccessPolicy', () => {
  it('allows an active user with an enabled app and connection', async () => {
    await expect(
      policy({ userStatus: 'active' }).block(subject),
    ).resolves.toBeNull();
  });

  it('blocks a suspended user first', async () => {
    const result = await policy({
      userStatus: 'suspended',
      disabledApp: true,
    }).block(subject);
    expect(result?.code).toBe('user_suspended');
  });

  it('blocks an administratively disabled app', async () => {
    const result = await policy({
      userStatus: 'active',
      disabledApp: true,
    }).block(subject);
    expect(result?.code).toBe('app_disabled');
  });

  it('blocks an administratively disabled connection', async () => {
    const result = await policy({
      userStatus: 'active',
      connectionDisabled: true,
    }).block(subject);
    expect(result?.code).toBe('connection_disabled');
  });

  it('never puts a credential or token in the block message', async () => {
    const result = await policy({
      userStatus: 'active',
      connectionDisabled: true,
    }).block(subject);
    expect(result?.message).not.toMatch(/token|secret|key|credential/i);
  });
});

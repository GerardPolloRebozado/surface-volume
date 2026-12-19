import 'reflect-metadata';

jest.mock('@nestjs/common', () => ({ Injectable: () => () => undefined }));
jest.mock('@nestjs/authentication', () => ({ JwtBearerProvider: class {} }));
jest.mock('../users/users.service', () => ({ UsersService: class {} }));

import { JwtAuth } from './jwt-auth.provider';
import type { UsersService } from '../users/users.service';

function makeProvider(user: { status: string } | null) {
  const users = {
    findById: jest.fn().mockResolvedValue(user),
  } as unknown as UsersService;
  const registry = { registerProvider: jest.fn() };
  return new JwtAuth(users, registry as never);
}

const claims = { sub: 'user-1', scope: 'access' } as never;

describe('JwtAuth.validate', () => {
  it('accepts an active user', async () => {
    await expect(
      makeProvider({ status: 'active' }).validate(claims),
    ).resolves.toEqual({
      status: 'active',
    });
  });

  it('rejects a suspended user even with a valid access token', async () => {
    await expect(
      makeProvider({ status: 'suspended' }).validate(claims),
    ).resolves.toBeNull();
  });

  it('rejects a token whose user no longer exists', async () => {
    await expect(makeProvider(null).validate(claims)).resolves.toBeNull();
  });

  it('rejects a refresh-scoped token', async () => {
    await expect(
      makeProvider({ status: 'active' }).validate({
        sub: 'user-1',
        scope: 'refresh',
      } as never),
    ).resolves.toBeNull();
  });
});

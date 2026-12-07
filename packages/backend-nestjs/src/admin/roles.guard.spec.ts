import 'reflect-metadata';

jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  ForbiddenException: class extends Error {},
}));

jest.mock('@nestjs/core', () => ({ Reflector: class {} }));

import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { UserRole } from '../generated/prisma/client';
import { RolesGuard } from './roles.guard';

function contextFor(user: { role: UserRole } | undefined): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue([UserRole.admin]),
  } as unknown as Reflector;
  const guard = new RolesGuard(reflector);

  it('refuses a normal user', () => {
    expect(() => guard.canActivate(contextFor({ role: UserRole.user }))).toThrow(
      ForbiddenException,
    );
  });

  it('refuses a request without a user', () => {
    expect(() => guard.canActivate(contextFor(undefined))).toThrow(
      ForbiddenException,
    );
  });

  it('allows an administrator', () => {
    expect(guard.canActivate(contextFor({ role: UserRole.admin }))).toBe(true);
  });

  it('allows requests on routes without a role requirement', () => {
    const open = new RolesGuard({
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    } as unknown as Reflector);
    expect(open.canActivate(contextFor({ role: UserRole.user }))).toBe(true);
  });
});

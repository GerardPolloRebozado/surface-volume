import { HttpStatus } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthRateLimitError } from './auth-rate-limit.service.js';

function response(): { setHeader: jest.Mock; cookie: jest.Mock } {
  return { setHeader: jest.fn(), cookie: jest.fn() };
}

describe('AuthController rate limiting', () => {
  const user = {
    id: 'u1',
    email: 'user@example.com',
    username: 'user',
    role: 'user',
    status: 'active',
    createdAt: new Date(),
    emailVerifiedAt: new Date(),
  };
  const credentials = {
    verify: jest.fn().mockResolvedValue(user),
    register: jest.fn().mockResolvedValue(user),
  };
  const tokens = {
    generateTokens: jest.fn().mockResolvedValue({
      accessToken: 'a',
      refreshToken: 'r',
    }),
  };
  const users = {};
  const email = { send: jest.fn().mockResolvedValue(undefined) };
  const rate = {
    check: jest.fn().mockResolvedValue(undefined),
    record: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new AuthController(
    credentials as never,
    tokens as never,
    users as never,
    email as never,
    rate as never,
  );

  beforeEach(() => {
    rate.check.mockResolvedValue(undefined);
    rate.record.mockResolvedValue(undefined);
    credentials.verify.mockResolvedValue(user);
  });

  it('returns 429 with Retry-After when the limit is hit', async () => {
    rate.check.mockRejectedValueOnce(new AuthRateLimitError(60, 10));
    const res = response();

    await expect(
      controller.signIn(
        { email: user.email, password: 'whatever' } as never,
        { ip: '10.0.0.1' } as never,
        res as never,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '60');
    expect(credentials.verify).not.toHaveBeenCalled();
  });

  it('records a successful sign-in and sets cookies', async () => {
    const res = response();

    const result = await controller.signIn(
      { email: user.email, password: 'long-enough-password-123' } as never,
      { ip: '10.0.0.1' } as never,
      res as never,
    );

    expect(result.accessToken).toBe('a');
    expect(res.cookie).toHaveBeenCalledTimes(2);
    expect(rate.record).toHaveBeenCalledWith(
      'sign_in',
      user.email,
      true,
      '10.0.0.1',
    );
    expect(email.send).not.toHaveBeenCalled();
  });

  it('sends a verification email during sign-up', async () => {
    const res = response();

    await controller.signUp(
      {
        username: 'user',
        email: user.email,
        password: 'long-enough-password-123',
      } as never,
      { ip: '10.0.0.1' } as never,
      res as never,
    );

    expect(credentials.register).toHaveBeenCalled();
    expect(email.send).toHaveBeenCalledWith(user);
  });
});

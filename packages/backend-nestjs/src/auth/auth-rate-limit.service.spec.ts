import { AuthRateLimitService } from './auth-rate-limit.service';

describe('AuthRateLimitService', () => {
  const original = {
    AUTH_RATE_LIMIT: process.env.AUTH_RATE_LIMIT,
    AUTH_RATE_WINDOW_SEC: process.env.AUTH_RATE_WINDOW_SEC,
  };

  beforeEach(() => {
    process.env.AUTH_RATE_LIMIT = '2';
    process.env.AUTH_RATE_WINDOW_SEC = '60';
  });

  afterAll(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('allows attempts under the limit', async () => {
    const count = jest.fn().mockResolvedValue(1);
    const service = new AuthRateLimitService({
      loginAttempt: { count },
      auditLog: { create: jest.fn() },
    } as never);

    await expect(
      service.check('sign_in', 'User@Example.com', '127.0.0.1'),
    ).resolves.toBeUndefined();
    expect(count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          identifier: 'sign_in:user@example.com',
          success: false,
        }),
      }),
    );
  });

  it('raises a retry signal and records the indicator at the limit', async () => {
    const create = jest.fn().mockResolvedValue({});
    const service = new AuthRateLimitService({
      loginAttempt: { count: jest.fn().mockResolvedValue(2) },
      auditLog: { create },
    } as never);

    await expect(
      service.check('sign_up', 'user@example.com', '10.0.0.1'),
    ).rejects.toMatchObject({ retryAfterSec: 60, limit: 2 });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'auth.rate_limited',
        ip: '10.0.0.1',
        metadata: { kind: 'sign_up', windowSec: 60, limit: 2 },
      }),
    });
  });

  it('records attempts without any password value', async () => {
    const create = jest.fn().mockResolvedValue({});
    const service = new AuthRateLimitService({
      loginAttempt: { create },
    } as never);

    await service.record(
      'sign_in',
      'user@example.com',
      false,
      '10.0.0.1',
      'rejected',
    );

    expect(create).toHaveBeenCalledWith({
      data: {
        identifier: 'sign_in:user@example.com',
        success: false,
        ip: '10.0.0.1',
        reason: 'rejected',
      },
    });
    expect(JSON.stringify(create.mock.calls)).not.toContain('password');
  });

  it('cleans up attempts older than a day', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 3 });
    const service = new AuthRateLimitService({
      loginAttempt: { deleteMany },
    } as never);

    await expect(service.prune()).resolves.toBe(3);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: expect.any(Date) } },
    });
  });
});

import { ServiceUnavailableException } from '@nestjs/common';
import { HealthCheckService } from '@nestjs/terminus';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports liveness without touching dependencies', () => {
    const controller = new HealthController(
      { check: jest.fn() } as unknown as HealthCheckService,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
    );

    expect(controller.liveness()).toEqual({ status: 'ok' });
  });

  it('checks database, redis, hook runner and auth providers separately', async () => {
    const database = {
      pingCheck: jest.fn().mockResolvedValue({ database: { status: 'up' } }),
    };
    const redis = {
      pingCheck: jest.fn().mockResolvedValue({ redis: { status: 'up' } }),
    };
    const worker = {
      pingCheck: jest
        .fn()
        .mockResolvedValue({ hook_runner: { status: 'up', workers: 1 } }),
    };
    const auth = {
      pingCheck: jest.fn().mockResolvedValue({
        auth_providers: {
          status: 'up',
          configured: 0,
          providers: [],
          googleOAuthConfigured: false,
        },
      }),
    };
    const health = {
      check: jest
        .fn()
        .mockImplementation(
          async (checks: Array<() => Promise<Record<string, unknown>>>) => ({
            status: 'ok',
            details: Object.assign(
              {},
              ...(await Promise.all(checks.map((check) => check()))),
            ),
          }),
        ),
    } as unknown as HealthCheckService;
    const controller = new HealthController(
      health,
      database as never,
      redis as never,
      worker as never,
      auth as never,
    );

    const result = await controller.readiness();

    expect(health.check).toHaveBeenCalledTimes(1);
    expect(database.pingCheck).toHaveBeenCalledTimes(1);
    expect(redis.pingCheck).toHaveBeenCalledTimes(1);
    expect(worker.pingCheck).toHaveBeenCalledTimes(1);
    expect(auth.pingCheck).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      status: 'ok',
      details: {
        database: { status: 'up' },
        redis: { status: 'up' },
        hook_runner: { status: 'up', workers: 1 },
        auth_providers: {
          status: 'up',
          configured: 0,
          providers: [],
          googleOAuthConfigured: false,
        },
      },
    });
  });

  it('propagates a failing dependency status', async () => {
    const health = {
      check: jest.fn().mockRejectedValue(
        new ServiceUnavailableException({
          status: 'error',
          error: { database: { status: 'down' } },
        }),
      ),
    } as unknown as HealthCheckService;
    const controller = new HealthController(
      health,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
    );

    await expect(controller.readiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});

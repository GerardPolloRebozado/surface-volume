import { ServiceUnavailableException } from '@nestjs/common';
import { HealthCheckService } from '@nestjs/terminus';
import { HealthController, livenessBody } from './health.controller';

describe('HealthController', () => {
  const previousSha = process.env.GIT_SHA;
  const previousVersion = process.env.GIT_VERSION;

  afterEach(() => {
    if (previousSha === undefined) delete process.env.GIT_SHA;
    else process.env.GIT_SHA = previousSha;
    if (previousVersion === undefined) delete process.env.GIT_VERSION;
    else process.env.GIT_VERSION = previousVersion;
  });

  it('reports the image commit and version', () => {
    process.env.GIT_SHA = 'abc1234';
    process.env.GIT_VERSION = 'v1.2.3';

    expect(livenessBody()).toEqual({
      status: 'ok',
      commit: 'abc1234',
      version: 'v1.2.3',
    });
  });

  it('reports unknown when the process was not stamped', () => {
    process.env.GIT_SHA = '   ';
    delete process.env.GIT_VERSION;

    expect(livenessBody()).toEqual({
      status: 'ok',
      commit: 'unknown',
      version: 'unknown',
    });
  });

  it('reports liveness without touching dependencies', () => {
    process.env.GIT_SHA = 'abc1234';
    process.env.GIT_VERSION = 'dev';
    const controller = new HealthController(
      { check: jest.fn() } as unknown as HealthCheckService,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
      { pingCheck: jest.fn() } as never,
    );

    expect(controller.liveness()).toEqual({
      status: 'ok',
      commit: 'abc1234',
      version: 'dev',
    });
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

import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { AuthProvidersHealthIndicator } from './auth-providers.health';
import { DatabaseHealthIndicator } from './database.health';
import { RedisHealthIndicator } from './redis.health';
import { WorkerHealthIndicator } from './worker.health';

export type LivenessBody = {
  status: 'ok';
  commit: string;
  version: string;
};

export function livenessBody(
  env: NodeJS.ProcessEnv = process.env,
): LivenessBody {
  const commit = env.GIT_SHA?.trim() || 'unknown';
  const version = env.GIT_VERSION?.trim() || 'unknown';
  return { status: 'ok', commit, version };
}

@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    private readonly redis: RedisHealthIndicator,
    private readonly worker: WorkerHealthIndicator,
    private readonly authProviders: AuthProvidersHealthIndicator,
  ) {}

  @Get()
  liveness(): LivenessBody {
    return livenessBody();
  }

  @Get('ready')
  @HealthCheck()
  readiness() {
    return this.health.check([
      () => this.database.pingCheck(),
      () => this.redis.pingCheck(),
      () => this.worker.pingCheck(),
      () => this.authProviders.pingCheck(),
    ]);
  }
}

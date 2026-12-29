import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { AuthProvidersHealthIndicator } from './auth-providers.health';
import { DatabaseHealthIndicator } from './database.health';
import { RedisHealthIndicator } from './redis.health';
import { WorkerHealthIndicator } from './worker.health';
import { LivenessDto, ReadinessDto } from './health.dto';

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
@ApiTags('Health')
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
  @ApiOperation({ summary: 'Liveness: the process is up' })
  @ApiOkResponse({ type: LivenessDto })
  liveness(): LivenessBody {
    return livenessBody();
  }

  @Get('ready')
  @HealthCheck({ swaggerDocumentation: false })
  @ApiOperation({
    summary: 'Readiness: database, Redis, worker and auth providers',
  })
  @ApiOkResponse({ type: ReadinessDto })
  @ApiServiceUnavailableResponse({ type: ReadinessDto })
  readiness() {
    return this.health.check([
      () => this.database.pingCheck(),
      () => this.redis.pingCheck(),
      () => this.worker.pingCheck(),
      () => this.authProviders.pingCheck(),
    ]);
  }
}

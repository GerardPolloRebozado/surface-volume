import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { PrismaService } from '../prisma/prisma.service';
import { RedisHealthIndicator } from './redis.health';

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
    private readonly prismaIndicator: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly redis: RedisHealthIndicator,
  ) {}

  @Get()
  liveness(): LivenessBody {
    return livenessBody();
  }

  @Get('ready')
  @HealthCheck()
  readiness() {
    return this.health.check([
      () => this.prismaIndicator.pingCheck('database', this.prisma),
      () => this.redis.pingCheck(),
    ]);
  }
}

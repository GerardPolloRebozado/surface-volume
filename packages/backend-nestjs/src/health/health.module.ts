import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { OidcProviderModule } from '../auth/oidc/oidc-provider.module';
import { PrismaService } from '../prisma/prisma.service';
import { QueueModule } from '../queue/queue.module';
import { AuthProvidersHealthIndicator } from './auth-providers.health';
import { DatabaseHealthIndicator } from './database.health';
import { HealthController } from './health.controller';
import { RedisHealthIndicator } from './redis.health';
import { WorkerHealthIndicator } from './worker.health';

@Module({
  imports: [TerminusModule, OidcProviderModule, QueueModule],
  controllers: [HealthController],
  providers: [
    PrismaService,
    DatabaseHealthIndicator,
    RedisHealthIndicator,
    WorkerHealthIndicator,
    AuthProvidersHealthIndicator,
  ],
})
export class HealthModule {}

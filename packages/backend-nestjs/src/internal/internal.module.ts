import { Module } from '@nestjs/common';
import { QueueModule } from '../queue/queue.module';
import { TriggersModule } from '../triggers/triggers.module';
import { UsersModule } from '../users/users.module';
import { WorkflowsModule } from '../workflow/workflows.module';
import { ConnectionsModule } from '../connections/connections.module';
import { InternalController } from './internal.controller';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';
import { AccessPolicyModule } from '../admin/access-policy.module';
import { InternalGuard } from './internal.guard';
import { StepRunnerService } from './step-runner.service';

@Module({
  imports: [
    WorkflowsModule,
    UsersModule,
    QueueModule,
    TriggersModule,
    ConnectionsModule,
    AccessPolicyModule,
  ],
  controllers: [InternalController, ReviewsController],
  providers: [InternalGuard, StepRunnerService, ReviewsService],
  exports: [InternalGuard],
})
export class InternalModule {}

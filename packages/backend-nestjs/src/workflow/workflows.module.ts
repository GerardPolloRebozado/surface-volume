import { Module } from '@nestjs/common';
import { QueueModule } from '../queue/queue.module';
import { UsersModule } from '../users/users.module';
import { AccessPolicyModule } from '../admin/access-policy.module';
import { ConnectionsModule } from '../connections/connections.module';
import { PlanEgressService } from '../connections/plan-egress';
import { CustomConnectorsModule } from '../custom-connectors/custom-connectors.module';
import { ScheduleService } from '../scheduler/schedule.service';
import { WorkflowService } from './workflow.service';
import { RunsService } from './runs.service';
import { RunContextService } from './run-context';
import { WebhookSubscriptionsService } from './webhook-subscriptions.service';
import { ExecutorService } from './executor.service';
import { RunsController } from './runs.controller';
import { WorkflowsController } from './workflows.controller';
import { WorkflowCrudService } from './workflow-crud.service';

@Module({
  imports: [
    QueueModule,
    UsersModule,
    ConnectionsModule,
    AccessPolicyModule,
    CustomConnectorsModule,
  ],
  controllers: [RunsController, WorkflowsController],
  providers: [
    ScheduleService,
    WorkflowService,
    RunsService,
    WorkflowCrudService,
    RunContextService,
    WebhookSubscriptionsService,
    {
      provide: ExecutorService,
      useFactory: (planEgress: PlanEgressService) =>
        new ExecutorService(planEgress),
      inject: [PlanEgressService],
    },
  ],
  exports: [
    RunsService,
    RunContextService,
    ExecutorService,
    WorkflowCrudService,
  ],
})
export class WorkflowsModule {}

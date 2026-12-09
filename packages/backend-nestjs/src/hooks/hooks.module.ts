import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { TriggersModule } from '../triggers/triggers.module';
import { UsersModule } from '../users/users.module';
import { WorkflowsModule } from '../workflow/workflows.module';
import { HooksController } from './hooks.controller';
import { AccessPolicyModule } from '../admin/access-policy.module';
import { HooksService } from './hooks.service';
import { SlackEventsService } from './slack-events.service';

@Module({
  imports: [
    ConnectionsModule,
    TriggersModule,
    UsersModule,
    WorkflowsModule,
    AccessPolicyModule,
  ],
  controllers: [HooksController],
  providers: [HooksService, SlackEventsService],
})
export class HooksModule {}

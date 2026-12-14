import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowsModule } from '../workflow/workflows.module';
import { TemplatesController } from './templates.controller';
import { TemplatesService } from './templates.service';

@Module({
  imports: [WorkflowsModule],
  controllers: [TemplatesController],
  providers: [TemplatesService, PrismaService],
})
export class TemplatesModule {}

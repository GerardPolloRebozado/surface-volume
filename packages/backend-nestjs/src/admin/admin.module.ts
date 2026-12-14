import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PrismaService } from '../prisma/prisma.service';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { RolesGuard } from './roles.guard';

@Module({
  imports: [AuditModule],
  controllers: [AdminController],
  providers: [AdminService, RolesGuard, PrismaService],
})
export class AdminModule {}

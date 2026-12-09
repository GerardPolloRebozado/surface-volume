import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccessPolicy } from './access-policy';

@Module({
  providers: [AccessPolicy, PrismaService],
  exports: [AccessPolicy],
})
export class AccessPolicyModule {}

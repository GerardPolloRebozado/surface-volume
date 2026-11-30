import { Module } from '@nestjs/common';
import { ConnectionCryptoService } from './connection-crypto.service';
import { ConnectionsService } from './connections.service';
import { ConnectionsController } from './connections.controller';
import { PlanEgressService } from './plan-egress';
import { PrismaService } from '../prisma/prisma.service';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [UsersModule],
  controllers: [ConnectionsController],
  providers: [
    ConnectionCryptoService,
    ConnectionsService,
    {
      provide: PlanEgressService,
      useFactory: (prisma: PrismaService) => new PlanEgressService(prisma),
      inject: [PrismaService],
    },
  ],
  exports: [ConnectionCryptoService, ConnectionsService, PlanEgressService],
})
export class ConnectionsModule {}

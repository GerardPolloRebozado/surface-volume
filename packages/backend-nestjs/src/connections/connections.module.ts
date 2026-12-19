import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ConnectionCryptoService } from './connection-crypto.service';
import { ConnectionsService } from './connections.service';
import { ConnectionsController } from './connections.controller';
import { OAuthConnectController } from './oauth-connect.controller';
import { OAuthConnectService } from './oauth-connect.service';
import { PlanEgressService } from './plan-egress';
import { PrismaService } from '../prisma/prisma.service';
import { CustomConnectorsModule } from '../custom-connectors/custom-connectors.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [UsersModule, CustomConnectorsModule, AuditModule],
  controllers: [ConnectionsController, OAuthConnectController],
  providers: [
    ConnectionCryptoService,
    ConnectionsService,
    OAuthConnectService,
    {
      provide: PlanEgressService,
      useFactory: (prisma: PrismaService) => new PlanEgressService(prisma),
      inject: [PrismaService],
    },
  ],
  exports: [ConnectionCryptoService, ConnectionsService, PlanEgressService],
})
export class ConnectionsModule {}

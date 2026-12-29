import { Module } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ConnectionsModule } from '../../connections/connections.module';
import { OidcProviderController } from './oidc-provider.controller';
import { OidcProviderService } from './oidc-provider.service';

@Module({
  imports: [ConnectionsModule],
  providers: [PrismaService, OidcProviderService],
  controllers: [OidcProviderController],
  exports: [OidcProviderService],
})
export class OidcProviderModule {}

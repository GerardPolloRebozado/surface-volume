import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersModule } from '../../users/users.module';
import { UsersService } from '../../users/users.service';
import { ConnectionsModule } from '../../connections/connections.module';
import { ConnectionCryptoService } from '../../connections/connection-crypto.service';
import { AuthModule } from '../auth.module';
import { TokenService } from '../token.service';
import { PrismaService } from '../../prisma/prisma.service';
import { OidcController } from './oidc.controller';
import { OidcService } from './oidc.service';
import { OidcClient, OIDC_FETCH } from './oidc.client';
import { OidcProviderModule } from './oidc-provider.module';
import { OidcProviderService } from './oidc-provider.service';

@Module({
  imports: [UsersModule, ConnectionsModule, AuthModule, OidcProviderModule],
  controllers: [OidcController],
  providers: [
    PrismaService,
    OidcProviderService,
    OidcClient,
    { provide: OIDC_FETCH, useValue: fetch },
    {
      provide: OidcService,
      useFactory: (
        prisma: PrismaService,
        providerService: OidcProviderService,
        client: OidcClient,
        crypto: ConnectionCryptoService,
        tokens: TokenService,
        users: UsersService,
        config: ConfigService,
      ) =>
        new OidcService(
          prisma,
          providerService,
          client,
          crypto,
          tokens,
          users,
          config.get<string>(
            'JWT_SECRET',
            'a-very-secret-key-at-least-32-bytes-long-for-jwt-signing!',
          ),
        ),
      inject: [
        PrismaService,
        OidcProviderService,
        OidcClient,
        ConnectionCryptoService,
        TokenService,
        UsersService,
        ConfigService,
      ],
    },
  ],
  exports: [OidcService],
})
export class OidcModule {}

import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { CustomConnectorController } from './custom-connector.controller';
import { CustomConnectorService } from './custom-connector.service';

@Module({
  imports: [UsersModule],
  controllers: [CustomConnectorController],
  providers: [CustomConnectorService],
  exports: [CustomConnectorService],
})
export class CustomConnectorsModule {}

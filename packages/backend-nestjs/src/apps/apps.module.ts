import { Module } from '@nestjs/common';
import { CustomConnectorsModule } from '../custom-connectors/custom-connectors.module';
import { AppsController } from './apps.controller';

@Module({
  imports: [CustomConnectorsModule],
  controllers: [AppsController],
})
export class AppsModule {}

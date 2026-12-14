import { Module } from '@nestjs/common';
import { CustomConnectorsModule } from '../custom-connectors/custom-connectors.module';
import { AboutController } from './about.controller';
import { AppsController } from './apps.controller';

@Module({
  imports: [CustomConnectorsModule],
  controllers: [AppsController, AboutController],
})
export class AppsModule {}

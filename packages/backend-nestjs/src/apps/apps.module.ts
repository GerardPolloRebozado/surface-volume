import { Module } from '@nestjs/common';
import { CustomConnectorsModule } from '../custom-connectors/custom-connectors.module';
import { AboutController } from './about.controller';
import { PrismaService } from '../prisma/prisma.service';
import { AppsController } from './apps.controller';

@Module({
  imports: [CustomConnectorsModule],
  controllers: [AppsController, AboutController],
  providers: [PrismaService],
})
export class AppsModule {}

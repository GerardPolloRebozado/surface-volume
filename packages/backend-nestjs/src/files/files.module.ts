import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FileStorage } from './file-storage';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';

@Module({
  controllers: [FilesController],
  providers: [PrismaService, FileStorage, FilesService],
  exports: [FilesService],
})
export class FilesModule {}

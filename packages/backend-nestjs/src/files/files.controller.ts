import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { FilesService } from './files.service';
import { CreateFileDto, FileResponseDto } from './files.dto';

@ApiTags('files')
@ApiAuthenticated()
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @ApiOperation({ summary: 'Upload a media file for a workflow or AI node' })
  @ApiCreatedResponse({ type: FileResponseDto })
  async create(
    @CurrentUser() user: { id: string },
    @Body() body: CreateFileDto,
  ): Promise<FileResponseDto> {
    return this.files.create(user.id, body);
  }

  @Get()
  @ApiOperation({ summary: 'List the current user files' })
  @ApiOkResponse({ type: [FileResponseDto] })
  async list(
    @CurrentUser() user: { id: string },
    @Query('purpose') purpose?: string,
  ): Promise<FileResponseDto[]> {
    return this.files.list(user.id, purpose);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one file metadata record' })
  @ApiOkResponse({ type: FileResponseDto })
  async get(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<FileResponseDto> {
    return this.files.get(user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a file and its stored bytes' })
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<void> {
    return this.files.remove(user.id, id);
  }
}

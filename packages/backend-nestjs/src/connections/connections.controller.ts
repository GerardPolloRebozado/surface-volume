import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiInvalidRequest } from '../common/api-invalid-request.decorator';
import { ConnectionsService } from './connections.service';
import {
  ConnectionResourceDto,
  ConnectionTestDto,
  CreateConnectionDto,
} from './connections.dto';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { ErrorResponseDto } from '../common/error-response.dto';

@ApiTags('connections')
@ApiAuthenticated()
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List the current user connections' })
  @ApiOkResponse({ type: [ConnectionResourceDto] })
  async list(
    @CurrentUser() user: { id: string },
  ): Promise<ConnectionResourceDto[]> {
    return this.connections.list(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Connect an app with credentials' })
  @ApiCreatedResponse({ type: ConnectionResourceDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto })
  @ApiInvalidRequest()
  async create(
    @CurrentUser() user: { id: string },
    @Body() body: CreateConnectionDto,
  ): Promise<ConnectionResourceDto> {
    return this.connections.create(user.id, body);
  }

  @Post(':id/test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Re-check a connection against its provider' })
  @ApiOkResponse({ type: ConnectionTestDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async test(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<ConnectionTestDto> {
    return this.connections.test(user.id, id);
  }

  @Delete(':id/credentials')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete saved credentials for a connection' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async remove(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<void> {
    await this.connections.remove(user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Disconnect an app and disable its workflows' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async revoke(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<void> {
    await this.connections.revoke(user.id, id);
  }
}

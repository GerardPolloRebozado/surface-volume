import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiAuthenticated } from '../../common/api-authenticated.decorator.js';
import { ErrorResponseDto } from '../../common/error-response.dto.js';
import { UserRole } from '../../generated/prisma/client.js';
import { Roles } from '../../admin/admin.roles.js';
import { RolesGuard } from '../../admin/roles.guard.js';
import { OidcProviderService } from './oidc-provider.service.js';
import {
  CreateOidcProviderDto,
  OidcProviderDto,
  UpdateOidcProviderDto,
} from './oidc-provider.dto.js';
import type { OidcProviderRecord } from './oidc-provider.service.js';

function toDto(record: OidcProviderRecord): OidcProviderDto {
  return {
    id: record.id,
    name: record.name,
    issuer: record.issuer,
    clientId: record.clientId,
    hasClientSecret: Boolean(record.clientSecret),
    scopes: record.scopes,
    enabled: record.enabled,
    createdAt: record.createdAt ?? null,
    updatedAt: record.updatedAt ?? null,
  };
}

@ApiTags('auth')
@ApiAuthenticated()
@ApiForbiddenResponse({
  description: 'Administrator role required',
  type: ErrorResponseDto,
})
@UseGuards(RolesGuard)
@Roles(UserRole.admin)
@Controller('auth/oidc/providers')
export class OidcProviderController {
  constructor(private readonly service: OidcProviderService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Get an OIDC provider by id' })
  @ApiOkResponse({ type: OidcProviderDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async get(@Param('id') id: string): Promise<OidcProviderDto> {
    const provider = await this.service.findById(id);
    if (!provider) throw new NotFoundException('OIDC provider not found');
    return toDto(provider);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a new OIDC provider' })
  @ApiCreatedResponse({ type: OidcProviderDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async create(@Body() body: CreateOidcProviderDto): Promise<OidcProviderDto> {
    const provider = await this.service.create({
      name: body.name,
      issuer: body.issuer,
      clientId: body.clientId,
      clientSecret: body.clientSecret,
      scopes: body.scopes,
      enabled: body.enabled,
    });
    return toDto(provider);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update an OIDC provider' })
  @ApiOkResponse({ type: OidcProviderDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateOidcProviderDto,
  ): Promise<OidcProviderDto> {
    const provider = await this.service.update(id, {
      name: body.name,
      issuer: body.issuer,
      clientId: body.clientId,
      clientSecret: body.clientSecret,
      scopes: body.scopes,
      enabled: body.enabled,
    });
    return toDto(provider);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an OIDC provider' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async delete(@Param('id') id: string): Promise<void> {
    await this.service.delete(id);
  }
}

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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OidcProviderService } from './oidc-provider.service.js';
import {
  CreateOidcProviderDto,
  OidcProviderDto,
  OidcProvidersListResponseDto,
  UpdateOidcProviderDto,
} from './oidc-provider.dto.js';
import type { OidcProviderRecord } from './oidc-provider.service.js';

function toDto(record: OidcProviderRecord): OidcProviderDto {
  return {
    id: record.id,
    name: record.name,
    issuer: record.issuer,
    clientId: record.clientId,
    clientSecret: record.clientSecret,
    scopes: record.scopes,
    enabled: record.enabled,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

@ApiTags('auth')
@Controller('auth/oidc/providers')
export class OidcProviderController {
  constructor(private readonly service: OidcProviderService) {}

  @Get()
  @ApiOperation({ summary: 'List all configured OIDC providers' })
  async list(): Promise<OidcProvidersListResponseDto> {
    const providers = await this.service.findAll();
    return { providers: providers.map(toDto) };
  }

  @Get(':id')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get an OIDC provider by id' })
  async get(@Param('id') id: string): Promise<OidcProviderDto> {
    const provider = await this.service.findById(id);
    if (!provider) throw new NotFoundException('OIDC provider not found');
    return toDto(provider);
  }

  @Post()
  @HttpCode(201)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Create a new OIDC provider' })
  async create(
    @Body() body: CreateOidcProviderDto,
  ): Promise<OidcProviderDto> {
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
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update an OIDC provider' })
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
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Delete an OIDC provider' })
  async delete(@Param('id') id: string): Promise<void> {
    await this.service.delete(id);
  }
}

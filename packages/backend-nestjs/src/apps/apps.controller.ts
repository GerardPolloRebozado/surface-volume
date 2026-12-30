import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { apps, findAction } from './index';
import {
  AppCatalogueDto,
  PreviewActionDto,
  PreviewActionResponseDto,
} from './apps.dto';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { ErrorResponseDto } from '../common/error-response.dto';
import type { KeyValueStore } from '../workflow';
import { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import { toAppCatalogueDto } from './apps.catalogue';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('apps')
@ApiAuthenticated()
@Controller('apps')
export class AppsController {
  constructor(
    private readonly custom: CustomConnectorService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List installed and user-defined app definitions',
  })
  @ApiOkResponse({ type: [AppCatalogueDto] })
  async list(@CurrentUser() user: { id: string }): Promise<AppCatalogueDto[]> {
    const custom = await this.custom.appsForUser(user.id);
    const disabled = new Set(
      (await this.prisma.disabledApp.findMany({ select: { appId: true } })).map(
        (row) => row.appId,
      ),
    );
    return [...apps, ...custom]
      .filter((app) => !disabled.has(app.id))
      .map(toAppCatalogueDto);
  }

  @Post(':appId/actions/:actionKey/preview')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Show the request an action would send, without sending it',
  })
  @ApiOkResponse({ type: PreviewActionResponseDto })
  @ApiBadRequestResponse({
    description: 'The inputs cannot form a request',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'The action has no preview',
    type: ErrorResponseDto,
  })
  async preview(
    @Param('appId') appId: string,
    @Param('actionKey') actionKey: string,
    @Body() body: PreviewActionDto,
  ): Promise<PreviewActionResponseDto> {
    const action = findAction(appId, actionKey);
    const disabled = await this.prisma.disabledApp.findFirst({
      where: { appId },
      select: { appId: true },
    });
    if (!action?.preview || disabled) {
      throw new NotFoundException('This action has no preview');
    }
    try {
      const request = await action.preview({
        inputs: body.inputs ?? {},
        store: unusedStore,
      });
      return { request: request as Record<string, unknown> };
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }
}

const unusedStore: KeyValueStore = {
  get: () => Promise.resolve(undefined),
  set: () => Promise.resolve(),
  delete: () => Promise.resolve(),
};

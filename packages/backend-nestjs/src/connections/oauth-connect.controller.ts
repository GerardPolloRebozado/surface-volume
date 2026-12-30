import {
  Controller,
  Get,
  Query,
  Res,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Public } from '@nestjs/authentication';
import {
  ApiFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { ErrorResponseDto } from '../common/error-response.dto';
import { OAuthAuthorizeResponseDto } from './oauth-connect.dto';
import {
  OAuthConnectService,
  type OAuthClientKind,
} from './oauth-connect.service';

@ApiTags('connections')
@Controller('connections/oauth')
export class OAuthConnectController {
  constructor(private readonly oauth: OAuthConnectService) {}

  @Get('authorize')
  @ApiOperation({
    summary:
      'Start an OAuth connect flow and return the provider authorize URL',
  })
  @ApiQuery({ name: 'appId', type: String })
  @ApiQuery({ name: 'client', required: false, enum: ['web', 'mobile'] })
  @ApiOkResponse({ type: OAuthAuthorizeResponseDto })
  @ApiUnprocessableEntityResponse({
    description: 'Missing appId or unknown client',
    type: ErrorResponseDto,
  })
  @ApiAuthenticated()
  async authorize(
    @CurrentUser() user: { id: string },
    @Query() query: Record<string, unknown>,
  ): Promise<OAuthAuthorizeResponseDto> {
    const appId = queryValue(query.appId);
    if (!appId) throw new UnprocessableEntityException('appId is required');
    const client = queryValue(query.client) ?? 'web';
    if (client !== 'web' && client !== 'mobile') {
      throw new UnprocessableEntityException('client must be web or mobile');
    }
    return this.oauth.authorize(user.id, appId, client as OAuthClientKind);
  }

  @Public()
  @Get('callback')
  @ApiOperation({
    summary: 'OAuth provider callback; stores the connection and redirects',
  })
  @ApiQuery({ name: 'code', required: false, type: String })
  @ApiQuery({ name: 'state', required: false, type: String })
  @ApiQuery({ name: 'error', required: false, type: String })
  @ApiFoundResponse({
    description: 'Redirects to the client with the outcome of the flow',
  })
  async callback(
    @Query() query: Record<string, unknown>,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    const result = await this.oauth.callback({
      code: queryValue(query.code),
      state: queryValue(query.state),
      error: queryValue(query.error),
    });
    res.redirect(302, result.location);
  }
}

function queryValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value;
  if (
    Array.isArray(value) &&
    typeof value[0] === 'string' &&
    value[0].length > 0
  ) {
    return value[0];
  }
  return undefined;
}

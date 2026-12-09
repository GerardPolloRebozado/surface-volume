import {
  HttpException,
  BadGatewayException,
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Public } from '@nestjs/authentication';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { User } from '../../generated/prisma/client.js';
import { OidcService, type OidcLoginResult } from './oidc.service.js';
import {
  OidcBadRequestError,
  OidcLinkRequiredError,
  OidcNotFoundError,
  OidcUnauthorizedError,
} from './oidc.errors.js';
import {
  OidcAuthorizeQueryDto,
  OidcAuthorizeResponseDto,
  OidcCallbackDto,
  OidcCallbackQueryDto,
  OidcCallbackResponseDto,
  OidcIdentitiesResponseDto,
  OidcLinkDto,
  OidcLinkResponseDto,
  OidcLinkRequiredResponseDto,
  OidcProvidersResponseDto,
  OidcUnlinkResponseDto,
} from './oidc.dto.js';

const WEB_URL = (process.env.WEB_URL ?? 'http://localhost:4321').replace(
  /\/$/,
  '',
);

@ApiTags('auth')
@Controller('auth/oidc')
export class OidcController {
  constructor(private readonly oidc: OidcService) {}

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'List configured OIDC identity providers' })
  @ApiOkResponse({ type: OidcProvidersResponseDto })
  async providers(): Promise<OidcProvidersResponseDto> {
    const providers = await this.oidc.providers();
    return {
      providers: providers.map((p) => ({
        id: p.id,
        name: p.name,
        iconUrl: p.iconUrl ?? null,
      })),
    };
  }

  @Public()
  @Get('authorize')
  @ApiOperation({
    summary: 'Create an OIDC login state and return the authorize URL',
  })
  @ApiOkResponse({ type: OidcAuthorizeResponseDto })
  async authorize(
    @Query() query: OidcAuthorizeQueryDto,
  ): Promise<OidcAuthorizeResponseDto> {
    if (typeof query.redirectUri !== 'string' || !query.redirectUri) {
      throw new ConflictException('redirectUri is required');
    }
    const mobile =
      (query as OidcAuthorizeQueryDto & { mobile?: string }).mobile === '1';
    return this.handle(() =>
      this.oidc.authorize(query.provider, query.redirectUri, mobile),
    );
  }

  @Public()
  @Get('callback')
  @ApiOperation({
    summary: 'Browser OIDC callback; sets cookies and redirects to the web app',
  })
  @ApiQuery({ name: 'code', type: String })
  @ApiQuery({ name: 'state', type: String })
  @ApiOkResponse({ description: 'Redirect to the configured post-login URL' })
  @ApiUnauthorizedResponse({
    description: 'Invalid, replayed or expired state',
  })
  async browserCallback(
    @Query() query: OidcCallbackQueryDto,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    if (await this.oidc.isMobileState(query.state)) {
      const target =
        `surfacevolume://auth/callback?code=${encodeURIComponent(query.code)}` +
        `&state=${encodeURIComponent(query.state)}`;
      res.redirect(302, target);
      return;
    }
    let result: OidcLoginResult;
    try {
      result = await this.complete(query.code, query.state);
    } catch (error) {
      if (error instanceof HttpException) {
        res.redirect(
          303,
          `${WEB_URL}/signin?error=${encodeURIComponent(error.message)}`,
        );
        return;
      }
      throw error;
    }
    if (result.kind === 'link_required') {
      res.redirect(303, `${WEB_URL}/signin?oidcLink=${result.linkToken}`);
      return;
    }
    if (result.kind === 'success') {
      this.setAuthCookies(
        res,
        result.tokens.accessToken,
        result.tokens.refreshToken,
      );
    }
    res.redirect(303, `${WEB_URL}/workflows`);
  }

  @Public()
  @Post('callback')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Native-client OIDC callback; returns JWT tokens in the body',
  })
  @ApiOkResponse({ type: OidcCallbackResponseDto })
  @ApiConflictResponse({
    description: 'An existing local account must confirm the identity link',
    type: OidcLinkRequiredResponseDto,
  })
  async nativeCallback(
    @Body() body: OidcCallbackDto,
  ): Promise<OidcCallbackResponseDto> {
    if (
      typeof body.code !== 'string' ||
      typeof body.state !== 'string' ||
      typeof body.redirectUri !== 'string'
    ) {
      throw new ConflictException('code, state and redirectUri are required');
    }
    let result: OidcLoginResult;
    try {
      result = await this.complete(body.code, body.state, body.redirectUri);
    } catch (error) {
      if (error instanceof OidcLinkRequiredError) {
        throw new ConflictException({
          code: 'LINK_REQUIRED',
          linkToken: error.linkToken,
          email: error.email,
        });
      }
      throw error;
    }
    if (result.kind === 'link_required') {
      throw new ConflictException({
        code: 'LINK_REQUIRED',
        linkToken: result.linkToken,
        email: result.email,
      });
    }
    return {
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken,
      user: {
        id: result.user.id,
        email: result.user.email,
        username: result.user.username,
        status: result.user.status,
      },
    };
  }

  @Post('link')
  @HttpCode(200)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Link a pending OIDC identity to the signed-in local account',
  })
  @ApiOkResponse({ type: OidcLinkResponseDto })
  @ApiUnauthorizedResponse({ description: 'Invalid link token or no session' })
  async link(
    @CurrentUser() user: User,
    @Body() body: OidcLinkDto,
  ): Promise<OidcLinkResponseDto> {
    if (typeof body.linkToken !== 'string' || !body.linkToken) {
      throw new UnauthorizedException('linkToken is required');
    }
    const { provider } = await this.handle(() =>
      this.oidc.link(user.id, body.linkToken),
    );
    return { provider, linked: true };
  }

  @Get('identities')
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'List the external identities linked to the current user',
  })
  @ApiOkResponse({ type: OidcIdentitiesResponseDto })
  async identities(
    @CurrentUser() user: User,
  ): Promise<OidcIdentitiesResponseDto> {
    return {
      identities: await this.handle(() => this.oidc.identities(user.id)),
    };
  }

  @Delete('identities/:provider')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Unlink an external identity' })
  @ApiOkResponse({ type: OidcUnlinkResponseDto })
  async unlink(
    @CurrentUser() user: User,
    @Param('provider') provider: string,
  ): Promise<OidcUnlinkResponseDto> {
    return this.handle(() => this.oidc.unlink(user.id, provider));
  }

  private complete(
    code: string,
    state: string,
    redirectUri?: string,
  ): Promise<OidcLoginResult> {
    return this.handle(() => this.oidc.callback(code, state, redirectUri));
  }

  private async handle<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof OidcLinkRequiredError) throw error;
      this.mapError(error);
      throw error;
    }
  }

  private mapError(error: unknown): void {
    if (error instanceof OidcBadRequestError) {
      throw new BadRequestException(error.message);
    }
    if (error instanceof OidcUnauthorizedError) {
      throw new UnauthorizedException(error.message);
    }
    if (error instanceof OidcNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof Error) {
      console.error('OIDC request failed:', error.message, error.stack);
      throw new BadGatewayException('OIDC provider is unavailable');
    }
  }

  private setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
  ): void {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie('access_token', accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000,
      path: '/',
    });
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }
}

import { Public } from '@nestjs/authentication';
import { Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiExtraModels,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/error-response.dto';
import { HooksService, type WebhookRequest } from './hooks.service';
import { SlackEventAckDto, WebhookAckDto } from './hooks.dto';
import { SlackEventsService } from './slack-events.service';

const WEBHOOK_ANSWER = {
  description:
    'Event accepted, or the answer a provider handshake expects (for example an echoed challenge)',
  schema: {
    oneOf: [
      { $ref: getSchemaPath(WebhookAckDto) },
      { type: 'object', additionalProperties: true },
      { type: 'string' },
    ],
  },
};

const UNKNOWN_HOOK = {
  description: 'No enabled webhook trigger has this token',
  type: ErrorResponseDto,
};

const BAD_SIGNATURE = {
  description: 'The provider signature does not verify',
  type: ErrorResponseDto,
};

@Public()
@ApiTags('Hooks')
@ApiExtraModels(WebhookAckDto)
@Controller('hooks')
export class HooksController {
  constructor(
    private readonly hooks: HooksService,
    private readonly slack: SlackEventsService,
  ) {}

  @Post('slack/:appId')
  @ApiOperation({ summary: 'Receive a Slack Events API delivery' })
  @ApiOkResponse({ type: SlackEventAckDto })
  @ApiUnauthorizedResponse(BAD_SIGNATURE)
  @ApiNotFoundResponse({
    description: 'Unknown Slack app id',
    type: ErrorResponseDto,
  })
  async slackEvents(
    @Param('appId') appId: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const result = await this.slack.receive(
      appId,
      this.toWebhookRequest(request),
    );
    response.status(result.status).json(result.body);
  }

  @Get(':token')
  @ApiOperation({ summary: 'Answer a provider webhook verification request' })
  @ApiOkResponse(WEBHOOK_ANSWER)
  @ApiUnauthorizedResponse(BAD_SIGNATURE)
  @ApiNotFoundResponse(UNKNOWN_HOOK)
  async handshake(
    @Param('token') token: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    await this.respond(token, request, response);
  }

  @Post(':token')
  @ApiOperation({ summary: 'Receive a provider webhook delivery' })
  @ApiOkResponse(WEBHOOK_ANSWER)
  @ApiUnauthorizedResponse(BAD_SIGNATURE)
  @ApiNotFoundResponse(UNKNOWN_HOOK)
  async receive(
    @Param('token') token: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    await this.respond(token, request, response);
  }

  private async respond(token: string, request: Request, response: Response) {
    const handshake = await this.hooks.receive(
      token,
      this.toWebhookRequest(request),
    );

    if (handshake) {
      if (handshake.contentType) response.type(handshake.contentType);
      response.status(handshake.status).send(handshake.body);
      return;
    }

    response.status(200).json({ ok: true });
  }

  private toWebhookRequest(request: Request): WebhookRequest {
    return {
      method: request.method,
      headers: request.headers as Record<string, string>,
      query: request.query as Record<string, string>,
      body: request.body,
      rawBody: (request as Request & { rawBody?: Buffer }).rawBody,
    };
  }
}

import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { findTrigger } from '../apps';
import { readSigningSecret, slackAccountId } from '../apps/slack/slack.client';
import {
  eventAppId,
  eventTeamId,
  routeAccepts,
  slackEventRoute,
} from '../apps/slack/slack.parse';
import { verifySlackSignature } from '../apps/slack/slack.signature';
import { ConnectionCryptoService } from '../connections/connection-crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { withSpan } from '../telemetry/tracing';
import type {
  IncomingWebhook,
  WebhookTrigger,
} from '../workflow/triggers.types';
import { HooksService, type WebhookRequest } from './hooks.service';

export const SLACK_APP_ID = 'slack';
const SLACK_APP_ID_PATTERN = /^A[A-Z0-9]{2,31}$/;

export interface SlackDispatchResult {
  status: number;
  body: unknown;
}

const OK: SlackDispatchResult = { status: 200, body: { ok: true } };

function challengeOf(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const envelope = body as Record<string, unknown>;
  return envelope.type === 'url_verification' &&
    typeof envelope.challenge === 'string'
    ? envelope.challenge
    : undefined;
}

@Injectable()
export class SlackEventsService {
  private readonly logger = new Logger(SlackEventsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: ConnectionCryptoService,
    private readonly hooks: HooksService,
  ) {}

  async receive(
    slackAppId: string,
    request: WebhookRequest,
  ): Promise<SlackDispatchResult> {
    return withSpan(
      'SlackEventsService.receive',
      { 'http.request.method': request.method },
      () => this.receiveInner(slackAppId, request),
    );
  }

  private async receiveInner(
    slackAppId: string,
    request: WebhookRequest,
  ): Promise<SlackDispatchResult> {
    if (!SLACK_APP_ID_PATTERN.test(slackAppId)) throw new NotFoundException();

    const challenge = challengeOf(request.body);
    const teamId = eventTeamId(request.body);
    if (challenge === undefined) {
      if (!teamId || eventAppId(request.body) !== slackAppId) {
        throw new NotFoundException();
      }
    }

    const rawBody =
      request.rawBody ?? Buffer.from(JSON.stringify(request.body ?? {}));
    const connectionIds = await this.verifiedConnections(
      slackAppId,
      challenge === undefined ? teamId : undefined,
      rawBody,
      request.headers,
    );
    if (connectionIds.length === 0) throw new UnauthorizedException();

    if (challenge !== undefined) return { status: 200, body: { challenge } };

    const route = slackEventRoute(request.body);
    if (!route) return OK;

    const candidates = await this.prisma.workflowTrigger.findMany({
      where: {
        appId: SLACK_APP_ID,
        triggerKey: route.triggerKey,
        type: 'webhook',
        enabled: true,
        connectionId: { in: connectionIds },
      },
    });
    const triggers = candidates.filter((trigger) =>
      routeAccepts(route, trigger.inputs),
    );

    const incoming: IncomingWebhook = {
      workflowId: '',
      method: request.method,
      headers: request.headers,
      query: request.query,
      rawBody,
      body: request.body,
      receivedAt: new Date().toISOString(),
    };

    for (const trigger of triggers) {
      const definition = findTrigger(trigger.appId, trigger.triggerKey);
      if (definition?.type !== 'webhook') continue;
      try {
        await this.hooks.deliver(trigger, definition as WebhookTrigger, {
          ...incoming,
          workflowId: trigger.workflowId,
        });
      } catch (error) {
        this.logger.warn(
          `Slack event delivery failed for trigger ${trigger.id}: ${(error as Error).message}`,
        );
      }
    }

    return OK;
  }

  private async verifiedConnections(
    slackAppId: string,
    teamId: string | undefined,
    rawBody: Buffer,
    headers: Record<string, string>,
  ): Promise<string[]> {
    const connections = await this.prisma.connection.findMany({
      where: {
        appId: SLACK_APP_ID,
        status: 'active',
        externalAccountId: teamId
          ? slackAccountId(slackAppId, teamId)
          : { startsWith: slackAccountId(slackAppId, '') },
      },
      select: {
        id: true,
        credentialsEnc: true,
        keyVersion: true,
        userId: true,
        appId: true,
        externalAccountId: true,
      },
    });
    const now = new Date();
    return connections
      .filter((connection) => {
        const secret = readSigningSecret(
          this.crypto.decryptForConnection(
            {
              userId: connection.userId,
              appId: connection.appId,
              externalAccountId: connection.externalAccountId,
            },
            connection.credentialsEnc,
            connection.keyVersion,
          ),
        );
        return verifySlackSignature(rawBody, headers, secret, now);
      })
      .map((connection) => connection.id);
  }
}

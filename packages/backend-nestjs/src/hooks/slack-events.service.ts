import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { findTrigger } from '../apps';
import {
  eventTeamId,
  routeAccepts,
  slackEventRoute,
} from '../apps/slack/slack.parse';
import { verifySlackSignature } from '../apps/slack/slack.signature';
import { PrismaService } from '../prisma/prisma.service';
import { withSpan } from '../telemetry/tracing';
import type {
  IncomingWebhook,
  WebhookTrigger,
} from '../workflow/triggers.types';
import { HooksService, type WebhookRequest } from './hooks.service';

export const SLACK_APP_ID = 'slack';

export interface SlackDispatchResult {
  status: number;
  body: unknown;
}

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
    private readonly hooks: HooksService,
  ) {}

  async receive(request: WebhookRequest): Promise<SlackDispatchResult> {
    return withSpan(
      'SlackEventsService.receive',
      { 'http.request.method': request.method },
      () => this.receiveInner(request),
    );
  }

  private async receiveInner(
    request: WebhookRequest,
  ): Promise<SlackDispatchResult> {
    const signingSecret = process.env.SLACK_SIGNING_SECRET;
    if (!signingSecret) throw new ServiceUnavailableException();

    const rawBody =
      request.rawBody ?? Buffer.from(JSON.stringify(request.body ?? {}));
    if (!verifySlackSignature(rawBody, request.headers, signingSecret)) {
      throw new UnauthorizedException();
    }

    const challenge = challengeOf(request.body);
    if (challenge !== undefined) {
      return { status: 200, body: { challenge } };
    }

    const route = slackEventRoute(request.body);
    const teamId = eventTeamId(request.body);
    if (!route || !teamId) return { status: 200, body: { ok: true } };

    const candidates = await this.prisma.workflowTrigger.findMany({
      where: {
        appId: SLACK_APP_ID,
        triggerKey: route.triggerKey,
        type: 'webhook',
        enabled: true,
        connection: { externalAccountId: teamId, status: 'active' },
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

    return { status: 200, body: { ok: true } };
  }
}

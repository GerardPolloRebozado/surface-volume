import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { findTrigger } from '../apps';
import {
  ConnectionCryptoService,
  CredentialDecryptError,
} from '../connections/connection-crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { AccessPolicy } from '../admin/access-policy';
import type { PlannerWindow } from '../workflow/planner';
import { RunContextService } from '../workflow/run-context';
import type {
  IncomingWebhook,
  WebhookResponse,
  WebhookTrigger,
} from '../workflow/triggers.types';
import { TriggersService } from '../triggers/triggers.service';
import { withSpan } from '../telemetry/tracing';

export interface WebhookTriggerRow {
  id: string;
  workflowId: string;
  versionId: string;
  connectionId: string | null;
  inputs: unknown;
}

export interface WebhookRequest {
  method: string;
  headers: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  rawBody?: Buffer;
}

@Injectable()
export class HooksService {
  constructor(
    private readonly access: AccessPolicy,
    private readonly prisma: PrismaService,
    private readonly contexts: RunContextService,
    private readonly triggers: TriggersService,
    private readonly crypto: ConnectionCryptoService,
  ) {}

  async receive(
    token: string,
    request: WebhookRequest,
  ): Promise<WebhookResponse | undefined> {
    return withSpan(
      'HooksService.receive',
      { 'http.request.method': request.method },
      () => this.receiveInner(token, request),
    );
  }

  private async receiveInner(
    token: string,
    request: WebhookRequest,
  ): Promise<WebhookResponse | undefined> {
    const trigger = await this.prisma.workflowTrigger.findUnique({
      where: { webhookToken: token },
      include: { workflow: { select: { userId: true } } },
    });
    if (!trigger || !trigger.enabled) throw new NotFoundException();
    const block = await this.access.block({
      userId: trigger.workflow.userId,
      appId: trigger.appId,
      connectionId: trigger.connectionId,
    });
    if (block) throw new NotFoundException();

    const definition = findTrigger(trigger.appId, trigger.triggerKey);
    if (!definition || definition.type !== 'webhook')
      throw new NotFoundException();
    const webhook = definition as WebhookTrigger;

    const incoming: IncomingWebhook = {
      workflowId: trigger.workflowId,
      method: request.method,
      headers: request.headers,
      query: request.query,
      rawBody:
        request.rawBody ?? Buffer.from(JSON.stringify(request.body ?? {})),
      body: request.body,
      receivedAt: new Date().toISOString(),
    };

    let signingSecret: string | undefined;
    if (trigger.webhookSecretEnc) {
      const secret = this.webhookSecret(
        trigger.webhookSecretEnc,
        trigger.keyVersion,
      );
      signingSecret =
        typeof secret.secret === 'string' ? secret.secret : undefined;
    }
    if (
      webhook.verify &&
      !(await webhook.verify(incoming, { signingSecret }))
    ) {
      throw new UnauthorizedException();
    }

    const handshake = webhook.handshake?.(incoming);
    if (handshake) return handshake;

    await this.deliver(trigger, webhook, incoming);
    return undefined;
  }

  async deliver(
    trigger: WebhookTriggerRow,
    webhook: WebhookTrigger,
    incoming: IncomingWebhook,
  ): Promise<number> {
    const context = await this.contexts.build({
      workflowId: trigger.workflowId,
      nodeId: 'trigger',
      connectionId: trigger.connectionId,
      inputs: trigger.inputs as Record<string, unknown>,
    });

    const events = await webhook.parse(incoming, context);
    if (events.length === 0) return 0;
    const version = await this.prisma.workflowVersion.findUniqueOrThrow({
      where: { id: trigger.versionId },
    });
    return this.triggers.ingestEvents(
      trigger,
      events,
      version.definition as unknown as PlannerWindow,
    );
  }

  private webhookSecret(
    blob: Uint8Array,
    keyVersion: number | null,
  ): Record<string, unknown> {
    try {
      return this.crypto.decrypt(blob, keyVersion);
    } catch (error) {
      if (error instanceof CredentialDecryptError) {
        throw new UnauthorizedException();
      }
      throw error;
    }
  }
}

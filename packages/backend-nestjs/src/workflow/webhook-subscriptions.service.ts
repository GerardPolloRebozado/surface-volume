import { Injectable } from '@nestjs/common';
import { findTrigger } from '../apps';
import type { WorkflowTrigger } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ActionError } from './actions.types';
import { RunContextService } from './run-context';
import type { WebhookTrigger } from './triggers.types';

export type SubscribableTrigger = Pick<
  WorkflowTrigger,
  | 'id'
  | 'workflowId'
  | 'appId'
  | 'triggerKey'
  | 'connectionId'
  | 'inputs'
  | 'webhookToken'
  | 'externalSubscriptionId'
>;

export function webhookUrl(token: string): string {
  const base = (process.env.APP_URL ?? 'http://localhost:8080').replace(
    /\/+$/,
    '',
  );
  return `${base}/hooks/${token}`;
}

export function subscriptionFailure(error: unknown): string {
  return error instanceof ActionError
    ? error.message
    : 'the provider call failed unexpectedly';
}

@Injectable()
export class WebhookSubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contexts: RunContextService,
  ) {}

  managesEndpoint(appId: string, triggerKey: string): boolean {
    return Boolean(this.definition(appId, triggerKey)?.subscribe);
  }

  async subscribe(trigger: SubscribableTrigger, secret: string): Promise<void> {
    const webhook = this.definition(trigger.appId, trigger.triggerKey);
    if (!webhook?.subscribe) return;
    if (!trigger.webhookToken) {
      throw new ActionError('The trigger has no webhook token', 'fatal');
    }
    const context = await this.context(trigger);
    const { subscriptionId } = await webhook.subscribe(context, {
      url: webhookUrl(trigger.webhookToken),
      secret,
    });
    await this.prisma.workflowTrigger.update({
      where: { id: trigger.id },
      data: { externalSubscriptionId: subscriptionId },
    });
  }

  async unsubscribe(trigger: SubscribableTrigger): Promise<void> {
    const subscriptionId = trigger.externalSubscriptionId;
    if (!subscriptionId) return;
    const webhook = this.definition(trigger.appId, trigger.triggerKey);
    try {
      if (webhook?.unsubscribe) {
        const context = await this.context(trigger);
        await webhook.unsubscribe(context, subscriptionId);
      }
      await this.prisma.workflowTrigger.update({
        where: { id: trigger.id },
        data: { externalSubscriptionId: null },
      });
    } catch (error) {
      await this.prisma.workflowTrigger.update({
        where: { id: trigger.id },
        data: {
          lastError: `Could not remove the provider subscription: ${subscriptionFailure(error)}`,
        },
      });
    }
  }

  private definition(
    appId: string,
    triggerKey: string,
  ): WebhookTrigger | undefined {
    const definition = findTrigger(appId, triggerKey);
    return definition?.type === 'webhook' ? definition : undefined;
  }

  private context(trigger: SubscribableTrigger) {
    return this.contexts.build({
      workflowId: trigger.workflowId,
      nodeId: 'trigger',
      connectionId: trigger.connectionId,
      inputs: (trigger.inputs ?? {}) as Record<string, unknown>,
    });
  }
}

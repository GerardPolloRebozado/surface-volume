import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { findApp, findTrigger } from '../apps';
import { ConnectionCryptoService } from '../connections/connection-crypto.service';
import { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import { PrismaService } from '../prisma/prisma.service';
import { WorkflowQueue } from '../queue/workflow.queue';
import {
  assertRunnable,
  DefinitionError,
  validateDefinition,
  type ValidatedDefinition,
} from './definition';
import { nextRunAt } from '../scheduler/next-run';
import { triggerSchedule } from '../scheduler/trigger-schedule';
import {
  TriggerInputError,
  type TriggerDefinition,
  type TriggerSchedule,
} from './triggers.types';
import type { Link, WorkflowNode } from './workflow.types';
import { RunsService } from './runs.service';
import { ActionError } from './actions.types';
import {
  subscriptionFailure,
  WebhookSubscriptionsService,
} from './webhook-subscriptions.service';
import { AccessPolicy } from '../admin/access-policy';

interface WorkflowRow {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  status: string;
  statusReason: string | null;
  latestVersionId: string | null;
  activeVersionId: string | null;
  lastRunAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface DefinitionView {
  trigger: {
    id: string;
    appId: string;
    triggerKey: string;
    credentialId?: string;
    inputs: Record<string, unknown>;
  };
  nodes: WorkflowNode[];
  links: Link[];
}

const EMPTY_DEFINITION: DefinitionView = {
  trigger: { id: 'trigger', appId: '', triggerKey: '', inputs: {} },
  nodes: [],
  links: [],
};

@Injectable()
export class WorkflowCrudService {
  constructor(
    private readonly access: AccessPolicy,
    private readonly prisma: PrismaService,
    private readonly crypto: ConnectionCryptoService,
    private readonly queue: WorkflowQueue,
    private readonly runs: RunsService,
    private readonly custom: CustomConnectorService,
    private readonly subscriptions: WebhookSubscriptionsService,
  ) {}

  async list(userId: string) {
    const workflows = await this.prisma.workflow.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    const now = new Date();
    const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    return Promise.all(
      workflows.map(async (workflow) => {
        const definition = await this.definition(workflow);
        const [lastRun, recent] = await Promise.all([
          this.prisma.workflowRun.findFirst({
            where: { workflowId: workflow.id },
            orderBy: { queuedAt: 'desc' },
          }),
          this.prisma.workflowRun.findMany({
            where: { workflowId: workflow.id, queuedAt: { gte: from } },
            select: { queuedAt: true },
          }),
        ]);
        const buckets = Array.from({ length: 7 }, () => 0);
        for (const item of recent) {
          const days = Math.floor(
            (now.getTime() - item.queuedAt.getTime()) / 86_400_000,
          );
          const index = 6 - days;
          if (index >= 0 && index < 7) buckets[index] += 1;
        }
        return {
          workflow: this.resource(
            workflow,
            definition.value,
            definition.version,
          ),
          services: this.services(definition.value),
          lastRun: lastRun ? this.run(lastRun) : null,
          runsLast7Days: buckets,
        };
      }),
    );
  }

  async get(userId: string, id: string) {
    const workflow = await this.own(userId, id);
    const definition = await this.definition(workflow);
    return this.resource(workflow, definition.value, definition.version);
  }

  async create(userId: string, name: string, description?: string) {
    const workflow = await this.prisma.workflow.create({
      data: { userId, name, description: description ?? null },
    });
    return this.resource(workflow, EMPTY_DEFINITION, 0);
  }

  async save(
    userId: string,
    id: string,
    name: string,
    description: string | undefined,
    rawDefinition: unknown,
  ) {
    const workflow = await this.own(userId, id);
    const definition = this.parsed(rawDefinition, false);
    await this.assertCustomOwners(userId, definition);
    const previous = workflow.latestVersionId
      ? await this.prisma.workflowVersion.findUniqueOrThrow({
          where: { id: workflow.latestVersionId },
        })
      : undefined;

    const version = await this.prisma.$transaction(async (tx) => {
      const created = await tx.workflowVersion.create({
        data: {
          workflowId: id,
          version: (previous?.version ?? 0) + 1,
          definition: rawDefinition as object,
          createdById: userId,
        },
      });
      await tx.workflowConnection.deleteMany({ where: { workflowId: id } });
      for (const connectionId of this.connectionIds(definition)) {
        await tx.workflowConnection.create({
          data: {
            workflowId: id,
            connectionId,
            nodeId: this.nodeFor(definition, connectionId),
          },
        });
      }
      await tx.workflow.update({
        where: { id },
        data: {
          name,
          description: description ?? workflow.description,
          latestVersionId: created.id,
        },
      });
      return created;
    });

    return this.resource(
      {
        ...workflow,
        name,
        description: description ?? workflow.description,
        latestVersionId: version.id,
      },
      definition,
      version.version,
    );
  }

  async enable(userId: string, id: string) {
    const workflow = await this.own(userId, id);
    if (!workflow.latestVersionId) {
      throw new BadRequestException(
        'Save a definition before enabling the workflow',
      );
    }
    const version = await this.prisma.workflowVersion.findUniqueOrThrow({
      where: { id: workflow.latestVersionId },
    });
    const definition = this.parsed(version.definition);
    await this.assertCustomOwners(userId, definition);
    await this.assertCredentials(userId, definition);

    const triggerDefinition = findTrigger(
      definition.trigger.appId,
      definition.trigger.triggerKey,
    );
    if (!triggerDefinition) {
      throw new BadRequestException('The workflow trigger is not installed');
    }
    const block = await this.access.block({
      userId,
      appId: definition.trigger.appId,
    });
    if (block) {
      throw new ConflictException(block.message);
    }
    const owner = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true },
    });
    const schedule = this.schedule(
      triggerDefinition,
      definition.trigger.inputs,
      owner.timezone,
    );
    const due = schedule ? nextRunAt(schedule) : null;

    const existing = await this.prisma.workflowTrigger.findUnique({
      where: { workflowId: id },
    });
    const managedEndpoint =
      triggerDefinition.type === 'webhook' &&
      this.subscriptions.managesEndpoint(
        definition.trigger.appId,
        definition.trigger.triggerKey,
      );
    if (existing) await this.subscriptions.unsubscribe(existing);
    const secret =
      triggerDefinition.type === 'webhook'
        ? randomBytes(32).toString('hex')
        : undefined;
    const encrypted = secret ? this.crypto.encrypt({ secret }) : undefined;
    const data = {
      versionId: version.id,
      appId: definition.trigger.appId,
      triggerKey: definition.trigger.triggerKey,
      type: triggerDefinition.type,
      connectionId: definition.trigger.credentialId ?? null,
      inputs: definition.trigger.inputs as object,
      intervalSec: schedule?.intervalSec ?? null,
      cron: schedule?.cron ?? null,
      timezone: schedule?.timezone ?? null,
      nextRunAt: due,
      enabled: true,
      webhookToken: managedEndpoint
        ? randomBytes(24).toString('hex')
        : (existing?.webhookToken ??
          (secret ? randomBytes(24).toString('hex') : null)),
      externalSubscriptionId: null,
      webhookSecretEnc: encrypted
        ? new Uint8Array(encrypted.credentialsEnc)
        : existing?.webhookSecretEnc,
      keyVersion: encrypted?.keyVersion ?? existing?.keyVersion,
      lastError: null,
      consecutiveFailures: 0,
    };

    const trigger = existing
      ? await this.prisma.workflowTrigger.update({
          where: { id: existing.id },
          data,
        })
      : await this.prisma.workflowTrigger.create({
          data: { workflowId: id, ...data },
        });

    if (managedEndpoint && secret) {
      try {
        await this.subscriptions.subscribe(trigger, secret);
      } catch (error) {
        const reason = subscriptionFailure(error);
        await this.prisma.workflowTrigger.update({
          where: { id: trigger.id },
          data: { enabled: false, lastError: reason },
        });
        const message = `Could not subscribe the ${definition.trigger.appId} trigger: ${reason}`;
        throw error instanceof ActionError && error.kind === 'fatal'
          ? new BadRequestException(message)
          : new BadGatewayException(message);
      }
    }

    await this.prisma.workflow.update({
      where: { id },
      data: { status: 'on', activeVersionId: version.id, statusReason: null },
    });

    if (trigger.nextRunAt) {
      await this.queue.enqueuePoll(trigger.id, trigger.nextRunAt);
    }

    return this.resource(
      { ...workflow, status: 'on', activeVersionId: version.id },
      definition,
      version.version,
    );
  }

  async disable(userId: string, id: string) {
    const workflow = await this.own(userId, id);
    const trigger = await this.prisma.workflowTrigger.findUnique({
      where: { workflowId: id },
    });
    if (trigger) await this.subscriptions.unsubscribe(trigger);
    await this.prisma.$transaction(async (tx) => {
      await tx.workflowTrigger.updateMany({
        where: { workflowId: id },
        data: { enabled: false, nextRunAt: null },
      });
      await tx.workflow.update({
        where: { id },
        data: { status: 'off', statusReason: null },
      });
    });
    const definition = await this.definition(workflow);
    return this.resource(
      { ...workflow, status: 'off' },
      definition.value,
      definition.version,
    );
  }

  async runNow(userId: string, id: string) {
    const workflow = await this.own(userId, id);
    if (!workflow.latestVersionId) {
      throw new BadRequestException(
        'Save a definition before running the workflow',
      );
    }
    const version = await this.prisma.workflowVersion.findUniqueOrThrow({
      where: { id: workflow.latestVersionId },
    });
    const definition = this.parsed(version.definition);
    await this.assertCustomOwners(userId, definition);
    await this.assertCredentials(userId, definition);

    const now = new Date();
    const scheduled = await this.manualScheduleData(userId, definition, now);
    const run = await this.runs.createFromEvent({
      workflowId: id,
      versionId: version.id,
      userId,
      mode: 'manual',
      window: definition,
      event: {
        id: `manual-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
        data: { ...scheduled, source: 'manual', at: now.toISOString() },
        occurredAt: now.toISOString(),
      },
    });
    await this.prisma.workflow.update({
      where: { id },
      data: { lastRunAt: new Date() },
    });
    return { runId: run.id };
  }

  async remove(userId: string, id: string): Promise<void> {
    const workflow = await this.own(userId, id);
    const trigger = await this.prisma.workflowTrigger.findUnique({
      where: { workflowId: workflow.id },
    });
    if (trigger) await this.subscriptions.unsubscribe(trigger);
    await this.prisma.workflow.delete({ where: { id: workflow.id } });
  }

  private async manualScheduleData(
    userId: string,
    definition: ValidatedDefinition,
    now: Date,
  ): Promise<Record<string, unknown>> {
    const trigger = findTrigger(
      definition.trigger.appId,
      definition.trigger.triggerKey,
    );
    if (trigger?.type !== 'schedule') return {};
    const owner = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true },
    });
    const schedule = this.schedule(
      trigger,
      definition.trigger.inputs,
      owner.timezone,
    );
    return schedule ? trigger.fire(now, schedule).data : {};
  }

  private schedule(
    definition: TriggerDefinition,
    inputs: Record<string, unknown>,
    timezone: string,
  ): TriggerSchedule | null {
    try {
      return triggerSchedule(definition, inputs, { timezone });
    } catch (error) {
      if (error instanceof TriggerInputError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private parsed(raw: unknown, runnable = true): ValidatedDefinition {
    try {
      const definition = validateDefinition(raw);
      if (runnable) assertRunnable(definition);
      return definition;
    } catch (error) {
      if (error instanceof DefinitionError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private async assertCustomOwners(
    userId: string,
    definition: ValidatedDefinition,
  ) {
    const appIds = [
      definition.trigger.appId,
      ...definition.nodes
        .filter((node) => node.type === 'action' && 'appId' in node)
        .map((node) => (node as { appId: string }).appId),
    ];
    for (const appId of new Set(appIds)) {
      if (!(await this.custom.owns(userId, appId))) {
        throw new BadRequestException(
          `App ${appId} is not available to this user`,
        );
      }
    }
  }

  private async assertCredentials(
    userId: string,
    definition: ValidatedDefinition,
  ) {
    for (const { connectionId, appId } of this.connectionRefs(definition)) {
      const connection = await this.prisma.connection.findFirst({
        where: { id: connectionId, userId },
        select: { appId: true, status: true },
      });
      if (!connection || connection.appId !== appId) {
        throw new BadRequestException(
          `Connection ${connectionId} is not valid for ${appId}`,
        );
      }
      if (connection.status !== 'active') {
        throw new BadRequestException(
          `Connection ${appId} needs to be reconnected`,
        );
      }
    }
  }

  private connectionRefs(definition: ValidatedDefinition) {
    const refs: { connectionId: string; appId: string }[] = [];
    if (definition.trigger.credentialId) {
      refs.push({
        connectionId: definition.trigger.credentialId,
        appId: definition.trigger.appId,
      });
    }
    for (const node of definition.nodes) {
      if (
        node.type === 'action' &&
        'credentialId' in node &&
        node.credentialId
      ) {
        refs.push({
          connectionId: String(node.credentialId),
          appId: node.appId,
        });
      }
    }
    return refs;
  }

  private connectionIds(definition: ValidatedDefinition): string[] {
    return [
      ...new Set(
        this.connectionRefs(definition).map((ref) => ref.connectionId),
      ),
    ];
  }

  private nodeFor(
    definition: ValidatedDefinition,
    connectionId: string,
  ): string {
    if (definition.trigger.credentialId === connectionId)
      return definition.trigger.id;
    const node = definition.nodes.find(
      (item) => 'credentialId' in item && item.credentialId === connectionId,
    );
    return node?.id ?? 'trigger';
  }

  private services(definition: DefinitionView): string[] {
    const ids = new Set<string>();
    if (definition.trigger.appId) ids.add(definition.trigger.appId);
    for (const node of definition.nodes) {
      if (node.type === 'action') ids.add(node.appId);
    }
    return [...ids].map((id) => findApp(id)?.name ?? id);
  }

  private async definition(
    workflow: WorkflowRow,
  ): Promise<{ value: DefinitionView; version: number }> {
    if (!workflow.latestVersionId)
      return { value: EMPTY_DEFINITION, version: 0 };
    const version = await this.prisma.workflowVersion.findUnique({
      where: { id: workflow.latestVersionId },
    });
    return {
      value: (version?.definition ?? EMPTY_DEFINITION) as DefinitionView,
      version: version?.version ?? 0,
    };
  }

  private resource(
    workflow: WorkflowRow,
    definition: DefinitionView,
    version: number,
  ) {
    return {
      id: workflow.id,
      userId: workflow.userId,
      name: workflow.name,
      description: workflow.description,
      status: workflow.status,
      statusReason: workflow.statusReason,
      version,
      trigger: definition.trigger,
      nodes: definition.nodes,
      links: definition.links,
      createdAt: workflow.createdAt.toISOString(),
      updatedAt: workflow.updatedAt.toISOString(),
      lastRunAt: workflow.lastRunAt?.toISOString() ?? null,
    };
  }

  private run(row: {
    id: string;
    workflowId: string;
    versionId: string;
    mode: string;
    status: string;
    queuedAt: Date;
    startedAt: Date | null;
    finishedAt: Date | null;
    errorNodeId: string | null;
    errorKind: string | null;
    errorMessage: string | null;
  }) {
    return {
      id: row.id,
      workflowId: row.workflowId,
      versionId: row.versionId,
      mode: row.mode,
      status: row.status,
      queuedAt: row.queuedAt.toISOString(),
      startedAt: row.startedAt?.toISOString() ?? null,
      finishedAt: row.finishedAt?.toISOString() ?? null,
      errorNodeId: row.errorNodeId,
      errorKind: row.errorKind,
      errorMessage: row.errorMessage,
    };
  }

  private async own(userId: string, id: string): Promise<WorkflowRow> {
    const workflow = await this.prisma.workflow.findFirst({
      where: { id, userId },
    });
    if (!workflow) throw new NotFoundException('Workflow not found');
    return workflow as WorkflowRow;
  }
}

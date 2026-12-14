import { createHash, randomUUID } from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { findApp } from '../apps';
import { PrismaService } from '../prisma/prisma.service';
import { validateDefinition } from '../workflow/definition';
import { WorkflowCrudService } from '../workflow/workflow-crud.service';
import {
  TEMPLATE_FORMAT,
  TEMPLATE_FORMAT_VERSION,
  type TemplateEntryDto,
  type TemplateFileDto,
} from './templates.dto';

const FORBIDDEN_KEYS = new Set([
  'credentialId',
  'credentials',
  'secret',
  'accessToken',
  'refreshToken',
  'apiKey',
  'password',
  'token',
  'authorization',
  'webhook',
]);

type Definition = Record<string, unknown>;

type TemplateDocument = Omit<TemplateFileDto, 'checksum'>;

function object(value: unknown, label: string): Definition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new UnprocessableEntityException(`${label} must be an object`);
  }
  return value as Definition;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Definition)
        .sort()
        .map((key) => [key, canonical((value as Definition)[key])]),
    );
  }
  return value;
}

export function templateChecksum(document: TemplateDocument): string {
  return createHash('sha256')
    .update(JSON.stringify(canonical(document)))
    .digest('hex');
}

function containsForbidden(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsForbidden);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value as Definition).some(
    ([key, nested]) => FORBIDDEN_KEYS.has(key) || containsForbidden(nested),
  );
}

function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (!value || typeof value !== 'object') return value;
  const out: Definition = {};
  for (const [key, nested] of Object.entries(value as Definition)) {
    if (!FORBIDDEN_KEYS.has(key)) out[key] = stripSecrets(nested);
  }
  return out;
}

export function requiredApps(definition: Definition): string[] {
  const ids = new Set<string>();
  const trigger = definition.trigger;
  if (trigger && typeof trigger === 'object') {
    const appId = (trigger as Definition).appId;
    if (typeof appId === 'string') ids.add(appId);
  }
  const nodes = definition.nodes;
  if (Array.isArray(nodes)) {
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      const typed = node as Definition;
      if (typed.type === 'action' && typeof typed.appId === 'string') {
        ids.add(typed.appId);
      }
    }
  }
  return [...ids].sort();
}

function bindCredentials(
  definition: Definition,
  connections: Record<string, string>,
): Definition {
  function walk(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== 'object') return value;
    const out: Definition = {};
    for (const [key, nested] of Object.entries(value as Definition)) {
      out[key] = walk(nested);
    }
    const node = value as Definition;
    if (
      typeof node.appId === 'string' &&
      connections[node.appId] &&
      (typeof node.actionKey === 'string' ||
        typeof node.triggerKey === 'string')
    ) {
      out.credentialId = connections[node.appId];
    }
    return out;
  }
  return walk(definition) as Definition;
}

function appLabel(appId: string): string {
  return findApp(appId)?.name ?? appId;
}

function localized(value: unknown, fallback: string): string {
  if (value && typeof value === 'object') {
    const text = (value as Definition).en;
    if (typeof text === 'string') return text;
  }
  return fallback;
}

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflows: WorkflowCrudService,
  ) {}

  async export(userId: string, workflowId: string): Promise<TemplateFileDto> {
    const workflow = await this.prisma.workflow.findFirst({
      where: { id: workflowId, userId },
      select: {
        id: true,
        name: true,
        description: true,
        latestVersionId: true,
      },
    });
    if (!workflow) throw new NotFoundException('Workflow not found');
    if (!workflow.latestVersionId) {
      throw new UnprocessableEntityException(
        'Save a definition before exporting a template',
      );
    }
    const version = await this.prisma.workflowVersion.findUniqueOrThrow({
      where: { id: workflow.latestVersionId },
    });
    const definition = stripSecrets(version.definition) as Definition;
    const document: TemplateDocument = {
      format: TEMPLATE_FORMAT,
      version: TEMPLATE_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      title: workflow.name,
      description: workflow.description ?? '',
      requiredApps: requiredApps(definition),
      definition,
    };
    const checksum = templateChecksum(document);

    await this.prisma.template.create({
      data: {
        slug: `${
          workflow.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'template'
        }-${randomUUID().slice(0, 8)}`,
        authorId: userId,
        sourceWorkflowId: workflow.id,
        visibility: 'private',
        title: { en: document.title },
        description: { en: document.description },
        definition: document.definition as object,
        schemaVersion: TEMPLATE_FORMAT_VERSION,
        requiredApps: document.requiredApps,
      },
    });

    return { ...document, checksum };
  }

  parse(input: unknown): TemplateDocument {
    const file = object(input, 'template file');
    if (file.format !== TEMPLATE_FORMAT) {
      throw new UnprocessableEntityException('Unsupported template format');
    }
    if (file.version !== TEMPLATE_FORMAT_VERSION) {
      throw new UnprocessableEntityException(
        `Unsupported template version ${String(file.version)}; expected ${TEMPLATE_FORMAT_VERSION}`,
      );
    }
    if (
      typeof file.title !== 'string' ||
      typeof file.description !== 'string'
    ) {
      throw new UnprocessableEntityException(
        'Template title and description must be strings',
      );
    }
    if (typeof file.exportedAt !== 'string') {
      throw new UnprocessableEntityException('Template exportedAt is required');
    }
    const definition = object(file.definition, 'template definition');
    if (containsForbidden(definition)) {
      throw new UnprocessableEntityException(
        'Template definition must not contain credentials or secrets',
      );
    }
    try {
      validateDefinition(definition);
    } catch (error) {
      throw new UnprocessableEntityException((error as Error).message);
    }
    if (
      !Array.isArray(file.requiredApps) ||
      !file.requiredApps.every((id) => typeof id === 'string')
    ) {
      throw new UnprocessableEntityException(
        'Template requiredApps must be a list of app ids',
      );
    }
    const needed = requiredApps(definition);
    if (JSON.stringify(needed) !== JSON.stringify(file.requiredApps)) {
      throw new UnprocessableEntityException(
        'Template requiredApps do not match the definition',
      );
    }

    const document: TemplateDocument = {
      format: file.format,
      version: file.version as number,
      exportedAt: file.exportedAt,
      title: file.title,
      description: file.description,
      requiredApps: file.requiredApps as string[],
      definition,
    };
    if (templateChecksum(document) !== file.checksum) {
      throw new UnprocessableEntityException(
        'Template checksum does not match',
      );
    }
    return document;
  }

  async import(userId: string, input: unknown): Promise<TemplateEntryDto> {
    const document = this.parse(input);
    const created = await this.prisma.template.create({
      data: {
        slug: `imported-${randomUUID().slice(0, 8)}`,
        authorId: userId,
        visibility: 'private',
        title: { en: document.title },
        description: { en: document.description },
        definition: document.definition as object,
        schemaVersion: document.version,
        requiredApps: document.requiredApps,
      },
    });
    return {
      id: created.id,
      slug: created.slug,
      title: document.title,
      description: document.description,
      requiredApps: created.requiredApps,
      visibility: created.visibility,
      useCount: created.useCount,
    };
  }

  async list(userId: string): Promise<TemplateEntryDto[]> {
    const rows = await this.prisma.template.findMany({
      where: {
        OR: [
          { authorId: userId },
          { visibility: { in: ['public', 'system'] } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: localized(row.title, row.slug),
      description: localized(row.description, ''),
      requiredApps: row.requiredApps,
      visibility: row.visibility,
      useCount: row.useCount,
    }));
  }

  async use(
    userId: string,
    id: string,
    connections?: Record<string, string>,
  ): Promise<Awaited<ReturnType<WorkflowCrudService['save']>>> {
    const template = await this.prisma.template.findUnique({ where: { id } });
    if (!template) throw new NotFoundException('Template not found');
    const definition = template.definition as Definition;
    if (containsForbidden(definition)) {
      throw new UnprocessableEntityException(
        'Stored template contains credentials',
      );
    }
    const title = localized(template.title, template.slug);
    const description = localized(template.description, '');

    const chosen: Record<string, string> = {};
    const missing: string[] = [];
    for (const appId of requiredApps(definition)) {
      const provided = connections?.[appId];
      const connection = provided
        ? await this.prisma.connection.findFirst({
            where: { id: provided, userId, appId, status: 'active' },
            select: { id: true },
          })
        : await this.prisma.connection.findFirst({
            where: { userId, appId, status: 'active' },
            orderBy: { createdAt: 'desc' },
            select: { id: true },
          });
      if (connection) chosen[appId] = connection.id;
      else missing.push(appLabel(appId));
    }
    if (missing.length > 0) {
      throw new UnprocessableEntityException(
        `Connect these services first: ${missing.join(', ')}`,
      );
    }

    const bound = bindCredentials(definition, chosen);
    const workflow = await this.workflows.create(userId, title, description);
    const saved = await this.workflows.save(
      userId,
      workflow.id,
      title,
      description,
      bound,
    );
    await this.prisma.workflow.update({
      where: { id: workflow.id },
      data: { templateId: template.id },
    });
    await this.prisma.template.update({
      where: { id: template.id },
      data: { useCount: { increment: 1 } },
    });
    return saved;
  }
}

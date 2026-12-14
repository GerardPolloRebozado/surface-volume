import { UnprocessableEntityException } from '@nestjs/common';
import { TEMPLATE_FORMAT, TEMPLATE_FORMAT_VERSION } from './templates.dto';
import {
  TemplatesService,
  requiredApps,
  templateChecksum,
} from './templates.service';

const definition = {
  trigger: {
    id: 't1',
    appId: 'gmail',
    triggerKey: 'new_starred_email',
    credentialId: 'old-credential',
    inputs: {},
  },
  nodes: [
    {
      id: 'a1',
      type: 'action',
      appId: 'gmail',
      actionKey: 'send_email',
      credentialId: 'old-credential',
      inputs: { to: 'me@example.com' },
    },
  ],
  links: [{ id: 'l1', from: 't1', to: 'a1' }],
};

const document = {
  format: TEMPLATE_FORMAT,
  version: TEMPLATE_FORMAT_VERSION,
  exportedAt: '2026-12-14T00:00:00.000Z',
  title: 'Demo',
  description: 'A demo',
  requiredApps: ['gmail'],
  definition: {
    trigger: {
      id: 't1',
      appId: 'gmail',
      triggerKey: 'new_starred_email',
      inputs: {},
    },
    nodes: [
      {
        id: 'a1',
        type: 'action',
        appId: 'gmail',
        actionKey: 'send_email',
        inputs: { to: 'me@example.com' },
      },
    ],
    links: [{ id: 'l1', from: 't1', to: 'a1' }],
  },
};

describe('template helpers', () => {
  it('derives required apps from the trigger and action nodes', () => {
    expect(requiredApps(definition)).toEqual(['gmail']);
  });

  it('computes a stable checksum from a canonical document', () => {
    const first = templateChecksum(document);
    const reordered = {
      ...document,
      requiredApps: ['gmail'],
      definition: {
        links: document.definition.links,
        nodes: document.definition.nodes,
        trigger: document.definition.trigger,
      },
    };
    expect(templateChecksum(reordered)).toBe(first);
    expect(templateChecksum({ ...document, title: 'Tampered' })).not.toBe(
      first,
    );
  });
});

describe('TemplatesService', () => {
  const prisma = {} as never;
  const workflows = {
    create: jest.fn().mockResolvedValue({ id: 'w-new' }),
    save: jest.fn().mockResolvedValue({ id: 'w-new', name: 'Demo' }),
  };
  const service = new TemplatesService(prisma, workflows as never);

  it('accepts a valid file and rejects a tampered checksum', () => {
    const file = { ...document, checksum: templateChecksum(document) };
    expect(service.parse(file).title).toBe('Demo');
    expect(() => service.parse({ ...file, title: 'Tampered' })).toThrow(
      UnprocessableEntityException,
    );
  });

  it('rejects credentials and unknown versions', () => {
    const file = { ...document, checksum: templateChecksum(document) };
    expect(() =>
      service.parse({
        ...file,
        definition: {
          ...document.definition,
          nodes: [
            {
              ...document.definition.nodes[0],
              credentialId: 'secret-connection',
            },
          ],
        },
      }),
    ).toThrow(/credentials or secrets/);
    expect(() => service.parse({ ...file, version: 2 })).toThrow(/version/);
  });

  it('reports missing subscriptions by name and creates nothing', async () => {
    const connectionFind = jest.fn().mockResolvedValue(null);
    const templateFind = jest.fn().mockResolvedValue({
      id: 'tpl-1',
      slug: 'demo',
      title: { en: 'Demo' },
      description: { en: 'A demo' },
      definition: document.definition,
      requiredApps: ['gmail'],
    });
    const client = {
      template: { findUnique: templateFind, update: jest.fn() },
      connection: { findFirst: connectionFind },
      workflow: { update: jest.fn() },
    };
    const withDb = new TemplatesService(client as never, workflows as never);

    await expect(withDb.use('u1', 'tpl-1')).rejects.toThrow(
      /Connect these services first: Gmail/,
    );
    expect(workflows.create).not.toHaveBeenCalled();
  });
});

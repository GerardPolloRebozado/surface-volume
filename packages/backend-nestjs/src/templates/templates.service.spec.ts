import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { TemplateVisibility } from '../generated/prisma/client.js';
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
      visibility: 'public',
      authorId: 'other',
      shareToken: null,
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

  it('lists templates with author and owner-only share token', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'tpl-1',
        slug: 'demo',
        title: { en: 'Demo' },
        description: {},
        requiredApps: ['gmail'],
        visibility: 'unlisted',
        useCount: 4,
        createdAt: new Date('2026-12-19T00:00:00Z'),
        authorId: 'u1',
        shareToken: 'secret-token',
        author: { username: 'amelia', email: 'amelia@example.com' },
      },
    ]);
    const withDb = new TemplatesService(
      { template: { findMany } } as never,
      workflows as never,
    );

    const owner = await withDb.list('u1', { scope: 'mine' });
    expect(owner[0].shareToken).toBe('secret-token');
    expect(owner[0].authorName).toBe('amelia');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.any(Object) }),
    );

    const other = await withDb.list('u2');
    expect(other[0].shareToken).toBeUndefined();
  });

  it('generates and clears share tokens on visibility changes', async () => {
    const update = jest.fn().mockImplementation(({ data }) =>
      Promise.resolve({
        id: 'tpl-1',
        slug: 'demo',
        title: { en: 'Demo' },
        description: {},
        requiredApps: ['gmail'],
        visibility: data.visibility,
        shareToken: data.shareToken,
        useCount: 0,
        createdAt: new Date(),
        authorId: 'u1',
        author: null,
      }),
    );
    const withDb = new TemplatesService(
      {
        template: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'tpl-1',
            authorId: 'u1',
            shareToken: null,
          }),
          update,
        },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      } as never,
      workflows as never,
    );

    const unlisted = await withDb.setVisibility(
      'u1',
      'tpl-1',
      TemplateVisibility.unlisted,
    );
    expect(unlisted.shareToken).toEqual(expect.any(String));
    await withDb.setVisibility('u1', 'tpl-1', TemplateVisibility.public);
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { visibility: 'public', shareToken: null },
      }),
    );
    await expect(
      withDb.setVisibility('u1', 'tpl-1', TemplateVisibility.system),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('hides unlisted templates without the token', async () => {
    const template = {
      id: 'tpl-1',
      slug: 'demo',
      title: { en: 'Demo' },
      description: {},
      definition: document.definition,
      requiredApps: ['gmail'],
      visibility: 'unlisted',
      authorId: 'author',
      shareToken: 'right-token',
      useCount: 0,
      createdAt: new Date(),
    };
    const findUnique = jest
      .fn()
      .mockImplementation(({ where }) =>
        Promise.resolve(
          where.shareToken === 'right-token' || where.id === 'tpl-1'
            ? template
            : null,
        ),
      );
    const withDb = new TemplatesService(
      {
        template: { findUnique },
        connection: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
      } as never,
      workflows as never,
    );

    await expect(withDb.use('u2', 'tpl-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(withDb.shared('u2', 'wrong-token')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(withDb.detail('u2', 'tpl-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

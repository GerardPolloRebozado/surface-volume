import type { RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { findAction } from '../../index';
import { notionApp } from '../notion.app';
import { createDatabaseItemAction } from './create-database-item.action';
import { updatePagePropertyAction } from './update-page-property.action';

function memoryStore(): RunContext['store'] {
  const memory = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => memory.get(key) as T | undefined,
    set: async (key: string, value: unknown) => {
      memory.set(key, value);
    },
    delete: async (key: string) => {
      memory.delete(key);
    },
  };
}

const context: RunContext = {
  inputs: {
    database_id: 'db-1',
    title: 'Invoice',
    properties: { Status: 'Done', Count: 2 },
    page_id: 'page-1',
    property: 'Status',
    value: 'Done',
  },
  credential: {
    id: 'conn',
    userId: 'user',
    appId: 'notion',
    displayName: 'Ada',
    status: 'active',
    credentials: { accessToken: 'secret-token' },
  },
  store: memoryStore(),
};

function json(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('notion actions', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('registers both actions on the oauth2 app', () => {
    expect(findAction('notion', 'create_database_item')?.key).toBe(
      'create_database_item',
    );
    expect(findAction('notion', 'update_page_property')?.key).toBe(
      'update_page_property',
    );
    expect(notionApp.auth.type).toBe('oauth2');
    if (notionApp.auth.type === 'oauth2') {
      expect(notionApp.auth.provider).toBe('notion');
    }
  });

  it('plans a page in the database data source', async () => {
    global.fetch = jest.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/databases/db-1')) {
        return json({
          object: 'database',
          id: 'db-1',
          data_sources: [{ id: 'ds-1' }],
        });
      }
      if (url.endsWith('/data_sources/ds-1')) {
        return json({
          object: 'data_source',
          id: 'ds-1',
          properties: {
            Name: { id: 'title', type: 'title' },
            Status: { id: 'status', type: 'select' },
            Count: { id: 'count', type: 'number' },
          },
        });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;

    const plan = (await createDatabaseItemAction.plan!(context)) as ActionPlan;
    const body = plan.calls[0].body as {
      parent: { data_source_id: string };
      properties: Record<string, unknown>;
    };

    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].url).toBe('https://api.notion.com/v1/pages');
    expect(plan.calls[0].headers?.Authorization).toBe('Bearer secret-token');
    expect(plan.calls[0].headers?.['Notion-Version']).toBe('2025-09-03');
    expect(body.parent).toEqual({
      type: 'data_source_id',
      data_source_id: 'ds-1',
    });
    expect(body.properties.Name).toEqual({
      title: [{ type: 'text', text: { content: 'Invoice' } }],
    });
    expect(body.properties.Status).toEqual({ select: { name: 'Done' } });
    expect(body.properties.Count).toEqual({ number: 2 });
    expect(JSON.stringify(body)).not.toContain('secret-token');
  });

  it('plans a patch for one page property', async () => {
    global.fetch = jest.fn(async () =>
      json({
        object: 'page',
        id: 'page-1',
        url: 'https://www.notion.so/page-1',
        created_time: '2026-01-01T00:00:00.000Z',
        properties: { Status: { id: 'status', type: 'select' } },
      }),
    ) as typeof fetch;

    const plan = (await updatePagePropertyAction.plan!(context)) as ActionPlan;

    expect(plan.calls[0].method).toBe('PATCH');
    expect(plan.calls[0].url).toBe('https://api.notion.com/v1/pages/page-1');
    expect(plan.calls[0].body).toEqual({
      properties: { Status: { select: { name: 'Done' } } },
    });
    expect(plan.calls[0].outputs).toEqual({ page_id: '$.id', url: '$.url' });
  });

  it('refuses an unsupported property type', async () => {
    global.fetch = jest.fn(async () =>
      json({
        object: 'page',
        id: 'page-1',
        created_time: '2026-01-01T00:00:00.000Z',
        properties: { Done: { id: 'done', type: 'checkbox' } },
      }),
    ) as typeof fetch;

    await expect(
      updatePagePropertyAction.plan!({
        ...context,
        inputs: { page_id: 'page-1', property: 'Done', value: 'true' },
      }),
    ).rejects.toMatchObject({ kind: 'fatal' });
  });

  it('refuses to plan when the connection has no token', async () => {
    await expect(
      createDatabaseItemAction.plan!({ ...context, credential: undefined }),
    ).rejects.toMatchObject({ kind: 'auth_expired' });
  });
});

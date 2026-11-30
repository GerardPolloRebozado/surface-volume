import { ActionError, type RunContext } from '../../workflow';
import { json, MemoryStore } from '../gmail/gmail.testing-spec';
import { databaseChoices } from './notion.choices';
import { NOTION_VERSION, type NotionPage } from './notion.client';
import {
  CURSOR_KEY,
  newDatabaseItem,
  type NewItemCursor,
} from './triggers/new-database-item.trigger';

const DB = 'db-1';
const DS = 'ds-1';

function page(id: string, created: string, title = `Row ${id}`): NotionPage {
  return {
    object: 'page',
    id,
    url: `https://www.notion.so/${id}`,
    created_time: created,
    created_by: { id: 'user-1' },
    properties: {
      Name: { id: 'title', type: 'title', title: [{ plain_text: title }] },
    },
  };
}

function makeCtx(store = new MemoryStore()): RunContext {
  return {
    inputs: { database_id: DB },
    store,
    credential: {
      id: 'c1',
      userId: 'u1',
      appId: 'notion',
      displayName: 'Workspace',
      credentials: { accessToken: 'tok' },
      status: 'active',
    },
  };
}

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: any;
};

/** Fake Notion API: `rows` are returned by the data source query in pages of `pageSize`. */
function fakeNotion(rows: NotionPage[], pageSize = 100) {
  const calls: Call[] = [];
  const fetchMock = jest.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({
      url,
      method: init?.method ?? 'GET',
      headers: init?.headers as Record<string, string>,
      body,
    });
    if (url.endsWith(`/databases/${DB}`)) {
      return json({ object: 'database', id: DB, data_sources: [{ id: DS }] });
    }
    if (url.endsWith(`/data_sources/${DS}/query`)) {
      const since: string = body.filter.created_time.on_or_after;
      const matching = rows.filter((r) => r.created_time >= since);
      const start = Number(body.start_cursor ?? 0);
      const slice = matching.slice(start, start + pageSize);
      const more = start + pageSize < matching.length;
      return json({
        results: slice,
        has_more: more,
        next_cursor: more ? String(start + pageSize) : null,
      });
    }
    throw new Error(`unexpected ${url}`);
  });
  return { fetchMock, calls };
}

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
});

describe('notion new_database_item', () => {
  it('is registered with a 120 s interval and a dynamic database select', () => {
    expect(newDatabaseItem.defaultIntervalSec).toBe(120);
    const field = newDatabaseItem.inputFields[0];
    expect(field).toMatchObject({
      key: 'database_id',
      type: 'select',
      required: true,
    });
    expect(field.dynamicChoices).toBe(databaseChoices);
  });

  it('records a baseline on the first poll without querying', async () => {
    const { fetchMock, calls } = fakeNotion([
      page('a', '2026-01-01T00:00:00.000Z'),
    ]);
    global.fetch = fetchMock as typeof fetch;
    const store = new MemoryStore();

    await expect(newDatabaseItem.poll!(makeCtx(store))).resolves.toEqual([]);

    expect(calls.some((c) => c.url.includes('/query'))).toBe(false);
    const cursor = store.data.get(CURSOR_KEY) as NewItemCursor;
    expect(cursor.ids).toEqual([]);
    expect(Number.isNaN(Date.parse(cursor.time))).toBe(false);
    expect(store.data.get(`data_source:${DB}`)).toBe(DS);
  });

  it('emits new rows oldest first and queries through the data source', async () => {
    const rows = [
      page('a', '2026-01-01T09:00:00.000Z'),
      page('b', '2026-01-01T10:00:00.000Z'),
      page('c', '2026-01-01T11:00:00.000Z'),
    ];
    const { fetchMock, calls } = fakeNotion(rows);
    global.fetch = fetchMock as typeof fetch;
    const store = new MemoryStore();
    store.data.set(CURSOR_KEY, { time: '2026-01-01T09:30:00.000Z', ids: [] });

    const events = await newDatabaseItem.poll!(makeCtx(store));

    expect(events.map((e) => e.id)).toEqual(['b', 'c']);
    expect(events[0]).toEqual({
      id: 'b',
      occurredAt: '2026-01-01T10:00:00.000Z',
      data: {
        page_id: 'b',
        url: 'https://www.notion.so/b',
        title: 'Row b',
        created_time: '2026-01-01T10:00:00.000Z',
        created_by: 'user-1',
        properties: rows[1].properties,
      },
    });

    const query = calls.find((c) => c.url.includes('/query'))!;
    expect(query.method).toBe('POST');
    expect(query.url).toBe(
      `https://api.notion.com/v1/data_sources/${DS}/query`,
    );
    expect(query.headers['Notion-Version']).toBe(NOTION_VERSION);
    expect(query.headers.Authorization).toBe('Bearer tok');
    expect(query.body).toMatchObject({
      filter: {
        timestamp: 'created_time',
        created_time: { on_or_after: '2026-01-01T09:30:00.000Z' },
      },
      sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
    });
    expect(store.data.get(CURSOR_KEY)).toEqual({
      time: '2026-01-01T11:00:00.000Z',
      ids: ['c'],
    });
  });

  it('catches a row made later in the baseline minute', async () => {
    jest.useFakeTimers({ now: new Date('2026-01-01T10:00:30.000Z') });
    try {
      const { fetchMock } = fakeNotion([page('a', '2026-01-01T10:00:00.000Z')]);
      global.fetch = fetchMock as typeof fetch;
      const store = new MemoryStore();

      await newDatabaseItem.poll(makeCtx(store));
      expect(store.data.get(CURSOR_KEY)).toEqual({
        time: '2026-01-01T10:00:00.000Z',
        ids: [],
      });
      const events = await newDatabaseItem.poll(makeCtx(store));
      expect(events.map((e) => e.id)).toEqual(['a']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('caches the data source id between polls', async () => {
    const { fetchMock, calls } = fakeNotion([]);
    global.fetch = fetchMock as typeof fetch;
    const store = new MemoryStore();

    await newDatabaseItem.poll!(makeCtx(store));
    await newDatabaseItem.poll!(makeCtx(store));

    expect(calls.filter((c) => c.url.includes('/databases/'))).toHaveLength(1);
  });

  it('skips rows already emitted in the same minute', async () => {
    const minute = '2026-01-01T10:00:00.000Z';
    const rows = [page('a', minute), page('b', minute)];
    const { fetchMock } = fakeNotion(rows);
    global.fetch = fetchMock as typeof fetch;
    const store = new MemoryStore();
    store.data.set(CURSOR_KEY, { time: minute, ids: ['a'] });

    const events = await newDatabaseItem.poll!(makeCtx(store));

    expect(events.map((e) => e.id)).toEqual(['b']);
    expect(store.data.get(CURSOR_KEY)).toEqual({
      time: minute,
      ids: ['a', 'b'],
    });
    await expect(newDatabaseItem.poll!(makeCtx(store))).resolves.toEqual([]);
  });

  it('follows pagination', async () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      page(`p${i}`, `2026-01-01T1${i}:00:00.000Z`),
    );
    const { fetchMock, calls } = fakeNotion(rows, 2);
    global.fetch = fetchMock as typeof fetch;
    const store = new MemoryStore();
    store.data.set(CURSOR_KEY, { time: '2026-01-01T00:00:00.000Z', ids: [] });

    const events = await newDatabaseItem.poll!(makeCtx(store));

    expect(events.map((e) => e.id)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
    expect(calls.filter((c) => c.url.includes('/query'))).toHaveLength(3);
  });

  it('maps 401 to auth_expired', async () => {
    global.fetch = jest.fn(async () =>
      json({ message: 'unauthorized' }, 401),
    ) as typeof fetch;
    await expect(newDatabaseItem.poll!(makeCtx())).rejects.toMatchObject({
      kind: 'auth_expired',
    });
  });

  it('maps 429 to rate_limited with Retry-After', async () => {
    global.fetch = jest.fn(async () =>
      json({ message: 'slow down' }, 429, { 'retry-after': '3' }),
    ) as typeof fetch;
    const err = await newDatabaseItem.poll!(makeCtx()).catch((e) => e);
    expect(err).toBeInstanceOf(ActionError);
    expect(err).toMatchObject({ kind: 'rate_limited', retryAfterMs: 3000 });
  });

  it('fails as auth_expired without a token', async () => {
    const ctx = makeCtx();
    ctx.credential!.credentials = {};
    await expect(newDatabaseItem.poll!(ctx)).rejects.toMatchObject({
      kind: 'auth_expired',
    });
  });
});

describe('notion databaseChoices', () => {
  it('lists each database once, labelled by its data source title', async () => {
    const calls: any[] = [];
    global.fetch = jest.fn(async (_url: string | URL, init?: RequestInit) => {
      calls.push(JSON.parse(String(init!.body)));
      return json({
        results: [
          {
            object: 'data_source',
            id: 's1',
            title: [{ plain_text: 'Bug reports' }],
            parent: { type: 'database_id', database_id: 'd1' },
          },
          {
            object: 'data_source',
            id: 's2',
            title: [{ plain_text: 'Bug archive' }],
            parent: { type: 'database_id', database_id: 'd1' },
          },
          {
            object: 'data_source',
            id: 's3',
            title: [],
            parent: { type: 'database_id', database_id: 'd2' },
          },
        ],
        has_more: false,
        next_cursor: null,
      });
    }) as typeof fetch;

    await expect(databaseChoices(makeCtx())).resolves.toEqual([
      { value: 'd1', label: 'Bug reports' },
      { value: 'd2', label: 'Untitled' },
    ]);
    expect(calls[0].filter).toEqual({
      property: 'object',
      value: 'data_source',
    });
  });
});

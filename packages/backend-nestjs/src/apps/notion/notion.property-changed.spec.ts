import type { RunContext } from '../../workflow';
import { json, MemoryStore } from '../gmail/gmail.testing-spec';
import { propertyChoices } from './notion.choices';
import type { NotionPage, NotionProperty } from './notion.client';
import {
  databaseItemPropertyChanged as trigger,
  STATE_KEY,
  type PropertyChangeState,
} from './triggers/database-item-property-changed.trigger';

const DB = 'db-1';
const DS = 'ds-1';
const STATUS_ID = '%3AsT%3D';
const TAGS_ID = 'tg%7C';
const T0 = '2026-01-01T09:00:00.000Z';
const BASELINE_NOW = '2026-01-01T10:00:30.000Z';
const BASELINE = '2026-01-01T10:00:00.000Z';

const SCHEMA = {
  object: 'data_source',
  id: DS,
  properties: {
    Name: { id: 'title', name: 'Name', type: 'title' },
    Status: { id: STATUS_ID, name: 'Status', type: 'status' },
    Tags: { id: TAGS_ID, name: 'Tags', type: 'multi_select' },
    Notes: { id: 'nt', name: 'Notes', type: 'rich_text' },
  },
};

interface Row {
  id: string;
  title: string;
  status: string | null;
  tags: string[];
  notes: string;
  created: string;
  edited: string;
}

function toPage(row: Row): NotionPage {
  const props: Record<string, NotionProperty> = {
    Name: { id: 'title', type: 'title', title: [{ plain_text: row.title }] },
    Status: {
      id: STATUS_ID,
      type: 'status',
      status: row.status ? { name: row.status } : null,
    },
    Tags: {
      id: TAGS_ID,
      type: 'multi_select',
      multi_select: row.tags.map((name) => ({ name })),
    },
    Notes: {
      id: 'nt',
      type: 'rich_text',
      rich_text: [{ plain_text: row.notes }],
    },
  };
  return {
    object: 'page',
    id: row.id,
    url: `https://www.notion.so/${row.id}`,
    created_time: row.created,
    last_edited_time: row.edited,
    properties: props,
  };
}

function row(id: string, status: string | null, over: Partial<Row> = {}): Row {
  return {
    id,
    title: `Task ${id}`,
    status,
    tags: [],
    notes: '',
    created: T0,
    edited: T0,
    ...over,
  };
}

type Call = { url: string; method: string; body?: any };

function fakeNotion(rows: Row[], schema: unknown = SCHEMA) {
  const calls: Call[] = [];
  const fetchMock = jest.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    if (url.endsWith(`/databases/${DB}`)) {
      return json({ object: 'database', id: DB, data_sources: [{ id: DS }] });
    }
    if (url.endsWith(`/data_sources/${DS}`) && method === 'GET') {
      return json(schema);
    }
    if (url.endsWith(`/data_sources/${DS}/query`)) {
      const since: string | undefined =
        body.filter?.last_edited_time?.on_or_after;
      const results = rows
        .filter((r) => !since || r.edited >= since)
        .sort((a, b) => a.edited.localeCompare(b.edited))
        .map(toPage);
      return json({ results, has_more: false, next_cursor: null });
    }
    throw new Error(`unexpected ${method} ${url}`);
  });
  return { fetchMock, calls };
}

function makeCtx(
  inputs: Record<string, unknown>,
  store = new MemoryStore(),
): RunContext {
  return {
    inputs: { database_id: DB, ...inputs },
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

const realFetch = global.fetch;
let rows: Row[];
let calls: Call[];
let store: MemoryStore;

function setup(initial: Row[], schema?: unknown) {
  rows = initial;
  const fake = fakeNotion(rows, schema);
  calls = fake.calls;
  global.fetch = fake.fetchMock as typeof fetch;
  store = new MemoryStore();
}

function poll(inputs: Record<string, unknown>) {
  return trigger.poll(makeCtx(inputs, store));
}

/** Baseline at BASELINE_NOW, then clear the recorded calls. */
async function baseline(inputs: Record<string, unknown>) {
  jest.useFakeTimers({ now: new Date(BASELINE_NOW), doNotFake: ['nextTick'] });
  try {
    await expect(poll(inputs)).resolves.toEqual([]);
  } finally {
    jest.useRealTimers();
  }
  calls.length = 0;
}

function edit(
  id: string,
  change: Partial<Row>,
  at = '2026-01-01T10:05:00.000Z',
) {
  const target = rows.find((r) => r.id === id)!;
  Object.assign(target, change, { edited: at });
}

afterEach(() => {
  global.fetch = realFetch;
});

describe('notion database_item_property_changed', () => {
  it('declares the spec inputs', () => {
    expect(trigger.defaultIntervalSec).toBe(120);
    const [db, prop, value] = trigger.inputFields;
    expect(db).toMatchObject({
      key: 'database_id',
      type: 'select',
      required: true,
      altersDynamicFields: true,
    });
    expect(prop).toMatchObject({
      key: 'property',
      type: 'select',
      required: true,
    });
    expect(prop.dynamicChoices).toBe(propertyChoices);
    expect(value).toMatchObject({ key: 'value', type: 'string' });
    expect(value.required).toBeFalsy();
  });

  it('snapshots every row on the first poll', async () => {
    setup([row('a', 'Todo'), row('b', 'Done')]);
    await baseline({ property: STATUS_ID });

    const state = store.data.get(STATE_KEY) as PropertyChangeState;
    expect(state).toEqual({
      watching: `${DB}:${STATUS_ID}`,
      propertyId: STATUS_ID,
      baseline: BASELINE,
      time: BASELINE,
      values: { a: 'Todo', b: 'Done' },
    });
  });

  it('fires on any change of the property with old and new values', async () => {
    setup([row('a', 'Todo'), row('b', 'Todo')]);
    await baseline({ property: STATUS_ID });
    edit('a', { status: 'In progress' });

    const events = await poll({ property: STATUS_ID });

    expect(events).toEqual([
      {
        id: 'a:2026-01-01T10:05:00.000Z:In progress',
        occurredAt: '2026-01-01T10:05:00.000Z',
        data: {
          page_id: 'a',
          url: 'https://www.notion.so/a',
          title: 'Task a',
          property: 'Status',
          old_value: 'Todo',
          new_value: 'In progress',
          last_edited_time: '2026-01-01T10:05:00.000Z',
        },
      },
    ]);
    const query = calls.find((c) => c.url.endsWith('/query'))!;
    expect(query.body).toMatchObject({
      filter: {
        timestamp: 'last_edited_time',
        last_edited_time: { on_or_after: BASELINE },
      },
      sorts: [{ timestamp: 'last_edited_time', direction: 'ascending' }],
    });
    expect((store.data.get(STATE_KEY) as PropertyChangeState).time).toBe(
      '2026-01-01T10:05:00.000Z',
    );
  });

  it('ignores edits to other columns', async () => {
    setup([row('a', 'Done')]);
    await baseline({ property: STATUS_ID, value: 'Done' });
    edit('a', { notes: 'more detail' });

    await expect(poll({ property: STATUS_ID, value: 'Done' })).resolves.toEqual(
      [],
    );
  });

  it('only fires when the value becomes the target, ignoring case', async () => {
    setup([row('a', 'Todo'), row('b', 'Todo')]);
    await baseline({ property: STATUS_ID, value: 'done' });
    edit('a', { status: 'Done' });
    edit('b', { status: 'In progress' });

    const events = await poll({ property: STATUS_ID, value: 'done' });

    expect(events.map((e) => e.data.page_id)).toEqual(['a']);
    expect(events[0].data).toMatchObject({
      old_value: 'Todo',
      new_value: 'Done',
    });
  });

  it('does not fire again when the same minute is re-fetched', async () => {
    setup([row('a', 'Todo')]);
    await baseline({ property: STATUS_ID });
    edit('a', { status: 'Done' });

    expect(await poll({ property: STATUS_ID })).toHaveLength(1);
    await expect(poll({ property: STATUS_ID })).resolves.toEqual([]);
  });

  it('for multi-select, fires when the target tag is added', async () => {
    setup([
      row('a', null, { tags: ['bug'] }),
      row('b', null, { tags: ['urgent'] }),
    ]);
    await baseline({ property: TAGS_ID, value: 'Urgent' });
    edit('a', { tags: ['bug', 'urgent'] });
    edit('b', { tags: ['urgent', 'ui'] });

    const events = await poll({ property: TAGS_ID, value: 'Urgent' });

    expect(events.map((e) => e.data)).toEqual([
      expect.objectContaining({
        page_id: 'a',
        property: 'Tags',
        old_value: 'bug',
        new_value: 'bug, urgent',
      }),
    ]);
  });

  it('treats a row created after the baseline as changing from empty', async () => {
    setup([row('a', 'Todo')]);
    await baseline({ property: STATUS_ID, value: 'Done' });
    rows.push(
      row('new', 'Done', {
        created: '2026-01-01T10:00:00.000Z',
        edited: '2026-01-01T10:00:00.000Z',
      }),
    );

    const events = await poll({ property: STATUS_ID, value: 'Done' });

    expect(events.map((e) => e.data)).toEqual([
      expect.objectContaining({
        page_id: 'new',
        old_value: '',
        new_value: 'Done',
      }),
    ]);
  });

  it('records an old row missing from the snapshot without firing', async () => {
    setup([row('a', 'Todo')]);
    await baseline({ property: STATUS_ID });
    rows.push(
      row('old', 'Done', { created: T0, edited: '2026-01-01T10:05:00.000Z' }),
    );

    await expect(poll({ property: STATUS_ID })).resolves.toEqual([]);
    edit('old', { status: 'Todo' }, '2026-01-01T10:09:00.000Z');
    const events = await poll({ property: STATUS_ID });
    expect(events[0].data).toMatchObject({
      old_value: 'Done',
      new_value: 'Todo',
    });
  });

  it('accepts the property name and stores its id', async () => {
    setup([row('a', 'Todo')]);
    await baseline({ property: 'status' });

    const state = store.data.get(STATE_KEY) as PropertyChangeState;
    expect(state.propertyId).toBe(STATUS_ID);
    edit('a', { status: 'Done' });
    expect(await poll({ property: 'status' })).toHaveLength(1);
  });

  it('re-baselines when the watched property changes', async () => {
    setup([row('a', 'Todo', { tags: ['bug'] })]);
    await baseline({ property: STATUS_ID });
    edit('a', { tags: ['bug', 'ui'] });

    await expect(poll({ property: TAGS_ID })).resolves.toEqual([]);
    const state = store.data.get(STATE_KEY) as PropertyChangeState;
    expect(state.propertyId).toBe(TAGS_ID);
    expect(state.values).toEqual({ a: ['bug', 'ui'] });
  });

  it('fails as fatal for an unknown property', async () => {
    setup([row('a', 'Todo')]);
    await expect(poll({ property: 'Nope' })).rejects.toMatchObject({
      kind: 'fatal',
    });
  });

  it('fails as fatal when the watched property was deleted', async () => {
    setup([row('a', 'Todo')]);
    await baseline({ property: STATUS_ID });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { Status: _deleted, ...rest } = SCHEMA.properties;
    edit('a', { notes: 'touched' });
    const page = toPage(rows[0]);
    delete page.properties!.Status;
    global.fetch = jest.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/query')) {
        return json({ results: [page], has_more: false, next_cursor: null });
      }
      if (
        (init?.method ?? 'GET') === 'GET' &&
        url.endsWith(`/data_sources/${DS}`)
      ) {
        return json({ ...SCHEMA, properties: rest });
      }
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;

    await expect(poll({ property: STATUS_ID })).rejects.toMatchObject({
      kind: 'fatal',
    });
  });
});

describe('notion propertyChoices', () => {
  it('lists the database properties by id', async () => {
    setup([]);
    await expect(
      propertyChoices(makeCtx({ property: undefined })),
    ).resolves.toEqual([
      { value: 'title', label: 'Name (title)' },
      { value: STATUS_ID, label: 'Status (status)' },
      { value: TAGS_ID, label: 'Tags (multi_select)' },
      { value: 'nt', label: 'Notes (rich_text)' },
    ]);
  });

  it('needs a database first', async () => {
    setup([]);
    const ctx = makeCtx({});
    ctx.inputs.database_id = '';
    await expect(propertyChoices(ctx)).rejects.toMatchObject({ kind: 'fatal' });
  });
});

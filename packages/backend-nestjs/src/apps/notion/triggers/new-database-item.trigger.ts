import { ActionError } from '../../../workflow';
import type {
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import {
  getAccessToken,
  queryPagesCreatedSince,
  retrieveDatabase,
} from '../notion.client';
import { databaseChoices } from '../notion.choices';
import { pageOutputFields, pageSample } from '../notion.outputs';
import { toPageEvent } from '../notion.parse';

export const CURSOR_KEY = 'cursor';
export const MAX_PAGES = 5;

/**
 * `time` is the newest created_time seen. Notion rounds created_time to the
 * minute, so we query `on_or_after` it and skip the `ids` already emitted at it.
 */
export interface NewItemCursor {
  time: string;
  ids: string[];
}

function databaseId(ctx: RunContext): string {
  const value = ctx.inputs?.database_id;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ActionError('database_id is required', 'fatal');
  }
  return value.trim();
}

async function resolveDataSource(
  ctx: RunContext,
  token: string,
  dbId: string,
): Promise<string> {
  const key = `data_source:${dbId}`;
  const cached = await ctx.store.get<string>(key);
  if (cached) return cached;
  const database = await retrieveDatabase(token, dbId);
  const id = database.data_sources?.[0]?.id;
  if (!id) {
    throw new ActionError(
      `Notion database ${dbId} has no data source`,
      'fatal',
    );
  }
  await ctx.store.set(key, id);
  return id;
}

export const newDatabaseItem: PollingTrigger = {
  key: 'new_database_item',
  name: 'New item in database',
  description: 'Fires when a page (row) is added to a Notion database.',
  type: 'polling',
  defaultIntervalSec: 120,
  inputFields: [
    {
      key: 'database_id',
      label: 'Database',
      type: 'select',
      required: true,
      dynamicChoices: databaseChoices,
      helpText: 'Only databases shared with the integration are listed.',
    },
  ],
  outputFields: pageOutputFields,
  sample: pageSample,

  async poll(ctx: RunContext): Promise<TriggerEvent[]> {
    const token = getAccessToken(ctx);
    const dbId = databaseId(ctx);
    const dataSourceId = await resolveDataSource(ctx, token, dbId);
    const cursor = await ctx.store.get<NewItemCursor>(CURSOR_KEY);

    if (cursor === undefined) {
      // Truncate to the minute: Notion rounds created_time down
      const now = new Date();
      now.setUTCSeconds(0, 0);
      await ctx.store.set(CURSOR_KEY, {
        time: now.toISOString(),
        ids: [],
      } satisfies NewItemCursor);
      return [];
    }

    const { pages } = await queryPagesCreatedSince(
      token,
      dataSourceId,
      cursor.time,
      MAX_PAGES,
    );
    const seen = new Set(cursor.ids);
    const fresh = pages.filter((page) => !seen.has(page.id));
    if (fresh.length === 0) return [];

    const latest = fresh.reduce(
      (max, page) => (page.created_time > max ? page.created_time : max),
      cursor.time,
    );
    const latestIds = fresh
      .filter((page) => page.created_time === latest)
      .map((page) => page.id);
    await ctx.store.set(CURSOR_KEY, {
      time: latest,
      ids: latest === cursor.time ? [...cursor.ids, ...latestIds] : latestIds,
    } satisfies NewItemCursor);

    return fresh.map(toPageEvent);
  },
};

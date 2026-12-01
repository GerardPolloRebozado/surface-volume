import { ActionError } from '../../workflow';
import type { RunContext } from '../../workflow';
import { retrieveDatabase, retrieveDataSource } from './notion.client';

/** The `database_id` input, trimmed; fails as fatal when empty. */
export function databaseId(ctx: RunContext): string {
  const value = ctx.inputs?.database_id;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ActionError('database_id is required', 'fatal');
  }
  return value.trim();
}

/**
 * Since Notion API 2025-09-03 rows live in a database's data sources. Returns
 * the first one's id, cached in the store per database.
 */
export async function resolveDataSource(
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

/**
 * Now, truncated to the minute. Notion rounds created_time and
 * last_edited_time down to the minute, so baselines must be too.
 */
export function nowToMinute(): string {
  const now = new Date();
  now.setUTCSeconds(0, 0);
  return now.toISOString();
}

export interface ResolvedProperty {
  id: string;
  name: string;
  type: string;
}

/**
 * Finds a property of the data source by id (as stored by the picker) or, for
 * hand-typed input, by name ignoring case. Undefined when it does not exist.
 */
export async function resolveProperty(
  token: string,
  dataSourceId: string,
  input: string,
): Promise<ResolvedProperty | undefined> {
  const schema = await retrieveDataSource(token, dataSourceId);
  const props = Object.entries(schema.properties ?? {}).map(([name, p]) => ({
    id: p.id,
    name: p.name ?? name,
    type: p.type,
  }));
  const decoded = safeDecode(input);
  const lower = input.toLowerCase();
  return (
    props.find((p) => p.id === input || safeDecode(p.id) === decoded) ??
    props.find((p) => p.name.toLowerCase() === lower)
  );
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

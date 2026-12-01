import type { RunContext } from '../../workflow';
import {
  getAccessToken,
  retrieveDataSource,
  searchDataSources,
} from './notion.client';
import { databaseId, resolveDataSource } from './notion.datasource';
import { plainText } from './notion.parse';

export interface Choice {
  value: string;
  label: string;
}

/** Databases shared with the integration, found through their data sources. */
export async function databaseChoices(ctx: RunContext): Promise<Choice[]> {
  const sources = await searchDataSources(getAccessToken(ctx));
  const byDatabase = new Map<string, string>();
  for (const source of sources) {
    const databaseId = source.parent?.database_id;
    if (!databaseId || byDatabase.has(databaseId)) continue;
    byDatabase.set(databaseId, plainText(source.title) || 'Untitled');
  }
  return [...byDatabase].map(([value, label]) => ({ value, label }));
}

/** Properties of the selected database (needs `database_id` in the inputs). */
export async function propertyChoices(ctx: RunContext): Promise<Choice[]> {
  const token = getAccessToken(ctx);
  const dataSourceId = await resolveDataSource(ctx, token, databaseId(ctx));
  const schema = await retrieveDataSource(token, dataSourceId);
  return Object.entries(schema.properties ?? {}).map(([name, prop]) => ({
    value: prop.id,
    label: `${prop.name ?? name} (${prop.type})`,
  }));
}

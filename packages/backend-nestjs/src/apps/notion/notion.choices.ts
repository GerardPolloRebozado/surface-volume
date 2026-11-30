import type { RunContext } from '../../workflow';
import { getAccessToken, searchDataSources } from './notion.client';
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

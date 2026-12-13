import { ActionError, type VerifiedCredential } from '../../workflow';
import type { RunContext } from '../../workflow';

export const NOTION_API = 'https://api.notion.com/v1';
/** Since 2025-09-03 databases contain data sources; queries go through those. */
export const NOTION_VERSION = '2025-09-03';

export interface NotionRichText {
  plain_text?: string;
}

export interface NotionProperty {
  id?: string;
  type?: string;
  title?: NotionRichText[];
  [key: string]: unknown;
}

export interface NotionPage {
  object: 'page';
  id: string;
  url?: string;
  created_time: string;
  last_edited_time?: string;
  created_by?: { id?: string };
  properties?: Record<string, NotionProperty>;
}

export interface NotionDataSource {
  object: 'data_source';
  id: string;
  title?: NotionRichText[];
  parent?: { type?: string; database_id?: string };
}

export interface NotionDataSourceSchema {
  object: 'data_source';
  id: string;
  properties?: Record<string, { id: string; name?: string; type: string }>;
}

export interface NotionDatabase {
  object: 'database';
  id: string;
  title?: NotionRichText[];
  data_sources?: { id: string; name?: string }[];
}

interface ListResponse<T> {
  results: T[];
  has_more?: boolean;
  next_cursor?: string | null;
}

interface NotionMe {
  id?: unknown;
  name?: unknown;
  bot?: { workspace_name?: unknown };
}

export async function verifyNotion(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const token = credentials.accessToken;
  if (typeof token !== 'string' || token.length === 0) {
    throw new ActionError('Missing Notion access token', 'auth_expired');
  }
  const me = await notionFetch<NotionMe>(token, 'GET', '/users/me');
  if (typeof me.id !== 'string' || me.id.length === 0) {
    throw new ActionError('Notion missed the account id', 'fatal');
  }
  const workspace = me.bot?.workspace_name;
  const name = me.name;
  const displayName =
    typeof workspace === 'string' && workspace.length > 0
      ? workspace
      : typeof name === 'string' && name.length > 0
        ? name
        : 'Notion';
  return { externalAccountId: me.id, displayName };
}

/** Reads the OAuth access token from the run context, or fails as auth_expired. */
export function getAccessToken(ctx: RunContext): string {
  const token = ctx.credential?.credentials?.accessToken;
  if (typeof token !== 'string' || token.length === 0) {
    throw new ActionError('Missing Notion access token', 'auth_expired');
  }
  return token;
}

export async function notionFetch<T>(
  token: string,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${NOTION_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': NOTION_VERSION,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    throw new ActionError(
      `Notion request failed: ${(err as Error).message}`,
      'retryable',
    );
  }
  if (res.ok) {
    return (await res.json()) as T;
  }
  const detail = await res.text().catch(() => '');
  const message = `Notion API ${res.status}: ${detail}`.trim();
  if (res.status === 401 || res.status === 403) {
    throw new ActionError(message, 'auth_expired');
  }
  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after'));
    throw new ActionError(
      message,
      'rate_limited',
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : undefined,
    );
  }
  if (res.status >= 500) throw new ActionError(message, 'retryable');
  throw new ActionError(message, 'fatal');
}

export function retrieveDatabase(
  token: string,
  databaseId: string,
): Promise<NotionDatabase> {
  return notionFetch<NotionDatabase>(
    token,
    'GET',
    `/databases/${encodeURIComponent(databaseId)}`,
  );
}

export interface PageQueryResult {
  pages: NotionPage[];
  /** false when `maxPages` was reached and more results exist. */
  complete: boolean;
}

export function retrieveDataSource(
  token: string,
  dataSourceId: string,
): Promise<NotionDataSourceSchema> {
  return notionFetch<NotionDataSourceSchema>(
    token,
    'GET',
    `/data_sources/${encodeURIComponent(dataSourceId)}`,
  );
}

export interface DataSourceQuery {
  filter?: unknown;
  sorts?: unknown[];
  maxPages?: number;
}

/** Queries a data source, following `next_cursor` for at most `maxPages` pages. */
export async function queryDataSource(
  token: string,
  dataSourceId: string,
  { filter, sorts, maxPages = 5 }: DataSourceQuery = {},
): Promise<PageQueryResult> {
  const pages: NotionPage[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const body = await notionFetch<ListResponse<NotionPage>>(
      token,
      'POST',
      `/data_sources/${encodeURIComponent(dataSourceId)}/query`,
      {
        ...(filter ? { filter } : {}),
        ...(sorts ? { sorts } : {}),
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      },
    );
    pages.push(...body.results.filter((r) => r.object === 'page'));
    cursor = body.has_more ? (body.next_cursor ?? undefined) : undefined;
    if (!cursor) return { pages, complete: true };
  }
  return { pages, complete: false };
}

/** Pages of a data source created on or after `since`, oldest first. */
export function queryPagesCreatedSince(
  token: string,
  dataSourceId: string,
  since: string,
  maxPages = 5,
): Promise<PageQueryResult> {
  return queryDataSource(token, dataSourceId, {
    filter: { timestamp: 'created_time', created_time: { on_or_after: since } },
    sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
    maxPages,
  });
}

/** Every data source shared with the integration. */
export async function searchDataSources(
  token: string,
  maxPages = 10,
): Promise<NotionDataSource[]> {
  const sources: NotionDataSource[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const body = await notionFetch<ListResponse<NotionDataSource>>(
      token,
      'POST',
      '/search',
      {
        filter: { property: 'object', value: 'data_source' },
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      },
    );
    sources.push(...body.results.filter((r) => r.object === 'data_source'));
    cursor = body.has_more ? (body.next_cursor ?? undefined) : undefined;
    if (!cursor) break;
  }
  return sources;
}

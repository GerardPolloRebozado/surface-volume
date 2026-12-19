import {
  ActionError,
  type ActionDefinition,
  type RunContext,
} from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import {
  NOTION_API,
  getAccessToken,
  retrieveDataSource,
} from '../notion.client';
import { databaseChoices } from '../notion.choices';
import { databaseId, resolveDataSource } from '../notion.datasource';
import {
  notionPropertyValue,
  notionWriteHeaders,
  readProperties,
  requiredText,
} from './notion-write';

export const createDatabaseItemAction: ActionDefinition = {
  key: 'create_database_item',
  name: 'Create a database item',
  description: 'Adds one page to a Notion database.',
  inputFields: [
    {
      key: 'database_id',
      label: 'Database',
      type: 'select',
      required: true,
      dynamicChoices: databaseChoices,
    },
    { key: 'title', label: 'Title', type: 'string', required: true },
    {
      key: 'properties',
      label: 'Properties',
      type: 'json',
      required: false,
      helpText: 'Extra properties, keyed by property name.',
    },
  ],
  outputFields: [
    { key: 'page_id', label: 'Page ID', type: 'string' },
    { key: 'url', label: 'URL', type: 'string' },
  ],
  sample: {
    page_id: 'page-1',
    url: 'https://www.notion.so/page-1',
  },

  async plan(ctx): Promise<ActionPlan> {
    const token = getAccessToken(ctx);
    const dbId = databaseId(ctx);
    const title = requiredText(ctx.inputs?.title, 'title');
    const dataSourceId = await resolveDataSource(ctx, token, dbId);
    const schema = await retrieveDataSource(token, dataSourceId);
    return {
      calls: [
        {
          id: 'create_page',
          method: 'POST',
          url: `${NOTION_API}/pages`,
          headers: notionWriteHeaders(token),
          body: {
            parent: { type: 'data_source_id', data_source_id: dataSourceId },
            properties: pageProperties(schema.properties, title, ctx),
          },
          outputs: { page_id: '$.id', url: '$.url' },
        },
      ],
    };
  },

  async run() {
    throw new Error('The Notion action is executed by the worker');
  },
};

function pageProperties(
  schema:
    Record<string, { id: string; name?: string; type: string }> | undefined,
  title: string,
  ctx: RunContext,
): Record<string, unknown> {
  const properties = schema ?? {};
  const titleName = Object.entries(properties).find(
    ([, prop]) => prop.type === 'title',
  )?.[0];
  if (!titleName) {
    throw new ActionError('Notion database has no title property', 'fatal');
  }
  const body: Record<string, unknown> = {
    [titleName]: notionPropertyValue('title', title),
  };
  for (const [key, value] of Object.entries(
    readProperties(ctx.inputs?.properties),
  )) {
    const match = findProperty(properties, key);
    if (match.name === titleName) continue;
    body[match.name] = notionPropertyValue(match.type, value);
  }
  return body;
}

function findProperty(
  properties: Record<string, { id: string; name?: string; type: string }>,
  key: string,
): { name: string; type: string } {
  const direct = properties[key];
  if (direct) return { name: key, type: direct.type };
  const lower = key.toLowerCase();
  for (const [name, prop] of Object.entries(properties)) {
    if (prop.id === key || (prop.name ?? name).toLowerCase() === lower) {
      return { name, type: prop.type };
    }
  }
  throw new ActionError(`Unknown Notion property ${key}`, 'fatal');
}

import { ActionError, type ActionDefinition } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import {
  NOTION_API,
  type NotionPage,
  getAccessToken,
  notionFetch,
} from '../notion.client';
import {
  notionPropertyValue,
  notionWriteHeaders,
  requiredText,
} from './notion-write';

export const updatePagePropertyAction: ActionDefinition = {
  key: 'update_page_property',
  name: 'Update a page property',
  description: 'Sets one property on an existing Notion page.',
  inputFields: [
    {
      key: 'page_id',
      label: 'Page ID',
      type: 'string',
      required: true,
      helpText: 'Usually mapped from a Notion trigger.',
    },
    { key: 'property', label: 'Property', type: 'string', required: true },
    { key: 'value', label: 'Value', type: 'string', required: true },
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
    const pageId = requiredText(ctx.inputs?.page_id, 'page_id');
    const property = requiredText(ctx.inputs?.property, 'property');
    const value = requiredText(ctx.inputs?.value, 'value');
    const page = await notionFetch<NotionPage>(
      token,
      'GET',
      `/pages/${encodeURIComponent(pageId)}`,
    );
    const match = findProperty(page, property);
    return {
      calls: [
        {
          id: 'update_page',
          method: 'PATCH',
          url: `${NOTION_API}/pages/${encodeURIComponent(pageId)}`,
          headers: notionWriteHeaders(token),
          body: {
            properties: {
              [match.name]: notionPropertyValue(match.type, value),
            },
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

function findProperty(
  page: NotionPage,
  input: string,
): { name: string; type: string } {
  const properties = page.properties ?? {};
  const direct = properties[input];
  if (direct?.type) return { name: input, type: direct.type };
  const lower = input.toLowerCase();
  for (const [name, prop] of Object.entries(properties)) {
    if (prop.id === input || name.toLowerCase() === lower) {
      if (!prop.type) break;
      return { name, type: prop.type };
    }
  }
  throw new ActionError(`Unknown Notion property ${input}`, 'fatal');
}

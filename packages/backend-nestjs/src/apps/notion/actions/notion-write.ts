import { ActionError } from '../../../workflow';
import { bearerJsonHeaders } from '../../shared/http';
import { NOTION_VERSION } from '../notion.client';

export { requiredText } from '../../shared/inputs';

export function notionWriteHeaders(token: string): Record<string, string> {
  return {
    ...bearerJsonHeaders(token),
    'Notion-Version': NOTION_VERSION,
  };
}

export function findNotionProperty(
  properties: Record<string, { id?: string; name?: string; type?: string }>,
  key: string,
): { name: string; type: string } {
  const direct = properties[key];
  if (direct?.type) return { name: key, type: direct.type };
  const lower = key.toLowerCase();
  for (const [name, prop] of Object.entries(properties)) {
    const propName = prop.name ?? name;
    if (prop.id === key || propName.toLowerCase() === lower) {
      if (!prop.type) continue;
      return { name, type: prop.type };
    }
  }
  throw new ActionError(`Unknown Notion property ${key}`, 'fatal');
}

export function notionPropertyValue(
  type: string,
  value: string,
): Record<string, unknown> {
  if (type === 'title') {
    return { title: [{ type: 'text', text: { content: value } }] };
  }
  if (type === 'rich_text') {
    return { rich_text: [{ type: 'text', text: { content: value } }] };
  }
  if (type === 'number') {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      throw new ActionError(`${value} is not a number`, 'fatal');
    }
    return { number };
  }
  if (type === 'select') return { select: { name: value } };
  if (type === 'url') return { url: value };
  throw new ActionError(`Unsupported Notion property type ${type}`, 'fatal');
}

export function readProperties(value: unknown): Record<string, string> {
  if (value === undefined || value === null || value === '') return {};
  const parsed = typeof value === 'string' ? parseJson(value) : value;
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ActionError('properties must be an object', 'fatal');
  }
  const properties: Record<string, string> = {};
  for (const [key, item] of Object.entries(parsed)) {
    if (typeof item === 'string') properties[key] = item;
    else if (typeof item === 'number' && Number.isFinite(item)) {
      properties[key] = String(item);
    } else {
      throw new ActionError(
        `properties.${key} must be text or a number`,
        'fatal',
      );
    }
  }
  return properties;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new ActionError('properties is not JSON', 'fatal');
  }
}

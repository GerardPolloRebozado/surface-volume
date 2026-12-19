import { ActionError } from '../../../workflow';
import { NOTION_VERSION } from '../notion.client';

export function notionWriteHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'Notion-Version': NOTION_VERSION,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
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

export function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ActionError(`Missing ${field}`, 'fatal');
  }
  return value.trim();
}

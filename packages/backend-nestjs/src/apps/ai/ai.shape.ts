import { ActionError } from '../../workflow/actions.types';
import type { OutputField } from '../../workflow/fields.types';

export const META_KEY = 'meta';
export const MAX_DECLARED_FIELDS = 20;
export const MAX_CATEGORIES = 50;

export type DeclaredType = 'string' | 'number' | 'boolean' | 'list';

export interface DeclaredField {
  key: string;
  type: DeclaredType;
  description?: string;
  choices?: string[];
}

export class ShapeError extends Error {}

const KEY_PATTERN = /^[a-z][a-zA-Z0-9_]{0,63}$/;
const TYPES = new Set<DeclaredType>(['string', 'number', 'boolean', 'list']);

function listFrom(value: unknown, label: string): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === '') return [];
    if (text.includes('{{')) {
      throw new ShapeError(
        `${label} must be written out in the workflow; it cannot come from a {{ }} reference`,
      );
    }
    if (text.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        throw new ShapeError(`${label} is not valid JSON`);
      }
    }
    return text
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  if (value === undefined || value === null) return [];
  throw new ShapeError(`${label} must be a list`);
}

export function parseCategories(value: unknown): string[] {
  const items = listFrom(value, 'categories');
  const categories = items.map((item) => {
    if (typeof item !== 'string' || item.trim() === '') {
      throw new ShapeError('Every category must be a non-empty string');
    }
    return item.trim();
  });
  if (new Set(categories).size !== categories.length) {
    throw new ShapeError('Categories must be unique');
  }
  if (categories.length > MAX_CATEGORIES) {
    throw new ShapeError(`At most ${MAX_CATEGORIES} categories are allowed`);
  }
  return categories;
}

export function parseDeclaredFields(value: unknown): DeclaredField[] {
  const items = listFrom(value, 'fields');
  const fields = items.map((item, index): DeclaredField => {
    const raw =
      typeof item === 'string'
        ? { key: item, type: 'string' }
        : (item as Record<string, unknown> | null);
    if (!raw || typeof raw !== 'object') {
      throw new ShapeError(`Field ${index + 1} must be an object`);
    }
    const key = raw.key;
    const type = raw.type ?? 'string';
    if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
      throw new ShapeError(
        `Field ${index + 1} needs a key that starts with a lowercase letter and uses letters, digits or _`,
      );
    }
    if (key === META_KEY) {
      throw new ShapeError(`"${META_KEY}" is reserved and cannot be declared`);
    }
    if (typeof type !== 'string' || !TYPES.has(type as DeclaredType)) {
      throw new ShapeError(
        `Field ${key} has type "${String(type)}"; use string, number, boolean or list`,
      );
    }
    const description =
      typeof raw.description === 'string' && raw.description.trim() !== ''
        ? raw.description.trim()
        : undefined;
    return { key, type: type as DeclaredType, description };
  });

  if (new Set(fields.map((field) => field.key)).size !== fields.length) {
    throw new ShapeError('Field keys must be unique');
  }
  if (fields.length > MAX_DECLARED_FIELDS) {
    throw new ShapeError(`At most ${MAX_DECLARED_FIELDS} fields are allowed`);
  }
  return fields;
}

function propertySchema(field: DeclaredField): Record<string, unknown> {
  const base: Record<string, unknown> =
    field.type === 'list'
      ? { type: 'array', items: { type: 'string' } }
      : { type: field.type };
  if (field.choices) base.enum = field.choices;
  if (field.description) base.description = field.description;
  return base;
}

export function toJsonSchema(fields: DeclaredField[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: Object.fromEntries(
      fields.map((field) => [field.key, propertySchema(field)]),
    ),
    required: fields.map((field) => field.key),
    additionalProperties: false,
  };
}

export function emptyValue(type: DeclaredType): unknown {
  switch (type) {
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'list':
      return [];
    default:
      return '';
  }
}

function matches(field: DeclaredField, value: unknown): boolean {
  switch (field.type) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'list':
      return (
        Array.isArray(value) && value.every((item) => typeof item === 'string')
      );
    default:
      return (
        typeof value === 'string' &&
        (!field.choices || field.choices.includes(value))
      );
  }
}

export function checkOutput(
  fields: DeclaredField[],
  output: Record<string, unknown>,
): Record<string, unknown> {
  const checked: Record<string, unknown> = {};
  for (const field of fields) {
    const value = output[field.key];
    if (!matches(field, value)) {
      const expected = field.choices
        ? `one of ${field.choices.join(', ')}`
        : field.type === 'list'
          ? 'a list of strings'
          : `a ${field.type}`;
      throw new ActionError(
        `Model output did not match the declared shape: ${field.key} must be ${expected}`,
        'fatal',
      );
    }
    checked[field.key] = value;
  }
  return checked;
}

export function toOutputFields(fields: DeclaredField[]): OutputField[] {
  return [
    ...fields.map((field) => ({
      key: field.key,
      label: field.description ?? field.key,
      type: field.type === 'list' ? ('json' as const) : field.type,
    })),
    { key: META_KEY, label: 'AI call details', type: 'json' as const },
  ];
}

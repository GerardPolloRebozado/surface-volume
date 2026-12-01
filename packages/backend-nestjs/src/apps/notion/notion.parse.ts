import type { TriggerEvent } from '../../workflow';
import type {
  NotionPage,
  NotionProperty,
  NotionRichText,
} from './notion.client';

export function plainText(rich: NotionRichText[] | undefined): string {
  return (rich ?? []).map((part) => part.plain_text ?? '').join('');
}

/** Plain text of the page's title property (every database row has exactly one). */
export function pageTitle(page: NotionPage): string {
  const title = Object.values(page.properties ?? {}).find(
    (prop) => prop.type === 'title',
  );
  return plainText(title?.title);
}

export function toPageEvent(page: NotionPage): TriggerEvent {
  return {
    id: page.id,
    occurredAt: page.created_time,
    data: {
      page_id: page.id,
      url: page.url ?? '',
      title: pageTitle(page),
      created_time: page.created_time,
      created_by: page.created_by?.id ?? '',
      properties: page.properties ?? {},
    },
  };
}

/**
 * A property value reduced to something comparable. `list` is set for
 * multi-valued types (multi_select, people, relation, files) so a filter can
 * ask "was X added?"; `text` is what users see in old_value/new_value.
 */
export interface NormalizedValue {
  text: string;
  list?: string[];
}

type Obj = Record<string, unknown>;

function str(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'string' ? value : String(value as number);
}

function nameOf(item: unknown): string {
  const obj = (item ?? {}) as Obj;
  return str(obj.name) || str(obj.id);
}

function dateText(value: unknown): string {
  const date = value as { start?: string; end?: string | null } | null;
  if (!date?.start) return '';
  return date.end ? `${date.start} → ${date.end}` : date.start;
}

function asList(items: unknown, pick: (item: unknown) => string): string[] {
  return (Array.isArray(items) ? items : []).map(pick).filter(Boolean).sort();
}

export function propertyValue(
  prop: NotionProperty | undefined,
): NormalizedValue {
  if (!prop?.type) return { text: '' };
  const raw = prop[prop.type];
  let list: string[] | undefined;
  switch (prop.type) {
    case 'title':
    case 'rich_text':
      return { text: plainText(raw as NotionRichText[]) };
    case 'select':
    case 'status':
      return { text: str((raw as Obj | null)?.name) };
    case 'multi_select':
    case 'people':
    case 'files':
      list = asList(raw, nameOf);
      break;
    case 'relation':
      list = asList(raw, (item) => str((item as Obj).id));
      break;
    case 'number':
    case 'url':
    case 'email':
    case 'phone_number':
    case 'created_time':
    case 'last_edited_time':
      return { text: str(raw) };
    case 'checkbox':
      return { text: raw ? 'true' : 'false' };
    case 'date':
      return { text: dateText(raw) };
    case 'created_by':
    case 'last_edited_by':
      return { text: nameOf(raw) };
    case 'unique_id': {
      const id = (raw ?? {}) as { prefix?: string | null; number?: number };
      if (id.number === undefined || id.number === null) return { text: '' };
      return { text: id.prefix ? `${id.prefix}-${id.number}` : str(id.number) };
    }
    case 'formula': {
      const formula = (raw ?? {}) as Obj;
      const type = str(formula.type);
      if (type === 'date') return { text: dateText(formula.date) };
      if (type === 'boolean')
        return { text: formula.boolean ? 'true' : 'false' };
      return { text: str(formula[type]) };
    }
    default:
      return {
        text: raw === null || raw === undefined ? '' : JSON.stringify(raw),
      };
  }
  return { text: list.join(', '), list };
}

/** The page's property with this id, and the name it currently has. */
export function findProperty(
  page: NotionPage,
  propertyId: string,
): { name: string; prop: NotionProperty } | undefined {
  for (const [name, prop] of Object.entries(page.properties ?? {})) {
    if (prop.id === propertyId) return { name, prop };
  }
  return undefined;
}

export function toPropertyChangeEvent(
  page: NotionPage,
  property: string,
  oldValue: string,
  newValue: string,
): TriggerEvent {
  const edited = page.last_edited_time ?? page.created_time;
  return {
    id: `${page.id}:${edited}:${newValue}`,
    occurredAt: edited,
    data: {
      page_id: page.id,
      url: page.url ?? '',
      title: pageTitle(page),
      property,
      old_value: oldValue,
      new_value: newValue,
      last_edited_time: edited,
    },
  };
}

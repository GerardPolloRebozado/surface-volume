import type { TriggerEvent } from '../../workflow';
import type { NotionPage, NotionRichText } from './notion.client';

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

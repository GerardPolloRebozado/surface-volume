import type { NotionPage } from './notion.client';
import { pageTitle, toPageEvent } from './notion.parse';

const base: NotionPage = {
  object: 'page',
  id: 'p1',
  created_time: '2026-01-01T00:00:00.000Z',
};

describe('notion parse', () => {
  it('joins the rich text of the title property', () => {
    expect(
      pageTitle({
        ...base,
        properties: {
          Status: { type: 'status' },
          Task: {
            type: 'title',
            title: [{ plain_text: 'Fix ' }, { plain_text: 'login' }],
          },
        },
      }),
    ).toBe('Fix login');
  });

  it('returns an empty title when there is none', () => {
    expect(pageTitle(base)).toBe('');
    expect(
      pageTitle({
        ...base,
        properties: { Name: { type: 'title', title: [] } },
      }),
    ).toBe('');
  });

  it('fills defaults for missing fields', () => {
    expect(toPageEvent(base).data).toEqual({
      page_id: 'p1',
      url: '',
      title: '',
      created_time: '2026-01-01T00:00:00.000Z',
      created_by: '',
      properties: {},
    });
  });
});

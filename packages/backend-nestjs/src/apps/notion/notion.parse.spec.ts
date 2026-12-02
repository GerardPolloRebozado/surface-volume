import type { NotionPage, NotionProperty } from './notion.client';
import {
  pageTitle,
  propertyValue,
  toPageEvent,
  type NormalizedValue,
} from './notion.parse';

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

describe('notion propertyValue', () => {
  const cases: [string, NotionProperty | undefined, NormalizedValue][] = [
    ['missing', undefined, { text: '' }],
    [
      'title',
      { type: 'title', title: [{ plain_text: 'A' }, { plain_text: 'b' }] },
      { text: 'Ab' },
    ],
    ['rich_text', { type: 'rich_text', rich_text: [] }, { text: '' }],
    ['select', { type: 'select', select: { name: 'High' } }, { text: 'High' }],
    ['empty select', { type: 'select', select: null }, { text: '' }],
    ['status', { type: 'status', status: { name: 'Done' } }, { text: 'Done' }],
    [
      'multi_select',
      { type: 'multi_select', multi_select: [{ name: 'ui' }, { name: 'bug' }] },
      { text: 'bug, ui', list: ['bug', 'ui'] },
    ],
    [
      'people',
      { type: 'people', people: [{ id: 'u2' }, { id: 'u1', name: 'Ana' }] },
      { text: 'Ana, u2', list: ['Ana', 'u2'] },
    ],
    [
      'relation',
      { type: 'relation', relation: [{ id: 'p2' }, { id: 'p1' }] },
      { text: 'p1, p2', list: ['p1', 'p2'] },
    ],
    [
      'files',
      { type: 'files', files: [{ name: 'spec.pdf' }] },
      { text: 'spec.pdf', list: ['spec.pdf'] },
    ],
    ['number', { type: 'number', number: 3.5 }, { text: '3.5' }],
    ['empty number', { type: 'number', number: null }, { text: '' }],
    ['checkbox', { type: 'checkbox', checkbox: true }, { text: 'true' }],
    ['unchecked', { type: 'checkbox', checkbox: false }, { text: 'false' }],
    [
      'date',
      { type: 'date', date: { start: '2026-01-01' } },
      { text: '2026-01-01' },
    ],
    [
      'date range',
      { type: 'date', date: { start: '2026-01-01', end: '2026-01-03' } },
      { text: '2026-01-01 → 2026-01-03' },
    ],
    ['url', { type: 'url', url: 'https://x.dev' }, { text: 'https://x.dev' }],
    ['email', { type: 'email', email: null }, { text: '' }],
    [
      'last_edited_by',
      { type: 'last_edited_by', last_edited_by: { id: 'u1', name: 'Ana' } },
      { text: 'Ana' },
    ],
    [
      'unique_id',
      { type: 'unique_id', unique_id: { prefix: 'BUG', number: 42 } },
      { text: 'BUG-42' },
    ],
    [
      'unique_id no prefix',
      { type: 'unique_id', unique_id: { prefix: null, number: 7 } },
      { text: '7' },
    ],
    [
      'formula string',
      { type: 'formula', formula: { type: 'string', string: 'late' } },
      { text: 'late' },
    ],
    [
      'formula number',
      { type: 'formula', formula: { type: 'number', number: 2 } },
      { text: '2' },
    ],
    [
      'formula boolean',
      { type: 'formula', formula: { type: 'boolean', boolean: false } },
      { text: 'false' },
    ],
    [
      'formula date',
      {
        type: 'formula',
        formula: { type: 'date', date: { start: '2026-02-01' } },
      },
      { text: '2026-02-01' },
    ],
    [
      'rollup',
      { type: 'rollup', rollup: { type: 'number', number: 5 } },
      { text: '{"type":"number","number":5}' },
    ],
  ];

  it.each(cases)('%s', (_name, prop, expected) => {
    expect(propertyValue(prop)).toEqual(expected);
  });
});

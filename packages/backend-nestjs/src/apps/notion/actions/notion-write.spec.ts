import { ActionError } from '../../../workflow';
import { findNotionProperty, notionWriteHeaders } from './notion-write';

describe('notion write helpers', () => {
  const properties = {
    Title: { id: 'title', name: 'Title', type: 'title' },
    Status: { id: 'stat', name: 'Status', type: 'select' },
    Broken: { id: 'broke', name: 'Broken' },
    Count: { id: 'num', type: 'number' },
  };

  it('matches a property by key, id, or case-insensitive name', () => {
    expect(findNotionProperty(properties, 'Status')).toEqual({
      name: 'Status',
      type: 'select',
    });
    expect(findNotionProperty(properties, 'stat')).toEqual({
      name: 'Status',
      type: 'select',
    });
    expect(findNotionProperty(properties, 'count')).toEqual({
      name: 'Count',
      type: 'number',
    });
  });

  it('skips a matching name that has no type and keeps looking', () => {
    expect(
      findNotionProperty(
        {
          Broken: { id: 'broke', name: 'Status' },
          Status: { id: 'stat', name: 'Status', type: 'select' },
        },
        'Status',
      ),
    ).toEqual({ name: 'Status', type: 'select' });
  });

  it('fails as fatal when the property does not exist', () => {
    expect(() => findNotionProperty(properties, 'Missing')).toThrow(
      expect.objectContaining({
        message: 'Unknown Notion property Missing',
        kind: 'fatal',
      }),
    );
    expect(() => findNotionProperty(properties, 'Missing')).toThrow(
      ActionError,
    );
  });

  it('adds the Notion version on top of bearer JSON headers', () => {
    expect(notionWriteHeaders('tok')).toEqual({
      Authorization: 'Bearer tok',
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Notion-Version': '2025-09-03',
    });
  });
});

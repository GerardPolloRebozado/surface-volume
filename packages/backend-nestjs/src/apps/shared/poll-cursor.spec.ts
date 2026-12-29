import {
  compareSnowflake,
  newerBy,
  newestBy,
  nextKnownIds,
  seedOrAdvanceSnowflake,
  unseenIds,
} from './poll-cursor';

function memoryStore(initial: Record<string, unknown> = {}) {
  const values = { ...initial };
  return {
    values,
    get: async <T>(key: string) => values[key] as T | undefined,
    set: async (key: string, value: unknown) => {
      values[key] = value;
    },
    delete: async (key: string) => {
      delete values[key];
    },
  };
}

describe('poll cursor helpers', () => {
  it('seeds a snowflake cursor and emits nothing on the first poll', async () => {
    const store = memoryStore();
    const items = [{ id: '10' }, { id: '12' }];
    const first = await seedOrAdvanceSnowflake(
      store,
      'seen',
      items,
      (item) => item.id,
    );
    expect(first).toBeUndefined();
    expect(store.values.seen).toBe('12');

    const later = await seedOrAdvanceSnowflake(
      store,
      'seen',
      [{ id: '11' }, { id: '13' }],
      (item) => item.id,
    );
    expect(later).toEqual([{ id: '13' }]);
    expect(store.values.seen).toBe('13');
  });

  it('does not write a cursor when the first poll is empty', async () => {
    const store = memoryStore();
    const first = await seedOrAdvanceSnowflake(
      store,
      'seen',
      [],
      (item: { id: string }) => item.id,
    );
    expect(first).toBeUndefined();
    expect(store.values.seen).toBeUndefined();
  });

  it('keeps the cursor when a later poll is empty', async () => {
    const store = memoryStore({ seen: '12' });
    const later = await seedOrAdvanceSnowflake(
      store,
      'seen',
      [],
      (item: { id: string }) => item.id,
    );
    expect(later).toEqual([]);
    expect(store.values.seen).toBe('12');
  });

  it('ignores items without an id when advancing', async () => {
    const store = memoryStore({ seen: '10' });
    const later = await seedOrAdvanceSnowflake(
      store,
      'seen',
      [{ id: '' }, { id: '11' }, {}],
      (item) => item.id,
    );
    expect(later).toEqual([{ id: '11' }]);
    expect(store.values.seen).toBe('11');
  });

  it('compares snowflakes as BigInt and falls back to string order', () => {
    expect(compareSnowflake('9', '10')).toBeLessThan(0);
    expect(compareSnowflake('10', '10')).toBe(0);
    expect(compareSnowflake('abc', 'abd')).toBeLessThan(0);
    expect(newestBy([{ id: '9' }, { id: '10' }], (item) => item.id)).toBe('10');
    expect(
      newerBy([{ id: '10' }, { id: '11' }], (item) => item.id, '10'),
    ).toEqual([{ id: '11' }]);
    expect(newerBy([{ id: '10' }], (item) => item.id, '10')).toEqual([]);
  });

  it('keeps known ids when a listing is truncated', () => {
    expect(unseenIds(['old', 'keep'], ['new', 'old'])).toEqual(['new']);
    expect(unseenIds(['a', 'a'], ['a', 'b', 'b'])).toEqual(['b', 'b']);
    expect(nextKnownIds(['old', 'keep'], ['new', 'old'], false)).toEqual([
      'old',
      'keep',
      'new',
    ]);
    expect(nextKnownIds(['old', 'keep'], ['new', 'old'], true)).toEqual([
      'new',
      'old',
    ]);
    expect(nextKnownIds([], ['only'], true)).toEqual(['only']);
  });
});

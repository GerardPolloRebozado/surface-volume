import type { KeyValueStore } from '../../workflow';

export function compareSnowflake(a: string, b: string): number {
  try {
    const left = BigInt(a);
    const right = BigInt(b);
    return left < right ? -1 : left > right ? 1 : 0;
  } catch {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}

export function newestBy<T>(
  items: T[],
  idOf: (item: T) => string | undefined,
): string | undefined {
  const ids = items
    .map(idOf)
    .filter((id): id is string => typeof id === 'string' && id.length > 0)
    .sort(compareSnowflake);
  return ids.at(-1);
}

export function newerBy<T>(
  items: T[],
  idOf: (item: T) => string | undefined,
  cursor: string,
): T[] {
  return items.filter((item) => {
    const id = idOf(item);
    if (!id) return false;
    return compareSnowflake(id, cursor) > 0;
  });
}

export async function seedOrAdvanceSnowflake<T>(
  store: KeyValueStore,
  key: string,
  items: T[],
  idOf: (item: T) => string | undefined,
): Promise<T[] | undefined> {
  const latest = newestBy(items, idOf);
  const previous = await store.get<string>(key);
  if (previous === undefined) {
    if (latest) await store.set(key, latest);
    return undefined;
  }
  const newer = newerBy(items, idOf, previous);
  if (latest) await store.set(key, latest);
  return newer;
}

export function unseenIds(stored: string[], ids: string[]): string[] {
  const known = new Set(stored);
  return ids.filter((id) => !known.has(id));
}

export function nextKnownIds(
  stored: string[],
  ids: string[],
  complete: boolean,
): string[] {
  return complete ? ids : [...new Set([...stored, ...ids])];
}

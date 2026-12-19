export const RECENT_RELEASE_DAYS = 30;
const DAY_MS = 86_400_000;

export interface Dated {
  release_date?: string;
  release_date_precision?: string;
}

export function releaseTimestamp(item: Dated): string | undefined {
  if (item.release_date_precision !== 'day') return undefined;
  const timestamp = `${item.release_date}T00:00:00.000Z`;
  return Number.isFinite(Date.parse(timestamp)) ? timestamp : undefined;
}

export function isRecentRelease(item: Dated, now: Date): boolean {
  const timestamp = releaseTimestamp(item);
  if (!timestamp) return false;
  return now.getTime() - Date.parse(timestamp) <= RECENT_RELEASE_DAYS * DAY_MS;
}

export function rememberIds(
  previous: string[] | undefined,
  current: string[],
  cap: number,
): string[] {
  return [...new Set([...current, ...(previous ?? [])])].slice(0, cap);
}

import type { RunContext } from '../../workflow';
import { MemoryStore, json } from '../gmail/gmail.testing-spec';
import type { CalendarEvent } from './calendar.client';

export { MemoryStore, json };

export function scriptedFetch(responses: Response[]) {
  const urls: URL[] = [];
  const fetchMock = jest.fn(async (input: string | URL) => {
    urls.push(new URL(String(input)));
    const next = responses.shift();
    if (!next) throw new Error(`unexpected request ${String(input)}`);
    return next;
  });
  return { fetchMock, urls };
}

export function page(
  items: CalendarEvent[],
  next: { nextPageToken?: string; nextSyncToken?: string },
): Response {
  return json({ items, ...next });
}

export function calendarEvent(
  id: string,
  created: string,
  extra: Partial<CalendarEvent> = {},
): CalendarEvent {
  return {
    id,
    status: 'confirmed',
    summary: `Event ${id}`,
    created,
    updated: created,
    start: { dateTime: '2026-12-10T10:00:00+01:00' },
    end: { dateTime: '2026-12-10T11:00:00+01:00' },
    organizer: { email: 'me@example.com' },
    htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
    ...extra,
  };
}

export function makeCtx(
  store = new MemoryStore(),
  inputs: Record<string, unknown> = { calendar_id: 'primary' },
): RunContext {
  return {
    inputs,
    store,
    credential: {
      id: 'c1',
      userId: 'u1',
      appId: 'calendar',
      displayName: 'me@example.com',
      credentials: { accessToken: 'tok' },
      status: 'active',
    },
  };
}

import type { RunContext } from '../../workflow';
import { json, MemoryStore } from '../apps.testing-spec';
import { googleCtx, scriptedFetch } from '../google/google.testing-spec';
import type { CalendarEvent } from './calendar.client';

export { json, MemoryStore, scriptedFetch };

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
  return googleCtx('calendar', inputs, store);
}

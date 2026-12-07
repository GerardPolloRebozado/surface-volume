import type {
  PollingTrigger,
  RunContext,
  TriggerEvent,
} from '../../../workflow';
import { calendarChoices } from '../calendar.choices';
import {
  calendarIdFrom,
  getAccessToken,
  listEvents,
  syncEvents,
  SyncTokenExpired,
} from '../calendar.client';
import type { CalendarEvent, SyncCursor } from '../calendar.client';
import { newEventOutputFields, newEventSample } from '../calendar.outputs';
import { toNewEvent } from '../calendar.parse';

export const OVERLAP_MS = 5 * 60 * 1000;
export const SYNC_MAX_PAGES = 10;

const CURSOR_KEY = 'cursor';
const SEEDING_KEY = 'seeding';
const CALENDAR_KEY = 'calendar_id';
const LAST_POLL_KEY = 'last_poll';

async function seed(
  ctx: RunContext,
  token: string,
  calendarId: string,
  from: SyncCursor | undefined,
  now: number,
): Promise<TriggerEvent[]> {
  const { cursor, complete } = await syncEvents(
    token,
    calendarId,
    from,
    SYNC_MAX_PAGES,
  );
  if (!from) await ctx.store.set(LAST_POLL_KEY, now);
  await ctx.store.set(CALENDAR_KEY, calendarId);
  await ctx.store.set(CURSOR_KEY, cursor);
  await ctx.store.set(SEEDING_KEY, !complete);
  return [];
}

function isNew(event: CalendarEvent, floor: number): boolean {
  if (event.status === 'cancelled') return false;
  const created = Date.parse(event.created ?? '');
  return Number.isFinite(created) && created >= floor;
}

export const newEvent: PollingTrigger = {
  key: 'new_event',
  name: 'New event created',
  description:
    'Fires when an event is added to a Google Calendar, including invitations.',
  type: 'polling',
  defaultIntervalSec: 120,
  inputFields: [
    {
      key: 'calendar_id',
      label: 'Calendar',
      type: 'select',
      required: true,
      default: 'primary',
      dynamicChoices: calendarChoices,
    },
  ],
  outputFields: newEventOutputFields,
  sample: newEventSample,

  async poll(ctx: RunContext): Promise<TriggerEvent[]> {
    const token = getAccessToken(ctx);
    const calendarId = calendarIdFrom(ctx);
    const now = Date.now();
    const cursor = await ctx.store.get<SyncCursor>(CURSOR_KEY);
    const storedCalendar = await ctx.store.get<string>(CALENDAR_KEY);

    if (cursor === undefined || storedCalendar !== calendarId) {
      return seed(ctx, token, calendarId, undefined, now);
    }
    if ((await ctx.store.get<boolean>(SEEDING_KEY)) === true) {
      return seed(ctx, token, calendarId, cursor, now);
    }

    const lastPoll = (await ctx.store.get<number>(LAST_POLL_KEY)) ?? now;
    const floor = lastPoll - OVERLAP_MS;

    let result;
    try {
      result = await syncEvents(token, calendarId, cursor, SYNC_MAX_PAGES);
    } catch (error) {
      if (error instanceof SyncTokenExpired) {
        return seed(ctx, token, calendarId, undefined, now);
      }
      throw error;
    }

    const events = result.events
      .filter((event) => isNew(event, floor))
      .map(toNewEvent)
      .sort((a, b) => (a.occurredAt ?? '').localeCompare(b.occurredAt ?? ''));

    await ctx.store.set(CURSOR_KEY, result.cursor);
    if (result.complete) await ctx.store.set(LAST_POLL_KEY, now);
    return events;
  },

  async test(ctx: RunContext): Promise<TriggerEvent[]> {
    const body = await listEvents(getAccessToken(ctx), calendarIdFrom(ctx), {
      timeMin: new Date().toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '3',
    });
    return (body.items ?? []).map(toNewEvent);
  },
};

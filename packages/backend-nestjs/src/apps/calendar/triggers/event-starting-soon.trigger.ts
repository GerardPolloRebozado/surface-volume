import {
  ActionError,
  type PollingTrigger,
  type RunContext,
  type TriggerEvent,
} from '../../../workflow';
import { calendarChoices } from '../calendar.choices';
import type { CalendarEvent } from '../calendar.client';
import {
  calendarIdFrom,
  getAccessToken,
  listUpcomingEvents,
} from '../calendar.client';
import { eventOutputFields, eventSample } from '../calendar.outputs';
import { toStartingSoonEvent } from '../calendar.parse';

export const MAX_MINUTES_BEFORE = 7 * 24 * 60;
export const LATE_GRACE_MS = 5 * 60 * 1000;
const WINDOW_END_KEY = 'window_end';

function readInputs(ctx: RunContext) {
  const raw = ctx.inputs?.minutes_before ?? 15;
  const minutesBefore = Number(raw);
  if (
    raw === '' ||
    !Number.isInteger(minutesBefore) ||
    minutesBefore < 0 ||
    minutesBefore > MAX_MINUTES_BEFORE
  ) {
    throw new ActionError(
      `minutes_before must be a whole number between 0 and ${MAX_MINUTES_BEFORE}`,
      'fatal',
    );
  }
  return {
    calendarId: calendarIdFrom(ctx),
    leadMs: minutesBefore * 60_000,
    search: String(ctx.inputs?.search ?? '')
      .trim()
      .toLowerCase(),
  };
}

function startsAt(event: CalendarEvent): number {
  return Date.parse(event.start?.dateTime ?? '');
}

function matches(event: CalendarEvent, search: string): boolean {
  return !search || (event.summary ?? '').toLowerCase().includes(search);
}

export const eventStartingSoon: PollingTrigger = {
  key: 'event_starting_soon',
  name: 'Event starting soon',
  description:
    'Fires a chosen number of minutes before an event in a Google Calendar starts.',
  type: 'polling',
  defaultIntervalSec: 60,
  inputFields: [
    {
      key: 'calendar_id',
      label: 'Calendar',
      type: 'select',
      required: true,
      default: 'primary',
      dynamicChoices: calendarChoices,
    },
    {
      key: 'minutes_before',
      label: 'Minutes before',
      type: 'number',
      required: true,
      default: 15,
      helpText: 'All-day events have no start time and never fire.',
    },
    {
      key: 'search',
      label: 'Title contains',
      type: 'string',
      required: false,
      helpText:
        'Only events whose title contains this text (case-insensitive).',
    },
  ],
  outputFields: eventOutputFields,
  sample: eventSample,

  async poll(ctx: RunContext): Promise<TriggerEvent[]> {
    const { calendarId, leadMs, search } = readInputs(ctx);
    const token = getAccessToken(ctx);
    const now = Date.now();
    const windowEnd = now + leadMs;
    const storedEnd = await ctx.store.get<number>(WINDOW_END_KEY);

    if (storedEnd === undefined) {
      await ctx.store.set(WINDOW_END_KEY, windowEnd);
      return [];
    }

    const windowStart = Math.max(storedEnd, now - LATE_GRACE_MS);
    if (windowStart >= windowEnd) return [];

    const upcoming = await listUpcomingEvents(token, calendarId, {
      from: new Date(windowStart),
      to: new Date(windowEnd),
    });
    const events = upcoming
      .filter((event) => {
        const start = startsAt(event);
        return start >= windowStart && start < windowEnd;
      })
      .filter((event) => matches(event, search))
      .sort((a, b) => startsAt(a) - startsAt(b))
      .map(toStartingSoonEvent);

    await ctx.store.set(WINDOW_END_KEY, windowEnd);
    return events;
  },

  async test(ctx: RunContext): Promise<TriggerEvent[]> {
    const { calendarId, search } = readInputs(ctx);
    const upcoming = await listUpcomingEvents(
      getAccessToken(ctx),
      calendarId,
      { from: new Date(), limit: 25 },
      1,
    );
    return upcoming
      .filter((event) => Number.isFinite(startsAt(event)))
      .filter((event) => matches(event, search))
      .slice(0, 3)
      .map(toStartingSoonEvent);
  },
};

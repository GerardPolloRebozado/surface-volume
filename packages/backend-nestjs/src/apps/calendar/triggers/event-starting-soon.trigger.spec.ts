import { ActionError } from '../../../workflow';
import {
  calendarEvent,
  json,
  makeCtx,
  MemoryStore,
  scriptedFetch,
} from '../calendar.testing-spec';
import type { CalendarEvent } from '../calendar.client';
import {
  eventStartingSoon,
  LATE_GRACE_MS,
  MAX_MINUTES_BEFORE,
} from './event-starting-soon.trigger';

const NOW = Date.parse('2026-12-07T12:00:00.000Z');
const MIN = 60_000;
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

function startingAt(id: string, offsetMs: number, summary?: string) {
  return calendarEvent(id, at(-86_400_000), {
    summary: summary ?? `Event ${id}`,
    start: { dateTime: at(offsetMs) },
    end: { dateTime: at(offsetMs + 30 * MIN) },
  });
}

describe('google calendar event_starting_soon', () => {
  const originalFetch = global.fetch;
  let store: MemoryStore;
  let clock: number;

  beforeEach(() => {
    store = new MemoryStore();
    clock = NOW;
    jest.spyOn(Date, 'now').mockImplementation(() => clock);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function serve(...pages: CalendarEvent[][]) {
    const fake = scriptedFetch(
      pages.map((items, i) =>
        json({
          items,
          nextPageToken: i < pages.length - 1 ? `p${i + 1}` : undefined,
        }),
      ),
    );
    global.fetch = fake.fetchMock as typeof fetch;
    return fake;
  }

  const ctx = (inputs: Record<string, unknown> = {}) =>
    makeCtx(store, { calendar_id: 'primary', minutes_before: 15, ...inputs });

  async function seeded(inputs: Record<string, unknown> = {}) {
    serve();
    await eventStartingSoon.poll!(ctx(inputs));
  }

  it('stores the window end on the first poll and emits nothing', async () => {
    const { fetchMock } = serve();

    const events = await eventStartingSoon.poll!(ctx());

    expect(events).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.data.get('window_end')).toBe(NOW + 15 * MIN);
  });

  it('queries the next slice of the lead window with expanded recurring events', async () => {
    await seeded();
    clock = NOW + MIN;
    const { urls } = serve([]);

    await eventStartingSoon.poll!(ctx());

    const params = urls[0].searchParams;
    expect(params.get('timeMin')).toBe(at(15 * MIN));
    expect(params.get('timeMax')).toBe(at(16 * MIN));
    expect(params.get('singleEvents')).toBe('true');
    expect(params.get('orderBy')).toBe('startTime');
    expect(store.data.get('window_end')).toBe(NOW + 16 * MIN);
  });

  it('fires events starting inside the window, by start time, with a per-start id', async () => {
    await seeded();
    clock = NOW + MIN;
    serve([
      startingAt('ongoing', -10 * MIN),
      startingAt('b', 15 * MIN + 40_000),
      startingAt('a', 15 * MIN),
      startingAt('too-late', 16 * MIN),
      calendarEvent('all-day', at(-MIN), {
        start: { date: '2026-12-07' },
        end: { date: '2026-12-08' },
      }),
    ]);

    const events = await eventStartingSoon.poll!(ctx());

    expect(events.map((e) => e.id)).toEqual([
      `a:${at(15 * MIN)}`,
      `b:${at(15 * MIN + 40_000)}`,
    ]);
    expect(events[0].data).toMatchObject({ event_id: 'a', title: 'Event a' });
  });

  it('fires a rescheduled event again under a new id', async () => {
    await seeded();
    clock = NOW + MIN;
    serve([startingAt('m', 15 * MIN)]);
    const first = await eventStartingSoon.poll!(ctx());
    clock = NOW + 2 * MIN;
    serve([startingAt('m', 16 * MIN)]);
    const second = await eventStartingSoon.poll!(ctx());

    expect(first[0].id).not.toBe(second[0].id);
    expect(second[0].data.event_id).toBe('m');
  });

  it('filters by title, case-insensitively', async () => {
    await seeded({ search: 'Standup' });
    clock = NOW + MIN;
    serve([
      startingAt('s', 15 * MIN, 'Daily STANDUP'),
      startingAt('x', 15 * MIN, 'Lunch'),
    ]);

    const events = await eventStartingSoon.poll!(ctx({ search: 'Standup' }));

    expect(events.map((e) => e.data.event_id)).toEqual(['s']);
  });

  it('catches up after a late poll but not past the grace period', async () => {
    await seeded();
    clock = NOW + 60 * MIN;
    const { urls } = serve([
      startingAt('missed', 20 * MIN),
      startingAt('just-started', 60 * MIN - LATE_GRACE_MS + MIN),
      startingAt('upcoming', 70 * MIN),
    ]);

    const events = await eventStartingSoon.poll!(ctx());

    expect(urls[0].searchParams.get('timeMin')).toBe(
      at(60 * MIN - LATE_GRACE_MS),
    );
    expect(events.map((e) => e.data.event_id)).toEqual([
      'just-started',
      'upcoming',
    ]);
  });

  it('fires at start time when minutes_before is 0', async () => {
    await seeded({ minutes_before: 0 });
    clock = NOW + MIN;
    serve([startingAt('now', 30_000)]);

    const events = await eventStartingSoon.poll!(ctx({ minutes_before: 0 }));

    expect(events.map((e) => e.data.event_id)).toEqual(['now']);
  });

  it('skips the query when a shorter lead leaves no new window', async () => {
    await seeded({ minutes_before: 30 });
    clock = NOW + MIN;
    const { fetchMock } = serve();

    const events = await eventStartingSoon.poll!(ctx({ minutes_before: 15 }));

    expect(events).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.data.get('window_end')).toBe(NOW + 30 * MIN);
  });

  it('follows pages and keeps the window on failure', async () => {
    await seeded();
    clock = NOW + MIN;
    serve([startingAt('a', 15 * MIN)], [startingAt('b', 15 * MIN + 1000)]);
    expect(
      (await eventStartingSoon.poll!(ctx())).map((e) => e.data.event_id),
    ).toEqual(['a', 'b']);

    clock = NOW + 2 * MIN;
    global.fetch = scriptedFetch([json({ error: 'down' }, 503)])
      .fetchMock as typeof fetch;
    const err = await eventStartingSoon.poll!(ctx()).catch((e: unknown) => e);

    expect((err as ActionError).kind).toBe('retryable');
    expect(store.data.get('window_end')).toBe(NOW + 16 * MIN);
  });

  it.each([-1, 1.5, 'soon', '', MAX_MINUTES_BEFORE + 1])(
    'rejects minutes_before = %p',
    async (value) => {
      const err = await eventStartingSoon.poll!(
        ctx({ minutes_before: value }),
      ).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(ActionError);
      expect((err as ActionError).kind).toBe('fatal');
    },
  );

  it('previews the next matching timed events without touching the store', async () => {
    const { urls } = serve([
      calendarEvent('all-day', at(0), { start: { date: '2026-12-08' } }),
      startingAt('a', 60 * MIN, 'Standup'),
      startingAt('b', 90 * MIN, 'Lunch'),
    ]);

    const events = await eventStartingSoon.test!(ctx({ search: 'standup' }));

    expect(events.map((e) => e.data.event_id)).toEqual(['a']);
    expect(urls[0].searchParams.has('timeMax')).toBe(false);
    expect(store.data.size).toBe(0);
  });
});

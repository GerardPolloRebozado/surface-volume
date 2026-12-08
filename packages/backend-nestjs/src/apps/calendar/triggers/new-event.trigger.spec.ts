import { ActionError } from '../../../workflow';
import {
  calendarEvent,
  json,
  makeCtx,
  MemoryStore,
  page,
  scriptedFetch,
} from '../calendar.testing-spec';
import { newEvent, OVERLAP_MS, SYNC_MAX_PAGES } from './new-event.trigger';

const NOW = Date.parse('2026-12-07T12:00:00.000Z');
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

describe('google calendar new_event', () => {
  const originalFetch = global.fetch;
  let store: MemoryStore;

  beforeEach(() => {
    store = new MemoryStore();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function serve(responses: Response[]) {
    const fake = scriptedFetch(responses);
    global.fetch = fake.fetchMock as typeof fetch;
    return fake;
  }

  async function seeded(syncToken = 'sync-1') {
    serve([
      page([calendarEvent('old', iso(-86_400_000))], {
        nextSyncToken: syncToken,
      }),
    ]);
    await newEvent.poll!(makeCtx(store));
  }

  it('seeds the sync token on the first poll and emits nothing', async () => {
    const { urls } = serve([
      page([calendarEvent('a', iso(-1000))], { nextPageToken: 'p2' }),
      page([calendarEvent('b', iso(-1000))], { nextSyncToken: 'sync-1' }),
    ]);

    const events = await newEvent.poll!(makeCtx(store));

    expect(events).toEqual([]);
    expect(urls[0].pathname).toBe('/calendar/v3/calendars/primary/events');
    expect(urls[0].searchParams.has('syncToken')).toBe(false);
    expect(urls[1].searchParams.get('pageToken')).toBe('p2');
    expect(store.data.get('cursor')).toEqual({ kind: 'sync', token: 'sync-1' });
    expect(store.data.get('seeding')).toBe(false);
    expect(store.data.get('last_poll')).toBe(NOW);
  });

  it('sends only the sync token on the next poll', async () => {
    await seeded();
    const { urls } = serve([page([], { nextSyncToken: 'sync-2' })]);

    await newEvent.poll!(makeCtx(store));

    const params = urls[0].searchParams;
    expect(params.get('syncToken')).toBe('sync-1');
    expect(params.has('timeMin')).toBe(false);
    expect(params.has('orderBy')).toBe(false);
    expect(params.has('singleEvents')).toBe(false);
    expect(store.data.get('cursor')).toEqual({ kind: 'sync', token: 'sync-2' });
  });

  it('emits created events only, oldest first, and skips updates and cancellations', async () => {
    await seeded();
    serve([
      page(
        [
          calendarEvent('later', iso(60_000)),
          calendarEvent('updated-old', iso(-86_400_000), {
            updated: iso(1000),
          }),
          calendarEvent('cancelled', iso(1000), { status: 'cancelled' }),
          calendarEvent('earlier', iso(1000)),
          calendarEvent('in-overlap', iso(-OVERLAP_MS + 1000)),
          calendarEvent('before-overlap', iso(-OVERLAP_MS - 1000)),
        ],
        { nextSyncToken: 'sync-2' },
      ),
    ]);

    const events = await newEvent.poll!(makeCtx(store));

    expect(events.map((e) => e.id)).toEqual(['in-overlap', 'earlier', 'later']);
  });

  it('keeps last_poll and stores the page token when the page cap is hit', async () => {
    await seeded();
    jest.spyOn(Date, 'now').mockReturnValue(NOW + 120_000);
    const pages = Array.from({ length: SYNC_MAX_PAGES }, (_, i) =>
      page([calendarEvent(`e${i}`, iso(1000 + i))], {
        nextPageToken: `p${i + 1}`,
      }),
    );
    serve(pages);

    const events = await newEvent.poll!(makeCtx(store));

    expect(events).toHaveLength(SYNC_MAX_PAGES);
    expect(store.data.get('cursor')).toEqual({
      kind: 'page',
      token: `p${SYNC_MAX_PAGES}`,
    });
    expect(store.data.get('last_poll')).toBe(NOW);
  });

  it('continues an unfinished seed without emitting', async () => {
    const pages = Array.from({ length: SYNC_MAX_PAGES }, (_, i) =>
      page([calendarEvent(`s${i}`, iso(-1000))], {
        nextPageToken: `p${i + 1}`,
      }),
    );
    serve(pages);
    await newEvent.poll!(makeCtx(store));
    expect(store.data.get('seeding')).toBe(true);

    const { urls } = serve([
      page([calendarEvent('rest', iso(-500))], { nextSyncToken: 'sync-1' }),
    ]);
    const events = await newEvent.poll!(makeCtx(store));

    expect(events).toEqual([]);
    expect(urls[0].searchParams.get('pageToken')).toBe(`p${SYNC_MAX_PAGES}`);
    expect(store.data.get('seeding')).toBe(false);
    expect(store.data.get('cursor')).toEqual({ kind: 'sync', token: 'sync-1' });
  });

  it('leaves the store untouched when a page fails', async () => {
    await seeded();
    const before = structuredClone(Object.fromEntries(store.data));
    serve([
      page([calendarEvent('new', iso(1000))], { nextPageToken: 'p2' }),
      json({ error: 'backend' }, 503),
    ]);

    const err = await newEvent.poll!(makeCtx(store)).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ActionError);
    expect((err as ActionError).kind).toBe('retryable');
    expect(Object.fromEntries(store.data)).toEqual(before);
  });

  it('re-seeds without emitting when the sync token has expired', async () => {
    await seeded();
    const { urls } = serve([
      json(
        { error: { code: 410, message: 'Sync token is no longer valid' } },
        410,
      ),
      page([calendarEvent('new', iso(1000))], { nextSyncToken: 'sync-fresh' }),
    ]);

    const events = await newEvent.poll!(makeCtx(store));

    expect(events).toEqual([]);
    expect(urls[1].searchParams.has('syncToken')).toBe(false);
    expect(store.data.get('cursor')).toEqual({
      kind: 'sync',
      token: 'sync-fresh',
    });
  });

  it('maps 401 to auth_expired', async () => {
    await seeded();
    serve([json({ error: 'unauthorized' }, 401)]);

    const err = await newEvent.poll!(makeCtx(store)).catch((e: unknown) => e);

    expect((err as ActionError).kind).toBe('auth_expired');
  });

  it('re-seeds when the calendar changes', async () => {
    await seeded();
    const { urls } = serve([
      page([calendarEvent('team', iso(1000))], { nextSyncToken: 'sync-team' }),
    ]);

    const events = await newEvent.poll!(
      makeCtx(store, { calendar_id: 'team@group.calendar.google.com' }),
    );

    expect(events).toEqual([]);
    expect(urls[0].pathname).toBe(
      '/calendar/v3/calendars/team%40group.calendar.google.com/events',
    );
    expect(urls[0].searchParams.has('syncToken')).toBe(false);
    expect(store.data.get('calendar_id')).toBe(
      'team@group.calendar.google.com',
    );
  });

  it('defaults an empty calendar to primary', async () => {
    const { urls } = serve([page([], { nextSyncToken: 'sync-1' })]);

    await newEvent.poll!(makeCtx(store, { calendar_id: '  ' }));

    expect(urls[0].pathname).toBe('/calendar/v3/calendars/primary/events');
  });

  it('previews upcoming events without touching the store', async () => {
    const { urls } = serve([page([calendarEvent('next', iso(-1000))], {})]);

    const events = await newEvent.test!(makeCtx(store));

    expect(events.map((e) => e.id)).toEqual(['next']);
    expect(urls[0].searchParams.get('maxResults')).toBe('3');
    expect(store.data.size).toBe(0);
  });
});

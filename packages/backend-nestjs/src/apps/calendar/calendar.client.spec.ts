import { ActionError, type AppCredential } from '../../workflow';
import { calendarChoices } from './calendar.choices';
import { refreshCalendar, verifyCalendar } from './calendar.client';
import { json, makeCtx, scriptedFetch } from './calendar.testing-spec';

describe('google calendar client', () => {
  const originalFetch = global.fetch;
  const env = { ...process.env };

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...env };
  });

  it('uses the primary calendar id as the account id', async () => {
    const { fetchMock, urls } = scriptedFetch([
      json({ id: 'ada@example.com' }),
      json({
        scope: 'https://www.googleapis.com/auth/calendar.readonly',
        expires_in: 3600,
      }),
    ]);
    global.fetch = fetchMock as typeof fetch;

    const identity = await verifyCalendar({ accessToken: 'access' });

    expect(urls[0].href).toBe(
      'https://www.googleapis.com/calendar/v3/calendars/primary',
    );
    expect(identity.externalAccountId).toBe('ada@example.com');
    expect(identity.displayName).toBe('ada@example.com');
    expect(identity.scopes).toEqual([
      'https://www.googleapis.com/auth/calendar.readonly',
    ]);
  });

  it('rejects a dead access token as auth_expired', async () => {
    const { fetchMock } = scriptedFetch([json({ error: 'invalid' }, 401)]);
    global.fetch = fetchMock as typeof fetch;

    const err = await verifyCalendar({ accessToken: 'dead' }).catch(
      (e: unknown) => e,
    );

    expect((err as ActionError).kind).toBe('auth_expired');
  });

  it('refreshes through the shared Google token endpoint', async () => {
    process.env.GOOGLE_CLIENT_ID = 'client';
    process.env.GOOGLE_CLIENT_SECRET = 'secret';
    const { fetchMock, urls } = scriptedFetch([
      json({ access_token: 'fresh', expires_in: 3600 }),
    ]);
    global.fetch = fetchMock as typeof fetch;
    const credential: AppCredential = {
      id: 'conn',
      userId: 'user',
      appId: 'calendar',
      displayName: 'ada@example.com',
      status: 'active',
      credentials: { accessToken: 'old', refreshToken: 'refresh' },
    };

    const tokens = await refreshCalendar(credential);

    expect(urls[0].href).toBe('https://oauth2.googleapis.com/token');
    expect(tokens.accessToken).toBe('fresh');
    expect(tokens.refreshToken).toBe('refresh');
  });

  it('lists primary first, then the other calendars by display name', async () => {
    const { fetchMock } = scriptedFetch([
      json({
        items: [
          { id: 'ada@example.com', summary: 'ada@example.com', primary: true },
          { id: 'team@group.calendar.google.com', summary: 'Team' },
          {
            id: 'x@group.calendar.google.com',
            summary: 'X',
            summaryOverride: 'Mine',
          },
        ],
      }),
    ]);
    global.fetch = fetchMock as typeof fetch;

    const choices = await calendarChoices(makeCtx());

    expect(choices).toEqual([
      { value: 'primary', label: 'Primary calendar' },
      { value: 'team@group.calendar.google.com', label: 'Team' },
      { value: 'x@group.calendar.google.com', label: 'Mine' },
    ]);
  });
});

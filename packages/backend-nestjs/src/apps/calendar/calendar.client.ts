import {
  ActionError,
  type AppCredential,
  type OAuthTokens,
  type RunContext,
  type VerifiedCredential,
} from '../../workflow';
import {
  getAccessToken as getGoogleAccessToken,
  GoogleApiError,
  googleGet,
  readTokenInfo,
  refreshGoogleToken,
} from '../google/google.client';

const SERVICE = 'Google Calendar';
const BASE_URL = 'https://www.googleapis.com/calendar/v3';
export const SYNC_PAGE_SIZE = 2500;

export interface CalendarEventDateTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

export interface CalendarAttendee {
  email?: string;
  self?: boolean;
  responseStatus?: string;
}

export interface CalendarEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  created?: string;
  updated?: string;
  start?: CalendarEventDateTime;
  end?: CalendarEventDateTime;
  organizer?: { email?: string };
  attendees?: CalendarAttendee[];
  conferenceData?: {
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
}

interface EventsResponse {
  items?: CalendarEvent[];
  nextPageToken?: string;
  nextSyncToken?: string;
}

export interface CalendarListEntry {
  id: string;
  summary?: string;
  summaryOverride?: string;
  primary?: boolean;
}

interface CalendarListResponse {
  items?: CalendarListEntry[];
  nextPageToken?: string;
}

export type SyncCursor =
  { kind: 'sync'; token: string } | { kind: 'page'; token: string };

export interface SyncResult {
  events: CalendarEvent[];
  cursor: SyncCursor;
  complete: boolean;
}

export class SyncTokenExpired extends Error {
  constructor() {
    super('Google Calendar sync token expired');
  }
}

export function getAccessToken(ctx: RunContext): string {
  return getGoogleAccessToken(ctx, SERVICE);
}

export function calendarIdFrom(ctx: RunContext): string {
  return String(ctx.inputs?.calendar_id ?? '').trim() || 'primary';
}

function eventsUrl(calendarId: string, params: URLSearchParams): string {
  return `${BASE_URL}/calendars/${encodeURIComponent(calendarId)}/events?${params}`;
}

export function listEvents(
  token: string,
  calendarId: string,
  params: Record<string, string>,
): Promise<EventsResponse> {
  return googleGet<EventsResponse>(
    SERVICE,
    eventsUrl(calendarId, new URLSearchParams(params)),
    token,
  );
}

export async function syncEvents(
  token: string,
  calendarId: string,
  cursor: SyncCursor | undefined,
  maxPages: number,
): Promise<SyncResult> {
  const events: CalendarEvent[] = [];
  let current = cursor;
  for (let page = 0; page < maxPages; page++) {
    const params: Record<string, string> = {
      maxResults: String(SYNC_PAGE_SIZE),
    };
    if (current?.kind === 'sync') params.syncToken = current.token;
    if (current?.kind === 'page') params.pageToken = current.token;

    let body: EventsResponse;
    try {
      body = await listEvents(token, calendarId, params);
    } catch (error) {
      if (error instanceof GoogleApiError && error.status === 410) {
        throw new SyncTokenExpired();
      }
      throw error;
    }
    events.push(...(body.items ?? []));
    if (body.nextSyncToken) {
      return {
        events,
        cursor: { kind: 'sync', token: body.nextSyncToken },
        complete: true,
      };
    }
    if (!body.nextPageToken) {
      throw new ActionError(
        'Google Calendar returned neither a page nor a sync token',
        'retryable',
      );
    }
    current = { kind: 'page', token: body.nextPageToken };
  }
  return { events, cursor: current!, complete: false };
}

export async function listCalendars(
  token: string,
  maxPages = 3,
): Promise<CalendarListEntry[]> {
  const calendars: CalendarListEntry[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({
      minAccessRole: 'reader',
      maxResults: '250',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const body = await googleGet<CalendarListResponse>(
      SERVICE,
      `${BASE_URL}/users/me/calendarList?${params}`,
      token,
    );
    calendars.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return calendars;
}

export async function verifyCalendar(
  credentials: Record<string, unknown>,
): Promise<VerifiedCredential> {
  const token = credentials.accessToken;
  if (typeof token !== 'string' || token.length === 0) {
    throw new ActionError(
      'Missing Google Calendar access token',
      'auth_expired',
    );
  }
  const primary = await googleGet<{ id?: string }>(
    SERVICE,
    `${BASE_URL}/calendars/primary`,
    token,
  );
  if (typeof primary.id !== 'string' || primary.id.length === 0) {
    throw new ActionError(
      'Google Calendar missed the primary calendar',
      'fatal',
    );
  }
  const info = await readTokenInfo(token);
  return {
    externalAccountId: primary.id,
    displayName: primary.id,
    scopes: info.scopes,
    expiresAt: info.expiresAt,
  };
}

export function refreshCalendar(
  credential: AppCredential,
): Promise<OAuthTokens> {
  return refreshGoogleToken(credential, SERVICE);
}

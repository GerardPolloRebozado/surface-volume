import type { AppDefinition } from '../../workflow';
import { refreshCalendar, verifyCalendar } from './calendar.client';
import { newEvent } from './triggers/new-event.trigger';

export const CALENDAR_READONLY_SCOPE =
  'https://www.googleapis.com/auth/calendar.readonly';

export const calendarApp: AppDefinition = {
  id: 'calendar',
  name: 'Google Calendar',
  auth: {
    type: 'oauth2',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: [CALENDAR_READONLY_SCOPE],
    pkce: true,
    refresh: refreshCalendar,
    fields: [
      {
        key: 'accessToken',
        label: 'Access token',
        type: 'string',
        required: true,
        secret: true,
        helpText: `Google OAuth access token with the ${CALENDAR_READONLY_SCOPE} scope. The token lasts about an hour.`,
      },
      {
        key: 'refreshToken',
        label: 'Refresh token',
        type: 'string',
        required: false,
        secret: true,
        helpText:
          'Google OAuth refresh token. Without it the connection stops working when the access token expires.',
      },
    ],
  },
  verify: verifyCalendar,
  triggers: {
    [newEvent.key]: newEvent,
  },
  actions: {},
};

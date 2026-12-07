import type { AppDefinition } from '../../workflow';
import { googleOAuth } from '../google/google.auth';
import { CALENDAR_SERVICE, verifyCalendar } from './calendar.client';
import { newEvent } from './triggers/new-event.trigger';

export const CALENDAR_READONLY_SCOPE =
  'https://www.googleapis.com/auth/calendar.readonly';

export const calendarApp: AppDefinition = {
  id: 'calendar',
  name: 'Google Calendar',
  auth: googleOAuth(
    CALENDAR_SERVICE,
    [CALENDAR_READONLY_SCOPE],
    `Triggers need ${CALENDAR_READONLY_SCOPE}.`,
  ),
  verify: verifyCalendar,
  triggers: {
    [newEvent.key]: newEvent,
  },
  actions: {},
};

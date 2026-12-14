import type { AppDefinition } from '../../workflow';
import { googleOAuth } from '../google/google.auth';
import { CALENDAR_SERVICE, verifyCalendar } from './calendar.client';
import { eventStartingSoon } from './triggers/event-starting-soon.trigger';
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
    [eventStartingSoon.key]: eventStartingSoon,
    [newEvent.key]: newEvent,
  },
  actions: {},
};

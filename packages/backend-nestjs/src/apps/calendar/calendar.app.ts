import type { AppDefinition } from '../../workflow';
import { googleOAuth } from '../google/google.auth';
import { createEventAction } from './actions/create-event.action';
import { updateEventAction } from './actions/update-event.action';
import { CALENDAR_SERVICE, verifyCalendar } from './calendar.client';
import { eventStartingSoon } from './triggers/event-starting-soon.trigger';
import { newEvent } from './triggers/new-event.trigger';

export const CALENDAR_READONLY_SCOPE =
  'https://www.googleapis.com/auth/calendar.readonly';
export const CALENDAR_EVENTS_SCOPE =
  'https://www.googleapis.com/auth/calendar.events';

export const calendarApp: AppDefinition = {
  id: 'calendar',
  name: 'Google Calendar',
  auth: googleOAuth(
    CALENDAR_SERVICE,
    [CALENDAR_READONLY_SCOPE, CALENDAR_EVENTS_SCOPE],
    `Triggers need ${CALENDAR_READONLY_SCOPE}. Creating and updating events need ${CALENDAR_EVENTS_SCOPE}.`,
  ),
  verify: verifyCalendar,
  triggers: {
    [eventStartingSoon.key]: eventStartingSoon,
    [newEvent.key]: newEvent,
  },
  actions: {
    [createEventAction.key]: createEventAction,
    [updateEventAction.key]: updateEventAction,
  },
};

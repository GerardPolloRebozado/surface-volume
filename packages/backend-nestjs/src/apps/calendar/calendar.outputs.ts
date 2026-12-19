import type { OutputField } from '../../workflow';

export const eventOutputFields: OutputField[] = [
  { key: 'event_id', label: 'Event ID', type: 'string' },
  { key: 'title', label: 'Title', type: 'string' },
  { key: 'description', label: 'Description', type: 'text' },
  { key: 'start', label: 'Start', type: 'datetime' },
  { key: 'end', label: 'End', type: 'datetime' },
  { key: 'location', label: 'Location', type: 'string' },
  { key: 'meet_link', label: 'Meet link', type: 'string' },
  { key: 'attendees', label: 'Attendees', type: 'json' },
  { key: 'html_link', label: 'Event link', type: 'string' },
];

export const eventSample: Record<string, unknown> = {
  event_id: '5k8q1v2m3n4b5c6d7e8f9g0h1j',
  title: 'Sprint planning',
  description: 'Agenda in the team doc.',
  start: '2026-12-08T10:00:00+01:00',
  end: '2026-12-08T11:00:00+01:00',
  location: 'Room 2',
  meet_link: 'https://meet.google.com/abc-defg-hij',
  attendees: ['me@example.com', 'colleague@example.com'],
  html_link:
    'https://www.google.com/calendar/event?eid=NWs4cTF2Mm0zbjRiNWM2ZDdlOGY5ZzBoMWo',
};

export const newEventOutputFields: OutputField[] = [
  ...eventOutputFields,
  { key: 'organizer_email', label: 'Organizer email', type: 'string' },
  { key: 'created', label: 'Created at', type: 'datetime' },
];

export const newEventSample: Record<string, unknown> = {
  ...eventSample,
  organizer_email: 'colleague@example.com',
  created: '2026-12-07T15:42:10.000Z',
};

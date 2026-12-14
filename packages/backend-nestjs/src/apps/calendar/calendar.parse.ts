import type { TriggerEvent } from '../../workflow';
import type { CalendarEvent, CalendarEventDateTime } from './calendar.client';

function when(value: CalendarEventDateTime | undefined): string {
  return value?.dateTime ?? value?.date ?? '';
}

function meetLink(event: CalendarEvent): string {
  if (event.hangoutLink) return event.hangoutLink;
  const video = event.conferenceData?.entryPoints?.find(
    (entry) => entry.entryPointType === 'video',
  );
  return video?.uri ?? '';
}

export function toEventOutputs(event: CalendarEvent): Record<string, unknown> {
  return {
    event_id: event.id,
    title: event.summary ?? '',
    description: event.description ?? '',
    start: when(event.start),
    end: when(event.end),
    location: event.location ?? '',
    meet_link: meetLink(event),
    attendees: (event.attendees ?? [])
      .map((attendee) => attendee.email)
      .filter((email): email is string => typeof email === 'string'),
    html_link: event.htmlLink ?? '',
  };
}

export function toNewEvent(event: CalendarEvent): TriggerEvent {
  return {
    id: event.id,
    occurredAt: event.created,
    data: {
      ...toEventOutputs(event),
      organizer_email: event.organizer?.email ?? '',
      created: event.created ?? '',
    },
  };
}

export function toStartingSoonEvent(event: CalendarEvent): TriggerEvent {
  const start = when(event.start);
  return {
    id: `${event.id}:${start}`,
    occurredAt: start,
    data: toEventOutputs(event),
  };
}

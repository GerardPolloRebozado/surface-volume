import { calendarEvent } from './calendar.testing-spec';
import { toNewEvent, toStartingSoonEvent } from './calendar.parse';

describe('google calendar parse', () => {
  it('maps a timed event with a Meet link and attendees', () => {
    const event = toNewEvent(
      calendarEvent('e1', '2026-12-07T10:00:00.000Z', {
        description: 'Agenda',
        location: 'Room 2',
        hangoutLink: 'https://meet.google.com/abc-defg-hij',
        attendees: [{ email: 'a@example.com' }, {}, { email: 'b@example.com' }],
      }),
    );

    expect(event).toEqual({
      id: 'e1',
      occurredAt: '2026-12-07T10:00:00.000Z',
      data: {
        event_id: 'e1',
        title: 'Event e1',
        description: 'Agenda',
        start: '2026-12-10T10:00:00+01:00',
        end: '2026-12-10T11:00:00+01:00',
        location: 'Room 2',
        meet_link: 'https://meet.google.com/abc-defg-hij',
        attendees: ['a@example.com', 'b@example.com'],
        html_link: 'https://www.google.com/calendar/event?eid=e1',
        organizer_email: 'me@example.com',
        created: '2026-12-07T10:00:00.000Z',
      },
    });
  });

  it('uses dates for all-day events and the conference video entry', () => {
    const { data } = toNewEvent(
      calendarEvent('e2', '2026-12-07T10:00:00.000Z', {
        start: { date: '2026-12-24' },
        end: { date: '2026-12-25' },
        conferenceData: {
          entryPoints: [
            { entryPointType: 'phone', uri: 'tel:+1-555' },
            { entryPointType: 'video', uri: 'https://zoom.us/j/1' },
          ],
        },
      }),
    );

    expect(data.start).toBe('2026-12-24');
    expect(data.end).toBe('2026-12-25');
    expect(data.meet_link).toBe('https://zoom.us/j/1');
  });

  it('fills missing optional fields with empty values', () => {
    const { data } = toNewEvent({ id: 'bare' });

    expect(data).toEqual({
      event_id: 'bare',
      title: '',
      description: '',
      start: '',
      end: '',
      location: '',
      meet_link: '',
      attendees: [],
      html_link: '',
      organizer_email: '',
      created: '',
    });
  });
});

describe('google calendar starting soon parse', () => {
  it('keys the event by id and start, with the shared outputs', () => {
    const event = toStartingSoonEvent(
      calendarEvent('e3', '2026-12-01T10:00:00.000Z'),
    );

    expect(event.id).toBe('e3:2026-12-10T10:00:00+01:00');
    expect(event.occurredAt).toBe('2026-12-10T10:00:00+01:00');
    expect(event.data).not.toHaveProperty('organizer_email');
    expect(event.data.event_id).toBe('e3');
  });
});

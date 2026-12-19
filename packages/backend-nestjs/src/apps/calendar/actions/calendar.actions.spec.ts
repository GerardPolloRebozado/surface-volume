import type { RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { findAction } from '../../index';
import { CALENDAR_EVENTS_SCOPE, calendarApp } from '../calendar.app';
import { createEventAction } from './create-event.action';
import { updateEventAction } from './update-event.action';

const context: RunContext = {
  inputs: {
    calendar_id: 'primary',
    title: 'Standup',
    start: '2026-12-14T09:00:00Z',
    end: '2026-12-14',
    description: 'Weekly',
    event_id: 'event-1',
  },
  credential: {
    id: 'conn',
    userId: 'user',
    appId: 'calendar',
    displayName: 'Ada',
    status: 'active',
    credentials: { accessToken: 'secret-token' },
  },
  store: {
    get: async () => undefined,
    set: async () => undefined,
    delete: async () => undefined,
  },
};

describe('calendar actions', () => {
  it('registers both actions and asks connect for calendar.events', () => {
    expect(findAction('calendar', 'create_event')?.key).toBe('create_event');
    expect(findAction('calendar', 'update_event')?.key).toBe('update_event');
    expect(calendarApp.auth.type).toBe('oauth2');
    if (calendarApp.auth.type === 'oauth2') {
      expect(calendarApp.auth.scopes).toContain(CALENDAR_EVENTS_SCOPE);
    }
  });

  it('plans an insert with only the fields that are set', () => {
    const plan = createEventAction.plan!(context) as ActionPlan;
    expect(plan.calls[0].method).toBe('POST');
    expect(plan.calls[0].url).toBe(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    );
    expect(plan.calls[0].headers?.Authorization).toBe('Bearer secret-token');
    expect(plan.calls[0].body).toEqual({
      summary: 'Standup',
      start: { dateTime: '2026-12-14T09:00:00Z' },
      end: { date: '2026-12-14' },
      description: 'Weekly',
    });
    expect(plan.calls[0].outputs).toEqual({
      event_id: '$.id',
      html_link: '$.htmlLink',
    });
    expect(JSON.stringify(plan.calls[0].body)).not.toContain('secret-token');
  });

  it('patches only the title', () => {
    const plan = updateEventAction.plan!({
      ...context,
      inputs: { event_id: 'event-1', title: '[soon] Standup' },
    }) as ActionPlan;
    expect(plan.calls[0].method).toBe('PATCH');
    expect(plan.calls[0].url).toBe(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events/event-1',
    );
    expect(plan.calls[0].body).toEqual({ summary: '[soon] Standup' });
  });

  it('refuses an update that changes nothing', () => {
    expect(() =>
      updateEventAction.plan!({
        ...context,
        inputs: { event_id: 'event-1' },
      }),
    ).toThrow(expect.objectContaining({ kind: 'fatal' }));
  });

  it('refuses to plan when the connection has no token', () => {
    expect(() =>
      createEventAction.plan!({ ...context, credential: undefined }),
    ).toThrow(expect.objectContaining({ kind: 'auth_expired' }));
  });
});

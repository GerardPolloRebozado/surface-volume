import type { ActionDefinition, RunContext } from '../../../workflow';
import type { ActionPlan } from '../../../workflow/action-plan';
import { calendarChoices } from '../calendar.choices';
import { getAccessToken } from '../calendar.client';
import {
  calendarId,
  googleEventWhen,
  jsonHeaders,
  optionalText,
  requiredText,
} from './event-body';

export const createEventAction: ActionDefinition = {
  key: 'create_event',
  name: 'Create an event',
  description: 'Creates one event on a calendar.',
  inputFields: [
    {
      key: 'calendar_id',
      label: 'Calendar',
      type: 'select',
      required: true,
      default: 'primary',
      dynamicChoices: calendarChoices,
    },
    { key: 'title', label: 'Title', type: 'string', required: true },
    { key: 'start', label: 'Start', type: 'datetime', required: true },
    { key: 'end', label: 'End', type: 'datetime', required: true },
    {
      key: 'description',
      label: 'Description',
      type: 'text',
      required: false,
    },
  ],
  outputFields: [
    { key: 'event_id', label: 'Event ID', type: 'string' },
    { key: 'html_link', label: 'Link', type: 'string' },
  ],
  sample: {
    event_id: 'event-1',
    html_link: 'https://www.google.com/calendar/event?eid=event-1',
  },

  plan(ctx): ActionPlan {
    const token = getAccessToken(ctx);
    const id = calendarId(ctx.inputs?.calendar_id);
    const body = eventBody(ctx);
    return {
      calls: [
        {
          id: 'create_event',
          method: 'POST',
          url: eventsUrl(id),
          headers: jsonHeaders(token),
          body,
          outputs: { event_id: '$.id', html_link: '$.htmlLink' },
        },
      ],
    };
  },

  async run() {
    throw new Error('The Calendar action is executed by the worker');
  },
};

function eventBody(ctx: RunContext): Record<string, unknown> {
  const description = optionalText(ctx.inputs?.description);
  return {
    summary: requiredText(ctx.inputs?.title, 'title'),
    start: googleEventWhen(requiredText(ctx.inputs?.start, 'start')),
    end: googleEventWhen(requiredText(ctx.inputs?.end, 'end')),
    ...(description ? { description } : {}),
  };
}

function eventsUrl(id: string): string {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events`;
}

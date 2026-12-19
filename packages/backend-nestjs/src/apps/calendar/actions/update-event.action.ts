import { ActionError, type ActionDefinition } from '../../../workflow';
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

export const updateEventAction: ActionDefinition = {
  key: 'update_event',
  name: 'Update an event',
  description: 'Changes the title, the start, or the end of an existing event.',
  inputFields: [
    {
      key: 'calendar_id',
      label: 'Calendar',
      type: 'select',
      required: true,
      default: 'primary',
      dynamicChoices: calendarChoices,
    },
    {
      key: 'event_id',
      label: 'Event ID',
      type: 'string',
      required: true,
      helpText: 'Usually mapped from a Calendar trigger.',
    },
    { key: 'title', label: 'Title', type: 'string', required: false },
    { key: 'start', label: 'Start', type: 'datetime', required: false },
    { key: 'end', label: 'End', type: 'datetime', required: false },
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
    const eventId = requiredText(ctx.inputs?.event_id, 'event_id');
    const body = patchBody(ctx.inputs);
    return {
      calls: [
        {
          id: 'update_event',
          method: 'PATCH',
          url: `${eventsUrl(id)}/${encodeURIComponent(eventId)}`,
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

function patchBody(
  inputs: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const title = optionalText(inputs?.title);
  const start = optionalText(inputs?.start);
  const end = optionalText(inputs?.end);
  if (!title && !start && !end) {
    throw new ActionError('Nothing to update', 'fatal');
  }
  return {
    ...(title ? { summary: title } : {}),
    ...(start ? { start: googleEventWhen(start) } : {}),
    ...(end ? { end: googleEventWhen(end) } : {}),
  };
}

function eventsUrl(id: string): string {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events`;
}

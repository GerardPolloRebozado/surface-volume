import type { ScheduleTrigger } from '../../../workflow';
import {
  WEEKDAYS,
  dailyCron,
  firedAtOutput,
  readDays,
  readTime,
  readTimezone,
  scheduledEvent,
  timezoneField,
  timezoneOf,
  weekdayIn,
} from '../timer.schedule';

export const everyDayAtTrigger: ScheduleTrigger = {
  key: 'every_day_at',
  name: 'Every day at',
  description: 'Fires at a fixed time of day, on the days you pick.',
  type: 'schedule',
  inputFields: [
    {
      key: 'time',
      label: 'Time',
      type: 'string',
      required: true,
      helpText: '24-hour time, HH:mm. For example 09:00.',
    },
    {
      key: 'days',
      label: 'Days',
      type: 'select',
      list: true,
      required: false,
      helpText: 'Leave empty to fire every day.',
      default: WEEKDAYS.map((day) => day.value),
      choices: WEEKDAYS.map(({ value, label }) => ({ value, label })),
    },
    timezoneField,
  ],
  outputFields: [
    firedAtOutput,
    { key: 'day_of_week', label: 'Day of week', type: 'string' },
  ],
  sample: { fired_at: '2026-12-07T09:00:00.000Z', day_of_week: 'Monday' },

  schedule(inputs, defaults) {
    return {
      cron: dailyCron(readTime(inputs.time), readDays(inputs.days)),
      intervalSec: null,
      timezone: readTimezone(inputs.timezone, defaults.timezone),
    };
  },

  fire(firedAt, schedule) {
    return scheduledEvent(firedAt, {
      day_of_week: weekdayIn(firedAt, timezoneOf(schedule)),
    });
  },
};

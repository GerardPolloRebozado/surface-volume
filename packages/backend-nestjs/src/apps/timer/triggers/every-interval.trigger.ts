import type { ScheduleTrigger } from '../../../workflow';
import {
  MIN_INTERVAL_MINUTES,
  firedAtOutput,
  readIntervalMinutes,
  scheduledEvent,
} from '../timer.schedule';

export const everyIntervalTrigger: ScheduleTrigger = {
  key: 'every_interval',
  name: 'Every X minutes',
  description: 'Fires repeatedly, a fixed number of minutes apart.',
  type: 'schedule',
  inputFields: [
    {
      key: 'interval_minutes',
      label: 'Interval (minutes)',
      type: 'number',
      required: true,
      default: 30,
      helpText: `Minutes between runs, at least ${MIN_INTERVAL_MINUTES}. The first run is one interval after the workflow is enabled.`,
    },
  ],
  outputFields: [firedAtOutput],
  sample: { fired_at: '2026-12-07T09:30:00.000Z' },

  schedule(inputs) {
    return {
      cron: null,
      intervalSec: readIntervalMinutes(inputs.interval_minutes) * 60,
      timezone: null,
    };
  },

  fire(firedAt) {
    return scheduledEvent(firedAt, {});
  },
};

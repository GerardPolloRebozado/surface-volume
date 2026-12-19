import type {
  TriggerDefinition,
  TriggerSchedule,
} from '../workflow/triggers.types';

const MIN_POLL_INTERVAL_SEC = 15;

export function triggerSchedule(
  definition: TriggerDefinition,
  inputs: Record<string, unknown>,
  defaults: { timezone: string },
): TriggerSchedule | null {
  switch (definition.type) {
    case 'schedule':
      return definition.schedule(inputs, defaults);
    case 'polling':
      return {
        cron: typeof inputs.cron === 'string' ? inputs.cron : null,
        intervalSec: Math.max(
          MIN_POLL_INTERVAL_SEC,
          Number(inputs.intervalSec) || definition.defaultIntervalSec,
        ),
        timezone: null,
      };
    case 'webhook':
      return null;
  }
}

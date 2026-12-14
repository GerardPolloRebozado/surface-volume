import type {
  ScheduleTrigger,
  TriggerEvent,
  TriggerSchedule,
} from '../workflow/triggers.types';

export interface ScheduledFire {
  event: TriggerEvent;
  nextAfter: Date;
}

export function scheduledFire(
  definition: ScheduleTrigger,
  schedule: TriggerSchedule,
  dueAt: string,
  now: Date = new Date(),
): ScheduledFire {
  const parsed = new Date(dueAt);
  const slot = Number.isNaN(parsed.getTime()) ? now : parsed;
  return {
    event: definition.fire(slot, schedule),
    nextAfter: new Date(Math.max(now.getTime(), slot.getTime())),
  };
}

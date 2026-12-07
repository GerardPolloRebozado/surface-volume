import type { AppDefinition } from '../../workflow';
import { everyDayAtTrigger } from './triggers/every-day-at.trigger';
import { everyIntervalTrigger } from './triggers/every-interval.trigger';

export const timerApp: AppDefinition = {
  id: 'timer',
  name: 'Timer',
  auth: { type: 'none' },
  triggers: {
    [everyDayAtTrigger.key]: everyDayAtTrigger,
    [everyIntervalTrigger.key]: everyIntervalTrigger,
  },
  actions: {},
};

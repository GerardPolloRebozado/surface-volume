import { findTrigger } from '../apps';
import type { PollingTrigger, WebhookTrigger } from '../workflow';
import { triggerSchedule } from './trigger-schedule';

const defaults = { timezone: 'Europe/Madrid' };

describe('triggerSchedule', () => {
  it('delegates schedule triggers to their own schedule', () => {
    const trigger = findTrigger('timer', 'every_day_at')!;
    expect(triggerSchedule(trigger, { time: '07:15' }, defaults)).toEqual({
      cron: '15 7 * * *',
      intervalSec: null,
      timezone: 'Europe/Madrid',
    });
  });

  it('clamps polling intervals and keeps the default otherwise', () => {
    const polling = {
      type: 'polling',
      defaultIntervalSec: 120,
    } as PollingTrigger;
    expect(triggerSchedule(polling, { intervalSec: 1 }, defaults)).toEqual({
      cron: null,
      intervalSec: 15,
      timezone: null,
    });
    expect(triggerSchedule(polling, {}, defaults)?.intervalSec).toBe(120);
  });

  it('returns no schedule for webhook triggers', () => {
    const webhook = { type: 'webhook' } as WebhookTrigger;
    expect(triggerSchedule(webhook, {}, defaults)).toBeNull();
  });
});

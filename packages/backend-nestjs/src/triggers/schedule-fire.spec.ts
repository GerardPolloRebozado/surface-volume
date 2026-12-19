import { findTrigger } from '../apps';
import { nextRunAt } from '../scheduler/next-run';
import type { ScheduleTrigger } from '../workflow';
import { externalIdForEvent } from './event-id';
import { scheduledFire } from './schedule-fire';

const daily = findTrigger('timer', 'every_day_at') as ScheduleTrigger;
const interval = findTrigger('timer', 'every_interval') as ScheduleTrigger;
const schedule = daily.schedule(
  { time: '09:00', timezone: 'UTC' },
  { timezone: 'UTC' },
);

describe('scheduledFire', () => {
  it('keys the event by the due slot, not by the time the job ran', () => {
    const late = new Date('2026-12-07T09:00:42.000Z');
    const fired = scheduledFire(
      daily,
      schedule,
      '2026-12-07T09:00:00.000Z',
      late,
    );
    expect(externalIdForEvent(fired.event)).toBe('2026-12-07T09:00:00.000Z');
    expect(fired.event.data.fired_at).toBe('2026-12-07T09:00:00.000Z');
  });

  it('gives the same dedupe key when the same slot is delivered twice', () => {
    const due = '2026-12-07T09:00:00.000Z';
    const first = scheduledFire(daily, schedule, due, new Date(due));
    const again = scheduledFire(
      daily,
      schedule,
      due,
      new Date('2026-12-07T09:05:00.000Z'),
    );
    expect(externalIdForEvent(again.event)).toBe(
      externalIdForEvent(first.event),
    );
  });

  it('never schedules the same slot again when the job runs early', () => {
    const early = new Date('2026-12-07T08:59:59.900Z');
    const fired = scheduledFire(
      daily,
      schedule,
      '2026-12-07T09:00:00.000Z',
      early,
    );
    expect(nextRunAt(schedule, fired.nextAfter)).toEqual(
      new Date('2026-12-08T09:00:00.000Z'),
    );
  });

  it('counts an on-time interval from the slot, without drifting', () => {
    const every5 = interval.schedule(
      { interval_minutes: 5 },
      { timezone: 'UTC' },
    );
    const slot = '2026-12-07T16:19:33.091Z';
    const fired = scheduledFire(
      interval,
      every5,
      slot,
      new Date('2026-12-07T16:19:33.050Z'),
    );
    expect(nextRunAt(every5, fired.nextAfter)).toEqual(
      new Date('2026-12-07T16:24:33.091Z'),
    );
  });

  it('does not repeat a cron slot when the job runs exactly on it', () => {
    const due = '2026-12-07T09:00:00.000Z';
    const fired = scheduledFire(daily, schedule, due, new Date(due));
    expect(nextRunAt(schedule, fired.nextAfter)).toEqual(
      new Date('2026-12-08T09:00:00.000Z'),
    );
  });

  it('counts an interval from when the job ran when it ran late', () => {
    const every30 = interval.schedule(
      { interval_minutes: 30 },
      { timezone: 'UTC' },
    );
    const late = new Date('2026-12-07T09:10:00.000Z');
    const fired = scheduledFire(
      interval,
      every30,
      '2026-12-07T09:00:00.000Z',
      late,
    );
    expect(nextRunAt(every30, fired.nextAfter)).toEqual(
      new Date('2026-12-07T09:40:00.000Z'),
    );
  });

  it('falls back to the current time for an unreadable due date', () => {
    const now = new Date('2026-12-07T09:00:00.000Z');
    const fired = scheduledFire(daily, schedule, 'not-a-date', now);
    expect(fired.event.id).toBe('2026-12-07T09:00:00.000Z');
  });
});

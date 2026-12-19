import { TriggerInputError } from '../../workflow';
import { nextRunAt } from '../../scheduler/next-run';
import { findApp, findTrigger } from '../index';
import { everyDayAtTrigger } from './triggers/every-day-at.trigger';
import { everyIntervalTrigger } from './triggers/every-interval.trigger';

const defaults = { timezone: 'Europe/Madrid' };

describe('timer app', () => {
  it('is registered without auth and exposes both schedule triggers', () => {
    const app = findApp('timer');
    expect(app?.auth).toEqual({ type: 'none' });
    expect(Object.keys(app?.triggers ?? {})).toEqual([
      'every_day_at',
      'every_interval',
    ]);
    expect(findTrigger('timer', 'every_day_at')?.type).toBe('schedule');
    expect(findTrigger('timer', 'every_interval')?.type).toBe('schedule');
  });
});

describe('every_day_at', () => {
  it('builds a daily cron in the given timezone', () => {
    expect(
      everyDayAtTrigger.schedule(
        { time: '09:05', timezone: 'America/New_York' },
        defaults,
      ),
    ).toEqual({
      cron: '5 9 * * *',
      intervalSec: null,
      timezone: 'America/New_York',
    });
  });

  it('falls back to the account timezone when none is picked', () => {
    expect(
      everyDayAtTrigger.schedule({ time: '9:00', timezone: '' }, defaults)
        .timezone,
    ).toBe('Europe/Madrid');
  });

  it('restricts the cron to the selected days, as an array or a list string', () => {
    expect(
      everyDayAtTrigger.schedule(
        { time: '09:00', days: ['fri', 'mon', 'wed', 'mon'] },
        defaults,
      ).cron,
    ).toBe('0 9 * * 1,3,5');
    expect(
      everyDayAtTrigger.schedule({ time: '09:00', days: 'sun, sat' }, defaults)
        .cron,
    ).toBe('0 9 * * 0,6');
  });

  it('treats no days and all seven days as every day', () => {
    const all = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    expect(
      everyDayAtTrigger.schedule({ time: '09:00', days: [] }, defaults).cron,
    ).toBe('0 9 * * *');
    expect(
      everyDayAtTrigger.schedule({ time: '09:00', days: all }, defaults).cron,
    ).toBe('0 9 * * *');
  });

  it.each([
    [{ time: '24:00' }],
    [{ time: '9am' }],
    [{}],
    [{ time: '09:00', days: ['someday'] }],
    [{ time: '09:00', timezone: 'Mars/Olympus' }],
  ])('rejects invalid inputs %j', (inputs) => {
    expect(() => everyDayAtTrigger.schedule(inputs, defaults)).toThrow(
      TriggerInputError,
    );
  });

  it('schedules weekdays at 09:00 local time across a DST change', () => {
    const schedule = everyDayAtTrigger.schedule(
      { time: '09:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] },
      defaults,
    );
    const fridayMorning = new Date('2026-03-27T07:59:00.000Z');
    expect(nextRunAt(schedule, fridayMorning)).toEqual(
      new Date('2026-03-27T08:00:00.000Z'),
    );
    const afterFriday = new Date('2026-03-27T08:00:01.000Z');
    expect(nextRunAt(schedule, afterFriday)).toEqual(
      new Date('2026-03-30T07:00:00.000Z'),
    );
  });

  it('fires an event keyed by the scheduled slot with the local weekday', () => {
    const schedule = everyDayAtTrigger.schedule(
      { time: '00:30', timezone: 'Asia/Tokyo' },
      defaults,
    );
    const slot = new Date('2026-12-06T15:30:00.000Z');
    expect(everyDayAtTrigger.fire(slot, schedule)).toEqual({
      id: '2026-12-06T15:30:00.000Z',
      occurredAt: '2026-12-06T15:30:00.000Z',
      data: { fired_at: '2026-12-06T15:30:00.000Z', day_of_week: 'Monday' },
    });
  });

  it('declares the outputs it emits', () => {
    expect(everyDayAtTrigger.outputFields.map((field) => field.key)).toEqual(
      Object.keys(everyDayAtTrigger.sample),
    );
  });
});

describe('every_interval', () => {
  it('converts minutes to an interval with no cron', () => {
    expect(
      everyIntervalTrigger.schedule({ interval_minutes: 30 }, defaults),
    ).toEqual({ cron: null, intervalSec: 1800, timezone: null });
    expect(
      everyIntervalTrigger.schedule({ interval_minutes: '5' }, defaults)
        .intervalSec,
    ).toBe(300);
  });

  it.each([[4], [0], [-10], [7.5], ['abc'], [undefined]])(
    'rejects interval_minutes %p',
    (interval_minutes) => {
      expect(() =>
        everyIntervalTrigger.schedule({ interval_minutes }, defaults),
      ).toThrow(TriggerInputError);
    },
  );

  it('fires an event keyed by the scheduled slot', () => {
    const schedule = everyIntervalTrigger.schedule(
      { interval_minutes: 30 },
      defaults,
    );
    expect(
      everyIntervalTrigger.fire(new Date('2026-12-07T09:30:00.000Z'), schedule),
    ).toEqual({
      id: '2026-12-07T09:30:00.000Z',
      occurredAt: '2026-12-07T09:30:00.000Z',
      data: { fired_at: '2026-12-07T09:30:00.000Z' },
    });
  });
});

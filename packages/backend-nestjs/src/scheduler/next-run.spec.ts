import { nextRunAt } from './next-run';

describe('nextRunAt', () => {
  it('uses the interval when there is no cron expression', () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    expect(nextRunAt({ cron: null, intervalSec: 180 }, from)).toEqual(
      new Date('2026-01-01T00:03:00.000Z'),
    );
  });

  it('falls back to one minute', () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    expect(nextRunAt({ cron: null, intervalSec: null }, from)).toEqual(
      new Date('2026-01-01T00:01:00.000Z'),
    );
  });

  it('uses the cron expression when present', () => {
    const from = new Date('2026-01-01T00:00:30.000Z');
    expect(nextRunAt({ cron: '0 * * * *', intervalSec: 600 }, from)).toEqual(
      new Date('2026-01-01T01:00:00.000Z'),
    );
  });
});

describe('nextRunAt with a timezone', () => {
  it('evaluates the cron expression in the trigger timezone', () => {
    const from = new Date('2026-12-07T00:00:00.000Z');
    expect(
      nextRunAt(
        { cron: '0 9 * * *', intervalSec: null, timezone: 'Europe/Paris' },
        from,
      ),
    ).toEqual(new Date('2026-12-07T08:00:00.000Z'));
  });

  it('keeps the local hour across daylight saving time', () => {
    const from = new Date('2026-07-01T00:00:00.000Z');
    expect(
      nextRunAt(
        { cron: '0 9 * * *', intervalSec: null, timezone: 'Europe/Paris' },
        from,
      ),
    ).toEqual(new Date('2026-07-01T07:00:00.000Z'));
  });

  it('uses UTC when the timezone is null', () => {
    const from = new Date('2026-12-07T00:00:00.000Z');
    expect(
      nextRunAt({ cron: '0 9 * * *', intervalSec: null, timezone: null }, from),
    ).toEqual(new Date('2026-12-07T09:00:00.000Z'));
  });
});

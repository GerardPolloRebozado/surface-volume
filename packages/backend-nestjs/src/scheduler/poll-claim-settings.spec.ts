import { pollClaimSettings } from './schedule.service';

describe('pollClaimSettings', () => {
  it('uses the defaults when nothing is configured', () => {
    expect(pollClaimSettings()).toEqual({
      cron: '*/15 * * * *',
      batch: 100,
    });
  });

  it('uses valid configured values', () => {
    expect(pollClaimSettings('*/5 * * * *', '25')).toEqual({
      cron: '*/5 * * * *',
      batch: 25,
    });
  });

  it('falls back on an invalid cron expression', () => {
    expect(pollClaimSettings('not a cron', '50').cron).toBe('*/15 * * * *');
  });

  it('falls back on invalid batch values', () => {
    for (const value of ['0', '-3', 'abc', '1.5']) {
      expect(pollClaimSettings(undefined, value).batch).toBe(100);
    }
  });

  it('accepts any positive integer', () => {
    expect(pollClaimSettings(undefined, '5000').batch).toBe(5000);
  });
});

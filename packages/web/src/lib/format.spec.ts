import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Translate } from '../i18n/index.ts'
import { duration, longDate, number, relativeTime, runDuration, runTime } from './format.ts'

const t: Translate = (key, params) =>
  params?.n !== undefined ? `${key}:${params.n}` : key

const now = new Date('2026-12-28T12:00:00.000Z')
const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000).toISOString()

describe('relativeTime', () => {
  it('says just now for the current minute and for future timestamps', () => {
    assert.equal(relativeTime(t, minutesAgo(0), now), 'time.justNow')
    assert.equal(relativeTime(t, minutesAgo(-5), now), 'time.justNow')
  })

  it('steps through minutes, hours, yesterday and days', () => {
    assert.equal(relativeTime(t, minutesAgo(1), now), 'time.minutesAgo:1')
    assert.equal(relativeTime(t, minutesAgo(59), now), 'time.minutesAgo:59')
    assert.equal(relativeTime(t, minutesAgo(60), now), 'time.hoursAgo:1')
    assert.equal(relativeTime(t, minutesAgo(60 * 23), now), 'time.hoursAgo:23')
    assert.equal(relativeTime(t, minutesAgo(60 * 24), now), 'time.yesterday')
    assert.equal(relativeTime(t, minutesAgo(60 * 24 * 3), now), 'time.daysAgo:3')
  })
})

describe('runDuration and runTime', () => {
  const run = {
    queuedAt: '2026-12-28T11:00:00.000Z',
    startedAt: '2026-12-28T11:00:01.000Z',
    finishedAt: '2026-12-28T11:00:02.500Z',
  }

  it('measures started-to-finished only when both exist', () => {
    assert.equal(runDuration(run), 1500)
    assert.equal(runDuration({ ...run, startedAt: null }), null)
    assert.equal(runDuration({ ...run, finishedAt: null }), null)
  })

  it('falls back to queuedAt for the relative label', () => {
    const recent = new Date(Date.now() - 60 * 60_000).toISOString()
    assert.equal(
      runTime(t, { ...run, queuedAt: recent, finishedAt: recent }),
      'time.hoursAgo:1',
    )
    assert.equal(
      runTime(t, { ...run, queuedAt: recent, finishedAt: null }),
      'time.hoursAgo:1',
    )
  })
})

describe('locale formatting', () => {
  it('formats durations in milliseconds then seconds', () => {
    assert.equal(duration(250), '250 ms')
    assert.match(duration(1500), /^1[.,]5 s$/)
  })

  it('localizes numbers per locale', () => {
    assert.equal(number(1234.5, 1, 'en'), '1,234.5')
    assert.match(number(1234.5, 1, 'fr'), /234,5$/)
    assert.notEqual(number(1234.5, 1, 'fr'), number(1234.5, 1, 'en'))
    assert.match(number(1234.5, 1, 'es'), /234,5$/)
    assert.notEqual(number(1234.5, 1, 'es'), number(1234.5, 1, 'en'))
  })

  it('localizes long dates per locale', () => {
    const date = new Date('2026-12-28T12:00:00.000Z')
    assert.match(longDate(date, 'en'), /December/)
    assert.match(longDate(date, 'fr'), /décembre/)
    assert.match(longDate(date, 'ca'), /desembre/)
    assert.match(longDate(date, 'es'), /diciembre/)
  })
})

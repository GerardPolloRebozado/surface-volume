import { useMemo, useState } from 'react'

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { Stat } from '@/components/Stat'
import { useI18n, type Locale, type MessageKey } from '@/i18n'
import { duration, number, runDuration, runTime } from '@/lib/format'
import type { DeadLetterEntry } from '@/data/contract'
import { replayDeadLetter } from '@/lib/dead-letters'
import { PUBLIC_BACKEND_URL } from '@/lib/api-client'
import type { RunListItem } from '@/lib/runs'

type Filter = 'all' | 'failed'

function runTone(status: RunListItem['status']): { label: MessageKey; tone: 'ok' | 'bad' | 'pending'; icon: 'check' | 'x' | 'clock' } {
  switch (status) {
    case 'succeeded':
      return { label: 'status.run.succeeded', tone: 'ok', icon: 'check' }
    case 'failed':
    case 'cancelled':
      return { label: status === 'failed' ? 'status.run.failed' : 'status.run.cancelled', tone: 'bad', icon: 'x' }
    default:
      return { label: status === 'running' ? 'status.run.running' : status === 'waiting' ? 'status.run.waiting' : 'status.run.queued', tone: 'pending', icon: 'clock' }
  }
}

export function RunsRoute({
  locale,
  runs,
  deadLetters = [],
}: {
  locale: Locale
  runs: RunListItem[]
  deadLetters?: DeadLetterEntry[]
}) {
  return (
    <I18nProvider locale={locale}>
      <Runs runs={runs} initialDeadLetters={deadLetters} />
    </I18nProvider>
  )
}

function Runs({
  runs,
  initialDeadLetters,
}: {
  runs: RunListItem[]
  initialDeadLetters: DeadLetterEntry[]
}) {
  const { locale, t, plural } = useI18n()
  const [filter, setFilter] = useState<Filter>('all')
  const [deadLetters, setDeadLetters] = useState<DeadLetterEntry[]>(initialDeadLetters)
  const [replayingId, setReplayingId] = useState<string | null>(null)
  const [replayError, setReplayError] = useState<string | null>(null)
  const [replayedRunId, setReplayedRunId] = useState<string | null>(null)

  async function handleReplay(id: string) {
    setReplayingId(id)
    setReplayError(null)
    try {
      const result = await replayDeadLetter('', PUBLIC_BACKEND_URL, id)
      if (!result) {
        setReplayError(t('runs.deadLetters.replayFailed'))
        return
      }
      setReplayedRunId(result.runId)
      setDeadLetters((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: 'replaying', replayRunId: result.runId } : item)),
      )
    } catch {
      setReplayError(t('runs.deadLetters.replayFailed'))
    } finally {
      setReplayingId(null)
    }
  }

  const visible = useMemo(
    () => (filter === 'failed' ? runs.filter((run) => run.status === 'failed' || run.status === 'cancelled') : runs),
    [filter, runs],
  )

  const weekRuns = useMemo(() => {
    const limit = Date.now() - 7 * 24 * 60 * 60 * 1000
    return runs.filter((run) => Date.parse(run.queuedAt) >= limit).length
  }, [runs])

  const stats = useMemo(() => {
    const finished = runs.filter((run) => run.finishedAt !== null)
    const succeeded = finished.filter((run) => run.status === 'succeeded').length
    const times = finished
      .map((run) => runDuration(run))
      .filter((value): value is number => value !== null)
    const failures = runs.filter((run) => run.status === 'failed' || run.status === 'cancelled')
    const byWorkflow = new Map<string, number>()
    for (const run of failures) {
      const name = run.workflow.name || t('runs.unknownWorkflow')
      byWorkflow.set(name, (byWorkflow.get(name) ?? 0) + 1)
    }
    let topFailure: { name: string; count: number } | null = null
    for (const [name, count] of byWorkflow) {
      if (!topFailure || count > topFailure.count) topFailure = { name, count }
    }
    return {
      rate: finished.length ? Math.round((succeeded / finished.length) * 100) : 0,
      failed: failures.length,
      average: times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0,
      topFailure,
    }
  }, [runs, t])

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.runs')} subtitle={t('runs.subtitle')} />

      <div className="scroll flex-1 overflow-auto">
        <Page>
          <div className="card p-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              <Stat value={number(weekRuns, 0, locale)} label={t('runs.thisWeek')} />
              <Stat value={`${number(stats.rate, 0, locale)} %`} label={t('runs.successRate')} />
              <Stat value={number(stats.failed, 0, locale)} label={t('runs.failed')} tone="bad" />
              <Stat value={duration(stats.average, locale)} label={t('runs.averageRun')} />
              <div>
                <div className="text-[18px] font-semibold leading-none">{stats.topFailure ? stats.topFailure.name : '—'}</div>
                <div className="mt-1 text-[11.5px] text-mute">{t('runs.mostFailing')}</div>
                <div className="mt-0.5 text-[10.5px] text-faint">
                  {stats.topFailure ? plural('runs.failedCount', stats.topFailure.count) : t('runs.noFailuresPeriod')}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">{t('runs.recent')}</h2>
            <div className="flex gap-1">
              {(['all', 'failed'] as Filter[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`btn btn-sm ${filter === value ? 'btn-accent' : ''}`}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {value === 'all' ? t('runs.filter.all') : t('runs.filter.failed')}
                </button>
              ))}
            </div>
          </div>

          <div className="card overflow-hidden p-0">
            {visible.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <div className="text-[13px] font-semibold">
                  {filter === 'failed' ? t('runs.noFailedTitle') : t('runs.emptyTitle')}
                </div>
                <div className="mt-1 text-[12px] text-mute">
                  {filter === 'failed'
                    ? t('runs.noFailedBody')
                    : t('runs.emptyBody')}
                </div>
              </div>
            ) : (
              visible.map((run, index) => {
                const outcome = runTone(run.status)
                const took = runDuration(run)
                return (
                  <div key={run.id}>
                    {index > 0 ? <div className="h-px bg-line" /> : null}
                    <div className="flex items-center gap-3 px-4 py-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-soft">
                        <Icon name={outcome.icon} size={14} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <a href={`/runs/${run.id}`} className="text-[13px] font-medium hover:underline">
                          {run.workflow.name}
                        </a>
                        <div className="text-[11.5px] text-mute">
                          {runTime(t, run)}
                          {took === null ? '' : ` · ${duration(took, locale)}`}
                        </div>
                      </div>
                      <Pill tone={outcome.tone === 'ok' ? 'ok' : outcome.tone === 'bad' ? 'bad' : 'neutral'}>
                        <Icon name={outcome.icon} size={12} />
                        {t(outcome.label)}
                      </Pill>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <h2 className="text-[14px] font-semibold">{t('runs.deadLetters.title')}</h2>
            <span className="text-[12px] text-mute">{deadLetters.length}</span>
          </div>

          {replayError ? (
            <div className="err rounded-xl border border-line bg-card p-3 text-[12px]" role="alert">{replayError}</div>
          ) : null}
          {replayedRunId ? (
            <div className="rounded-xl border border-line bg-card p-3 text-[12px]" role="status">
              {t('runs.deadLetters.replayQueued')}{' '}
              <a href={`/runs/${replayedRunId}`} className="font-mono underline">
                {replayedRunId.slice(0, 8)}
              </a>
            </div>
          ) : null}

          <div className="card overflow-hidden p-0">
            {deadLetters.length === 0 ? (
              <div className="px-6 py-8 text-center text-[12px] text-mute">
                {t('runs.deadLetters.empty')}
              </div>
            ) : (
              deadLetters.map((entry, index) => (
                <div key={entry.id}>
                  {index > 0 ? <div className="h-px bg-line" /> : null}
                  <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <a href={`/runs/${entry.runId}`} className="text-[13px] font-medium hover:underline">
                          {entry.workflowName}
                        </a>
                        <span className="font-mono text-[11.5px] text-mute">{entry.nodeId}</span>
                        <span className="pill pill-bad !py-0 !px-1.5 !text-[9.5px]">
                          {plural('runs.deadLetters.attempts', entry.attempts)}
                        </span>
                        {entry.errorKind ? (
                          <span className="pill !py-0 !px-1.5 !text-[9.5px]">{entry.errorKind}</span>
                        ) : null}
                      </div>
                      {entry.errorMessage ? (
                        <div className="err mt-1 text-[11.5px]">{entry.errorMessage}</div>
                      ) : null}
                    </div>
                    {entry.status === 'dead' ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-accent"
                        disabled={replayingId !== null}
                        onClick={() => handleReplay(entry.id)}
                      >
                        {replayingId === entry.id ? t('runs.deadLetters.replaying') : t('runs.deadLetters.replay')}
                      </button>
                    ) : (
                      <a href={entry.replayRunId ? `/runs/${entry.replayRunId}` : `/runs/${entry.runId}`}>
                        <Pill tone={entry.status === 'replayed' ? 'ok' : 'warn'}>
                          {t(entry.status === 'replayed' ? 'runs.deadLetters.status.replayed' : 'runs.deadLetters.status.replaying')}
                        </Pill>
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Page>
      </div>
    </div>
  )
}

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { Stat } from '@/components/Stat'
import type { RunDetail as RunDetailType, StepStatus } from '@/data/contract'
import { useI18n, type Locale } from '@/i18n'
import { runTime, runDuration, duration } from '@/lib/format'

function tone(status: string): 'ok' | 'bad' | 'warn' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed' || status === 'cancelled') return 'bad'
  return 'warn'
}

function stepTone(status: StepStatus): 'ok' | 'bad' | 'warn' | 'neutral' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed') return 'bad'
  if (status === 'pending' || status === 'running' || status === 'waiting') return 'warn'
  return 'neutral'
}

function json(value: unknown): string {
  if (value === null || value === undefined) return '—'
  return JSON.stringify(value, null, 2)
}

export function RunDetailRoute({ locale, run }: { locale: Locale; run: RunDetailType | null }) {
  return (
    <I18nProvider locale={locale}>
      <RunDetailView run={run} />
    </I18nProvider>
  )
}

function RunDetailView({ run }: { run: RunDetailType | null }) {
  const { locale, t, maybe } = useI18n()
  if (!run) {
    return (
      <div className="flex h-full flex-col">
        <Topbar title={t('nav.runDetail')} subtitle={t('run.notFound')} />
        <Page>
          <div className="card p-6">
            <p className="text-[13px] font-semibold" role="alert">{t('run.loadFailed')}</p>
            <a href="/runs" className="btn btn-quiet btn-sm mt-4">{t('run.backToRuns')}</a>
          </div>
        </Page>
      </div>
    )
  }

  const failed = run.steps.filter((step) => step.status === 'failed')
  const succeeded = run.steps.filter((step) => step.status === 'succeeded')
  const took = runDuration(run)

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.runDetail')} subtitle={t('run.subtitle', { mode: maybe(`status.mode.${run.mode}`, run.mode), time: runTime(t, run) })}>
        <a href="/runs" className="btn btn-quiet btn-sm">
          <Icon name="arrow-left" size={14} />
          {t('common.back')}
        </a>
        <Pill tone={tone(run.status)}>{maybe(`status.run.${run.status}`, run.status)}</Pill>
      </Topbar>

      <div className="scroll flex-1 overflow-auto">
        <Page>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <Stat label={t('run.stepsSucceeded')} value={String(succeeded.length)} />
            <Stat label={t('run.stepsFailed')} value={String(failed.length)} />
            <Stat label={t('run.duration')} value={took === null ? '—' : duration(took, locale)} />
          </div>

          {run.errorMessage ? (
            <div className="err mb-4 rounded-xl border border-line bg-card p-3" role="alert">
              <div className="text-[12px] font-semibold">{t('run.failedTitle')}</div>
              <div className="mt-1 text-[12px]">{run.errorMessage}</div>
              {run.errorNodeId ? <div className="mt-1 font-mono text-[11px] text-mute">{t('run.node', { id: run.errorNodeId })}</div> : null}
            </div>
          ) : null}

          <div className="card overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 text-[13px] font-semibold">{t('run.steps')}</h2>
            <div className="divide-line">
              {run.steps.map((step) => (
                <div key={step.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={stepTone(step.status)}>{maybe(`status.step.${step.status}`, step.status)}</Pill>
                    <h3 className="font-mono text-[12px] font-medium">{step.nodeId}</h3>
                    <span className="text-[11px] text-mute">{step.nodeType}</span>
                    <span className="text-[11px] text-faint">{t('run.attempt', { n: step.attempts })}</span>
                    {step.branchTaken ? <span className="pill !py-0 !px-1.5 !text-[9.5px]">{t('run.branch', { name: step.branchTaken })}</span> : null}
                    {step.errorKind ? <span className="pill pill-bad !py-0 !px-1.5 !text-[9.5px]">{step.errorKind}</span> : null}
                    <span className="ml-auto font-mono text-[10.5px] text-faint">{step.id.slice(0, 8)}</span>
                  </div>
                  {step.errorMessage ? <div className="err mt-1 text-[11.5px]" role="alert">{step.errorMessage}</div> : null}
                  <div className="mt-2 grid gap-2 lg:grid-cols-2">
                    <div>
                      <div className="text-[10.5px] font-semibold uppercase tracking-[.07em] text-faint">{t('run.inputs')}</div>
                      <pre className="code mt-1 max-h-40 overflow-auto">{json(step.inputs)}</pre>
                    </div>
                    <div>
                      <div className="text-[10.5px] font-semibold uppercase tracking-[.07em] text-faint">{t('run.outputs')}</div>
                      <pre className="code mt-1 max-h-40 overflow-auto">{json(step.outputs)}</pre>
                    </div>
                  </div>
                </div>
              ))}
              {run.steps.length === 0 ? <div className="px-4 py-6 text-center text-[12px] text-mute">{t('run.noSteps')}</div> : null}
            </div>
          </div>
        </Page>
      </div>
    </div>
  )
}

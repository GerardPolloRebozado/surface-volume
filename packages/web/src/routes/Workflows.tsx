import { useState } from 'react'

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { ListRow } from '@/components/ListRow'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { ServiceMark } from '@/components/ServiceMark'
import type { WorkflowListItem } from '@/data/contract'
import { useI18n, type Locale } from '@/i18n'
import { relativeTime } from '@/lib/format'
import { downloadTemplate } from '@/lib/templates'
import {
  createWorkflow,
  deleteWorkflow,
  disableWorkflow,
  enableWorkflow,
  runWorkflow,
} from '@/lib/workflows'

export function WorkflowsRoute({ locale, workflows }: { locale: Locale; workflows: WorkflowListItem[] }) {
  return (
    <I18nProvider locale={locale}>
      <Workflows workflows={workflows} />
    </I18nProvider>
  )
}

function Workflows({ workflows }: { workflows: WorkflowListItem[] }) {
  const { t, plural, maybe } = useI18n()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function act(action: () => Promise<unknown>, reload = true) {
    setBusy(true)
    setError('')
    try {
      await action()
      if (reload) window.location.reload()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.workflows')} subtitle={t('workflows.subtitle')} />

      <div className="scroll flex-1 overflow-auto">
        <Page>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="text-[12px] text-mute">
              {plural('workflows.count', workflows.length)}
            </div>
            <button
              type="button"
              className="btn btn-accent btn-sm"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const created = await createWorkflow(t('workflows.untitled'))
                  window.location.href = `/builder/${created.id}`
                }, false)
              }
            >
              {t('workflows.new')}
            </button>
          </div>

          {error ? <div className="err mb-4" role="alert">{error}</div> : null}

          {workflows.length > 0 ? (
            <div className="card p-0">
              {workflows.map((item, index) => {
                const workflow = item.workflow
                const tone = workflow.status === 'on' ? 'ok' : workflow.status === 'error' ? 'bad' : 'neutral'
                return (
                  <div key={workflow.id} className={index > 0 ? 'border-t border-line' : ''}>
                    <ListRow
                      leading={<Icon name="bolt" size={17} className="text-mute" />}
                      content={
                        <>
                          <a className="text-[13px] font-medium hover:underline" href={`/builder/${workflow.id}`}>
                            {workflow.name}
                          </a>
                          <div className="text-[11.5px] text-mute">
                            {item.services.length > 0 ? item.services.join(' · ') : t('workflows.noServices')}
                            {workflow.statusReason ? ` · ${workflow.statusReason}` : ''}
                          </div>
                          <div className="text-[11px] text-faint">
                            {workflow.lastRunAt
                              ? t('workflows.lastRun', { time: relativeTime(t, workflow.lastRunAt) })
                              : t('workflows.neverRun')}
                          </div>
                        </>
                      }
                      trailing={
                        <>
                          <Pill tone={tone}>{maybe(`status.workflow.${workflow.status}`, workflow.status)}</Pill>
                          <button
                            type="button"
                            className="btn btn-quiet btn-sm"
                            disabled={busy}
                            onClick={() => act(() => downloadTemplate(workflow.id), false)}
                            aria-label={`${t('templates.export')} ${workflow.name}`}
                          >
                            {t('templates.export')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-quiet btn-sm"
                            disabled={busy}
                            onClick={() => act(() => runWorkflow(workflow.id))}
                            aria-label={`${t('workflows.runNow')} ${workflow.name}`}
                          >
                            {t('workflows.runNow')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-quiet btn-sm"
                            disabled={busy}
                            onClick={() =>
                              act(() =>
                                workflow.status === 'on'
                                  ? disableWorkflow(workflow.id)
                                  : enableWorkflow(workflow.id),
                              )
                            }
                            aria-label={`${workflow.status === 'on' ? t('workflows.pause') : t('workflows.enable')} ${workflow.name}`}
                          >
                            {workflow.status === 'on' ? t('workflows.pause') : t('workflows.enable')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm btn-danger"
                            disabled={busy}
                            onClick={() => act(() => deleteWorkflow(workflow.id))}
                            aria-label={`${t('common.delete')} ${workflow.name}`}
                          >
                            {t('common.delete')}
                          </button>
                        </>
                      }
                    />
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="card px-6 py-10 text-center">
              <span className="grid mx-auto h-10 w-10 place-items-center rounded-xl bg-fill text-mute">
                <Icon name="grid" size={18} />
              </span>
              <div className="mt-3 text-[13px] font-semibold">{t('workflows.emptyTitle')}</div>
              <div className="mt-1 text-[12px] text-mute">{t('workflows.emptyBody')}</div>
            </div>
          )}

          <div className="mt-5 text-[11px] font-semibold uppercase tracking-[.09em] text-faint">
            {t('workflows.connectedServices')}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {Array.from(new Set(workflows.flatMap((item) => item.services))).map((name) => (
              <span key={name} className="flex items-center gap-2 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12px]">
                <ServiceMark id={name.toLowerCase()} size={16} />
                {name}
              </span>
            ))}
            {workflows.every((item) => item.services.length === 0) ? (
              <span className="text-[12px] text-mute">{t('workflows.connectHint')}</span>
            ) : null}
          </div>
        </Page>
      </div>
    </div>
  )
}

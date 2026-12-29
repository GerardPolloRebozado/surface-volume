import { useEffect, useState } from 'react'

import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { Topbar } from '@/components/Topbar'
import type { ConnectionResource, TemplateDetail } from '@/data/contract'
import { useI18n, type Locale } from '@/i18n'
import { listConnections } from '@/lib/services'
import { getSharedTemplate, getTemplate, useTemplate } from '@/lib/templates'

export function TemplateDetailRoute({ locale, id }: { locale: Locale; id: string }) {
  return (
    <I18nProvider locale={locale}>
      <Detail id={id} />
    </I18nProvider>
  )
}

function Detail({ id }: { id: string }) {
  const { t } = useI18n()
  const [template, setTemplate] = useState<TemplateDetail | null>(null)
  const [connections, setConnections] = useState<ConnectionResource[]>([])
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const token = new URLSearchParams(window.location.search).get('token') ?? ''

  useEffect(() => {
    const load = token ? getSharedTemplate(token) : getTemplate(id)
    load
      .then(setTemplate)
      .catch((cause: unknown) => setError((cause as Error).message))
    listConnections()
      .then(setConnections)
      .catch(() => setConnections([]))
  }, [id, token])

  async function apply() {
    setBusy(true)
    setError('')
    try {
      await useTemplate(id, token || undefined, chosen)
      window.location.href = '/workflows'
    } catch (cause) {
      setError((cause as Error).message)
      setBusy(false)
    }
  }

  const nodes = Array.isArray(template?.definition?.nodes)
    ? (template.definition.nodes as Record<string, unknown>[])
    : []

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('templates.detail')} subtitle={t('templates.detailHint')}>
        <a href="/templates" className="btn btn-ghost btn-sm">{t('templates.back')}</a>
      </Topbar>
      <div className="scroll flex-1 overflow-auto">
        <Page maxWidth={720}>
          {error ? <div role="alert" className="err mb-4">{error}</div> : null}
          {template ? (
            <>
              <div className="card p-5">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    <Icon name="layers" size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h1 className="text-[20px] font-semibold tracking-tight">{template.title}</h1>
                    <p className="text-[12.5px] text-mute">{template.description}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {template.requiredApps.map((app) => <Pill key={app}>{app}</Pill>)}
                      <Pill tone="accent">{template.visibility}</Pill>
                      <Pill>{t('templates.uses', { n: template.useCount })}</Pill>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card p-5 mt-4">
                <h2 className="text-[13px] font-semibold">{t('templates.preview')}</h2>
                <ol className="mt-3 space-y-2">
                  {nodes.map((node, index) => (
                    <li key={String(node.id ?? index)} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-[12.5px]">
                      <span className="grid h-6 w-6 place-items-center rounded-md bg-fill text-[11px] font-semibold text-mute">{index + 1}</span>
                      <span className="font-medium">{String(node.name ?? node.type ?? node.id ?? '')}</span>
                      <span className="text-mute">{String(node.appId ?? '')} {String(node.actionKey ?? node.triggerKey ?? '')}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="card p-5 mt-4">
                <h2 className="text-[13px] font-semibold">{t('templates.allApps')}</h2>
                <div className="mt-3 space-y-3">
                  {template.requiredApps.map((app) => (
                    <label key={app} className="block text-[12px] text-mute">
                      {app}
                      <select
                        className="input mt-1 w-full text-[12px]"
                        value={chosen[app] ?? ''}
                        onChange={(event) => setChosen((current) => ({ ...current, [app]: event.target.value }))}
                      >
                        <option value="">—</option>
                        {connections.filter((item) => item.appId === app && item.status === 'active').map((item) => (
                          <option key={item.id} value={item.id}>{item.account ?? item.appName}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <button type="button" className="btn btn-accent mt-4" disabled={busy} onClick={() => void apply()}>
                  {t('templates.use')}
                </button>
              </div>
            </>
          ) : null}
        </Page>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'

import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { ListRow } from '@/components/ListRow'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { Topbar } from '@/components/Topbar'
import type { TemplateEntry } from '@/data/contract'
import { useI18n, type Locale } from '@/i18n'
import { importTemplate, listTemplates, useTemplate } from '@/lib/templates'

export function TemplatesRoute({ locale }: { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <Templates />
    </I18nProvider>
  )
}

function Templates() {
  const { t } = useI18n()
  const [templates, setTemplates] = useState<TemplateEntry[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    listTemplates()
      .then(setTemplates)
      .catch((cause: unknown) => setError((cause as Error).message))
  }, [])

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const parsed = JSON.parse(await file.text()) as Parameters<typeof importTemplate>[0]
      await importTemplate(parsed)
      setTemplates(await listTemplates())
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function use(id: string) {
    setBusy(true)
    setError('')
    try {
      await useTemplate(id)
      window.location.href = '/workflows'
    } catch (cause) {
      setError((cause as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.templates')} subtitle={t('templates.subtitle')} />
      <div className="scroll flex-1 overflow-auto">
        <Page>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="text-[12px] text-mute">{t('templates.hint')}</div>
            <label className="btn btn-ghost btn-sm cursor-pointer">
              {busy ? t('templates.importing') : t('templates.import')}
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                className="hidden"
                disabled={busy}
                onChange={(event) => void onFile(event)}
              />
            </label>
          </div>
          {error ? <div role="alert" className="mb-3 text-[12px] text-bad">{error}</div> : null}
          <div className="card divide-y divide-line p-0">
            {templates.length === 0 ? (
              <div className="p-4 text-[12px] text-mute">{t('templates.empty')}</div>
            ) : (
              templates.map((template) => (
                <ListRow
                  key={template.id}
                  leading={<Icon name="layers" size={16} className="text-mute" />}
                  content={
                    <>
                      <div className="text-[13px] font-medium">{template.title}</div>
                      <div className="text-[11.5px] text-mute">{template.description}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {template.requiredApps.map((app) => (
                          <Pill key={app}>{app}</Pill>
                        ))}
                      </div>
                    </>
                  }
                  trailing={
                    <button
                      type="button"
                      className="btn btn-accent btn-sm"
                      disabled={busy}
                      onClick={() => void use(template.id)}
                    >
                      {t('templates.use')}
                    </button>
                  }
                />
              ))
            )}
          </div>
        </Page>
      </div>
    </div>
  )
}

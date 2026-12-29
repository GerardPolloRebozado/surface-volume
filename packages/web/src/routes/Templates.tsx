import { useEffect, useRef, useState } from 'react'

import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { ListRow } from '@/components/ListRow'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { Topbar } from '@/components/Topbar'
import type { TemplateEntry } from '@/data/contract'
import { useI18n, type Locale } from '@/i18n'
import {
  importSharedTemplate,
  importTemplate,
  listTemplates,
  setTemplateVisibility,
  useTemplate,
} from '@/lib/templates'

export function TemplatesRoute({ locale }: { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <Templates />
    </I18nProvider>
  )
}

function Templates() {
  const { t } = useI18n()
  const [scope, setScope] = useState<'public' | 'mine'>('public')
  const [query, setQuery] = useState('')
  const [app, setApp] = useState('')
  const [sort, setSort] = useState<'recent' | 'popular'>('recent')
  const [templates, setTemplates] = useState<TemplateEntry[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  async function load() {
    try {
      setTemplates(await listTemplates({ scope, q: query, app, sort }))
    } catch (cause) {
      setError((cause as Error).message)
    }
  }

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('token')
    if (fromUrl) setToken(fromUrl)
    void load()
  }, [scope, query, app, sort])

  async function act(action: () => Promise<unknown>, message = '') {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      if (message) setNotice(message)
      await load()
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const parsed = JSON.parse(await file.text()) as Parameters<typeof importTemplate>[0]
    await act(() => importTemplate(parsed), t('templates.import'))
    if (fileInput.current) fileInput.current.value = ''
  }

  async function importByToken() {
    if (!token.trim()) return
    await act(() => importSharedTemplate(token.trim()), t('templates.importToken'))
  }

  async function copyLink(entry: TemplateEntry) {
    if (!entry.shareToken) return
    const link = `${window.location.origin}/templates/${encodeURIComponent(entry.id)}?token=${entry.shareToken}`
    try {
      await navigator.clipboard.writeText(link)
      setNotice(t('templates.copied'))
    } catch {
      setError(link)
    }
  }

  const apps = [...new Set(templates.flatMap((entry) => entry.requiredApps))].sort()

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.templates')} subtitle={t('templates.subtitle')} />
      <div className="scroll flex-1 overflow-auto">
        <Page>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="seg flex" role="tablist">
              {(['public', 'mine'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={scope === value}
                  className={scope === value ? 'active' : ''}
                  onClick={() => setScope(value)}
                >
                  {t(value === 'public' ? 'templates.marketplace' : 'templates.mine')}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn btn-ghost btn-sm cursor-pointer">
                {busy ? t('templates.importing') : t('templates.import')}
                <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" disabled={busy} onChange={(event) => void onFile(event)} />
              </label>
              <input
                type="search"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder={t('templates.token')}
                aria-label={t('templates.token')}
                className="input !w-auto max-w-[220px] text-[12px]"
              />
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !token.trim()} onClick={() => void act(importByToken)}>
                {t('templates.importToken')}
              </button>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('templates.search')}
              aria-label={t('templates.search')}
              className="input !w-auto min-w-[220px] flex-1 text-[12px]"
            />
            <select value={app} onChange={(event) => setApp(event.target.value)} aria-label={t('templates.allApps')} className="input !w-auto text-[12px]">
              <option value="">{t('templates.allApps')}</option>
              {apps.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select value={sort} onChange={(event) => setSort(event.target.value as 'recent' | 'popular')} aria-label={t('templates.recent')} className="input !w-auto text-[12px]">
              <option value="recent">{t('templates.recent')}</option>
              <option value="popular">{t('templates.popular')}</option>
            </select>
          </div>

          {error ? <div role="alert" className="err mb-3">{error}</div> : null}
          {notice ? <div role="status" className="mb-3 text-[12px] text-accent">{notice}</div> : null}

          <div className="card divide-y divide-line p-0">
            {templates.length === 0 ? (
              <div className="p-4 text-[12px] text-mute">{t('templates.noResults')}</div>
            ) : (
              templates.map((entry) => (
                <ListRow
                  key={entry.id}
                  leading={<Icon name="layers" size={16} className="text-mute" />}
                  content={
                    <>
                      <a href={`/templates/${entry.id}`} className="text-[13px] font-medium hover:underline">{entry.title}</a>
                      <div className="text-[11.5px] text-mute">
                        {entry.authorName ? t('templates.by', { author: entry.authorName }) : ''}
                        {' · '}
                        {t('templates.uses', { n: entry.useCount })}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {entry.requiredApps.map((value) => <Pill key={value}>{value}</Pill>)}
                        <Pill tone={entry.visibility === 'public' ? 'ok' : 'neutral'}>{entry.visibility}</Pill>
                      </div>
                    </>
                  }
                  trailing={
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <a href={`/templates/${entry.id}`} className="btn btn-quiet btn-sm">{t('templates.open')}</a>
                      <button
                        type="button"
                        className="btn btn-accent btn-sm"
                        disabled={busy}
                        onClick={() => void act(() => useTemplate(entry.id), '')}
                      >
                        {t('templates.use')}
                      </button>
                      {scope === 'mine' ? (
                        <>
                          <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => void act(() => setTemplateVisibility(entry.id, 'public'))}>
                            {t('templates.publish')}
                          </button>
                          <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => void act(() => setTemplateVisibility(entry.id, 'unlisted'))}>
                            {t('templates.unlist')}
                          </button>
                          <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => void act(() => setTemplateVisibility(entry.id, 'private'))}>
                            {t('templates.hide')}
                          </button>
                          {entry.shareToken ? (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyLink(entry)}>
                              {t('templates.copyLink')}
                            </button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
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

import { useEffect, useState } from 'react'

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { ListRow } from '@/components/ListRow'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { ServiceMark } from '@/components/ServiceMark'
import type { AppCatalogueEntry, ConnectionResource, CustomConnectorResource } from '@/data/contract'
import { useI18n, type Locale, type MessageKey } from '@/i18n'
import { connectApp, createCustomConnector, deleteConnection, deleteCustomConnector, disconnect, startOAuth, testConnection } from '@/lib/services'

type Tone = 'ok' | 'bad' | 'warn'
type AuthField = AppCatalogueEntry['auth']['fields'][number]

function choiceEntries(choices: unknown): [string, string][] {
  if (Array.isArray(choices)) {
    return choices.flatMap((choice: unknown) => {
      if (!choice || typeof choice !== 'object') return []
      const { value, label } = choice as { value?: unknown; label?: unknown }
      return typeof value === 'string' ? [[value, typeof label === 'string' ? label : value] as [string, string]] : []
    })
  }
  if (choices && typeof choices === 'object') {
    return Object.entries(choices).map(([value, label]) => [value, typeof label === 'string' ? label : value])
  }
  return []
}

function defaultValue(field: AuthField): string {
  return typeof field.default === 'string' ? field.default : ''
}

function withDefaults(fields: AuthField[], values: Record<string, string>): Record<string, string> {
  const filled = { ...values }
  for (const field of fields) {
    if (filled[field.key] === undefined && defaultValue(field) !== '') filled[field.key] = defaultValue(field)
  }
  return filled
}

function oauthErrorKey(reason: string): MessageKey {
  if (reason === 'denied') return 'services.oauthError.denied'
  if (reason === 'expired') return 'services.oauthError.expired'
  return 'services.oauthError.exchange_failed'
}

function status(status: ConnectionResource['status']): { label: MessageKey | null; tone: Tone } {
  if (status === 'active') return { label: 'services.status.active', tone: 'ok' }
  if (status === 'revoked') return { label: 'services.status.revoked', tone: 'warn' }
  if (status === 'error' || status === 'expired') return { label: 'services.status.broken', tone: 'bad' }
  return { label: null, tone: 'warn' }
}

interface ServicesProps {
  apps: AppCatalogueEntry[]
  connections: ConnectionResource[]
  customConnectors?: CustomConnectorResource[]
  initialApp?: string | null
  oauthConnectedAppId?: string | null
  oauthError?: string | null
}

export function ServicesRoute({ locale, ...props }: ServicesProps & { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <Services {...props} />
    </I18nProvider>
  )
}

function Services({
  apps,
  connections,
  customConnectors = [],
  initialApp = null,
  oauthConnectedAppId = null,
  oauthError = null,
}: ServicesProps) {
  const { t, plural } = useI18n()
  const [open, setOpen] = useState<string | null>(() => {
    const app = apps.find((item) => item.id === initialApp)
    return app && (app.auth.fields?.length ?? 0) > 0 ? app.id : null
  })
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customSlug, setCustomSlug] = useState('')
  const [customColor, setCustomColor] = useState('#4756a8')
  const [customIcon, setCustomIcon] = useState('bolt')
  const [customSpec, setCustomSpec] = useState('')
  const [customError, setCustomError] = useState('')
  const [customBusy, setCustomBusy] = useState(false)

  const colorChoices = ['#4756a8', '#6364ff', '#b3261e', '#17764a', '#6a3d9a', '#3a3a40', '#1b6fc4', '#6150a8', '#4a3f8f', '#8a5a00', '#5a5a63', '#0f766e', '#c2410c', '#7c3aed', '#2563eb', '#dc2626']
  const iconChoices = ['bolt', 'mail', 'folder', 'chat', 'page', 'calendar', 'layers', 'code', 'check', 'user', 'link', 'clock', 'filter', 'search', 'copy', 'eye', 'shield', 'sliders', 'refresh', 'external', 'trash', 'info', 'alert', 'plus']

  const connected = connections.filter((item) => item.status === 'active').length

  useEffect(() => {
    if (!initialApp) return
    document.getElementById(`service-${initialApp}`)?.scrollIntoView({ block: 'center' })
  }, [initialApp])

  async function beginOAuth(appId: string) {
    setBusy(true)
    setError('')
    try {
      window.location.assign(await startOAuth(appId))
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  async function save(appId: string, fields: AuthField[]) {
    setBusy(true)
    setError('')
    try {
      await connectApp(appId, withDefaults(fields, values))
      window.location.reload()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  async function check(id: string) {
    setBusy(true)
    setError('')
    try {
      const result = await testConnection(id)
      if (!result.ok) setError(result.message ?? t('services.providerRejected'))
      window.location.reload()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  async function remove(id: string) {
    setBusy(true)
    setError('')
    try {
      await disconnect(id)
      window.location.reload()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  async function forget(id: string, name: string) {
    const confirmed = window.confirm(t('services.confirmDelete', { name }))
    if (!confirmed) return
    setBusy(true)
    setError('')
    try {
      await deleteConnection(id)
      window.location.reload()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  async function createCustom() {
    setCustomBusy(true)
    setCustomError('')
    try {
      const spec = JSON.parse(customSpec) as Record<string, unknown>
      if (customColor.trim()) spec.color = customColor.trim()
      if (customIcon.trim()) spec.icon = customIcon.trim()
      const payload = { slug: customSlug.trim(), spec }
      await createCustomConnector(payload as never)
      window.location.reload()
    } catch (err) {
      setCustomError((err as Error).message)
      setCustomBusy(false)
    }
  }

  async function removeCustom(id: string) {
    setCustomBusy(true)
    setCustomError('')
    try {
      await deleteCustomConnector(id)
      window.location.reload()
    } catch (err) {
      setCustomError((err as Error).message)
      setCustomBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.services')} subtitle={t('services.subtitle')} />

      <div className="scroll flex-1 overflow-auto">
        <Page>
          {oauthConnectedAppId ? (
            <p role="status" className="card mb-4 px-4 py-3 text-[13px]">
              {t('services.oauthConnected', {
                name: apps.find((app) => app.id === oauthConnectedAppId)?.name ?? oauthConnectedAppId,
              })}
            </p>
          ) : null}
          {oauthError ? (
            <div className="err mb-4" role="alert">
              {t(oauthErrorKey(oauthError))}
            </div>
          ) : null}
          {connections.length > 0 ? (
            <div className="card p-0">
              <div className="border-b border-line px-4 py-3 text-[13px] font-semibold">
                {t('services.yourConnections', { active: connected, total: connections.length })}
              </div>
              {connections.map((item, index) => {
                const current = status(item.status)
                return (
                  <div key={item.id} className={index > 0 ? 'border-t border-line' : ''}>
                    <ListRow
                      leading={<ServiceMark id={item.appId} size={28} />}
                      content={
                        <>
                          <div className="text-[13px] font-medium">{item.appName}</div>
                          <div className="text-[11.5px] text-mute">{item.account ?? t('services.noAccountLabel')}</div>
                        </>
                      }
                      trailing={
                        <>
                          <Pill tone={current.tone}>{current.label ? t(current.label) : item.status}</Pill>
                          <button
                            type="button"
                            className="btn btn-quiet btn-sm"
                            disabled={busy}
                            onClick={() => check(item.id)}
                          >
                            {t('services.test')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm btn-danger"
                            disabled={busy}
                            onClick={() => remove(item.id)}
                          >
                            {t('services.disconnect')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm btn-danger"
                            disabled={busy}
                            onClick={() => forget(item.id, item.appName)}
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
                <Icon name="bolt" size={18} />
              </span>
              <div className="mt-3 text-[13px] font-semibold">{t('services.emptyTitle')}</div>
              <div className="mt-1 text-[12px] text-mute">
                {t('services.emptyBody')}
              </div>
            </div>
          )}

          <div className="mt-5 text-[11px] font-semibold uppercase tracking-[.09em] text-faint">
            {t('services.available')}
          </div>
          <div className="mt-2 card p-0">
            {apps.map((app, index) => {
              const fields = app.auth.fields ?? []
              const isOpen = open === app.id
              return (
                <div
                  key={app.id}
                  id={`service-${app.id}`}
                  className={`${index > 0 ? 'border-t border-line' : ''} ${initialApp === app.id ? 'bg-fill' : ''}`}
                >
                  <ListRow
                    leading={<ServiceMark id={app.id} size={28} />}
                    content={
                      <>
                        <div className="text-[13px] font-medium">{app.name}</div>
                        <div className="text-[11.5px] text-mute">
                          {plural('services.triggerCount', Object.keys(app.triggers).length)} · {plural('services.actionCount', Object.keys(app.actions).length)}
                        </div>
                      </>
                    }
                    trailing={
                      <span className="flex items-center gap-2">
                        {app.auth.type === 'oauth2' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-accent"
                            disabled={busy}
                            onClick={() => beginOAuth(app.id)}
                          >
                            {t('services.connect')}
                          </button>
                        ) : null}
                        {fields.length > 0 ? (
                          <button
                            type="button"
                            className={app.auth.type === 'oauth2' ? 'btn btn-sm btn-ghost' : 'btn btn-sm btn-accent'}
                            onClick={() => {
                              setOpen(isOpen ? null : app.id)
                              setValues({})
                              setError('')
                            }}
                          >
                            {isOpen
                              ? t('common.close')
                              : app.auth.type === 'oauth2'
                                ? t('services.pasteToken')
                                : t('services.connect')}
                          </button>
                        ) : app.auth.type === 'oauth2' ? null : (
                          <Pill>{t('services.oauthOnly')}</Pill>
                        )}
                      </span>
                    }
                  />
                  {isOpen ? (
                    <div className="border-t border-line px-4 py-4">
                      {fields.map((field) => (
                        <label key={field.key} className="mb-3 block">
                          <span className="label">{field.label}</span>
                          {field.type === 'select' && choiceEntries(field.choices).length > 0 ? (
                            <select
                              className="select mt-1 w-full"
                              value={values[field.key] ?? defaultValue(field)}
                              onChange={(event) =>
                                setValues((current) => ({ ...current, [field.key]: event.target.value }))
                              }
                            >
                              {field.required || defaultValue(field) !== '' ? null : <option value="">{t('services.chooseOption')}</option>}
                              {choiceEntries(field.choices).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              className="input mt-1"
                              type={field.secret ? 'password' : 'text'}
                              value={values[field.key] ?? defaultValue(field)}
                              placeholder={field.key === 'instanceUrl' ? 'https://mastodon.social' : ''}
                              onChange={(event) =>
                                setValues((current) => ({ ...current, [field.key]: event.target.value }))
                              }
                            />
                          )}
                          {field.helpText ? <span className="hint mt-1 block">{field.helpText}</span> : null}
                        </label>
                      ))}
                      {error ? <div className="err mb-3">{error}</div> : null}
                      <button
                        type="button"
                        className="btn btn-accent btn-sm"
                        disabled={busy}
                        onClick={() => save(app.id, fields)}
                      >
                        {busy ? t('services.connecting') : t('services.connectApp', { name: app.name })}
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          <div className="mt-5 text-[11px] font-semibold uppercase tracking-[.09em] text-faint">
            {t('services.custom')}
          </div>
          <div className="card p-0">
            {customConnectors.length === 0 ? (
              <div className="px-4 py-4 text-[12px] text-mute">{t('services.customEmpty')}</div>
            ) : (
              customConnectors.map((connector, index) => (
                <div key={connector.id} className={index > 0 ? 'border-t border-line' : ''}>
                  <ListRow
                    leading={<ServiceMark id={connector.appId} color={connector.spec.color} icon={connector.spec.icon} size={28} />}
                    content={
                      <>
                        <div className="text-[13px] font-medium">{connector.name}</div>
                        <div className="text-[11.5px] text-mute">
                          {plural('services.actionCount', Object.keys(connector.spec.actions).length)} · {plural('services.triggerCount', Object.keys(connector.spec.triggers).length)}
                        </div>
                      </>
                    }
                    trailing={
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-danger"
                        disabled={customBusy}
                        onClick={() => removeCustom(connector.id)}
                      >
                        {t('common.delete')}
                      </button>
                    }
                  />
                </div>
              ))
            )}
          </div>

          <div className="mt-3">
            <button
              type="button"
              className="btn btn-sm btn-accent"
              onClick={() => setCustomOpen((value) => !value)}
            >
              {customOpen ? t('common.close') : t('services.customNew')}
            </button>
          </div>

          {customOpen ? (
            <div className="mt-3 card p-5">
              <label className="mb-3 block">
                <span className="label">{t('services.customSlug')}</span>
                <input
                  className="input mt-1"
                  value={customSlug}
                  placeholder="acme-crm"
                  onChange={(event) => setCustomSlug(event.target.value)}
                />
              </label>
              <div className="mb-3 flex items-center gap-3">
                <ServiceMark color={customColor} icon={customIcon} size={36} />
                <div>
                  <div className="text-[13px] font-medium">{customSlug.trim() || t('services.customDefaultName')}</div>
                  <div className="text-[11.5px] text-mute">{customColor} · {customIcon}</div>
                </div>
              </div>
              <div className="mb-3">
                <span className="label">{t('services.customColour')}</span>
                <div className="mt-2 flex flex-wrap gap-3">
                  {colorChoices.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={value}
                      className={`h-7 w-7 rounded-full border ${customColor === value ? 'ring-2 ring-accent' : 'border-line'}`}
                      style={{ backgroundColor: value }}
                      onClick={() => setCustomColor(value)}
                    />
                  ))}
                </div>
              </div>
              <div className="mb-3">
                <span className="label">{t('services.customIcon')}</span>
                <div className="mt-2 grid grid-cols-8 gap-2">
                  {iconChoices.map((name) => (
                    <button
                      key={name}
                      type="button"
                      aria-label={name}
                      className={`grid h-9 w-9 place-items-center rounded-lg border ${customIcon === name ? 'bg-accent text-on-accent border-accent' : 'border-line bg-fill text-mute'}`}
                      onClick={() => setCustomIcon(name)}
                    >
                      <Icon name={name as never} size={16} />
                    </button>
                  ))}
                </div>
              </div>
              <label className="mb-3 block">
                <span className="label">{t('services.customSpec')}</span>
                <textarea
                  className="input mt-1"
                  rows={12}
                  value={customSpec}
                  onChange={(event) => setCustomSpec(event.target.value)}
                />
              </label>
              {customError ? <div className="err mb-3">{customError}</div> : null}
              <button
                type="button"
                className="btn btn-accent btn-sm"
                disabled={customBusy}
                onClick={() => createCustom()}
              >
                {customBusy ? t('services.customSaving') : t('services.customSave')}
              </button>
            </div>
          ) : null}
        </Page>
      </div>
    </div>
  )
}

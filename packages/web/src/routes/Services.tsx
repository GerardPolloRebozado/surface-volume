import { useEffect, useState } from 'react'

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { ListRow } from '@/components/ListRow'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { ServiceMark } from '@/components/ServiceMark'
import type { AppCatalogueEntry, ConnectionResource, CustomConnectorResource } from '@/data/contract'
import { connectApp, createCustomConnector, deleteConnection, deleteCustomConnector, disconnect, testConnection } from '@/lib/services'

type Tone = 'ok' | 'bad' | 'warn'

function status(status: ConnectionResource['status']): { label: string; tone: Tone } {
  if (status === 'active') return { label: 'Connected', tone: 'ok' }
  if (status === 'revoked') return { label: 'Disconnected', tone: 'warn' }
  if (status === 'error' || status === 'expired') return { label: 'Needs reconnecting', tone: 'bad' }
  return { label: status, tone: 'warn' }
}

export function ServicesRoute({
  apps,
  connections,
  customConnectors = [],
  initialApp = null,
}: {
  apps: AppCatalogueEntry[]
  connections: ConnectionResource[]
  customConnectors?: CustomConnectorResource[]
  initialApp?: string | null
}) {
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

  async function save(appId: string) {
    setBusy(true)
    setError('')
    try {
      await connectApp(appId, values)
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
      if (!result.ok) setError(result.message ?? 'The provider rejected the token')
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
    const confirmed = window.confirm(
      `Delete the saved ${name} credentials? Workflows that use them will stop.`,
    )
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
      <Topbar title="Services" subtitle="Connections and permissions" />

      <div className="scroll flex-1 overflow-auto">
        <Page>
          {connections.length > 0 ? (
            <div className="card p-0">
              <div className="border-b border-line px-4 py-3 text-[13px] font-semibold">
                Your connections · {connected} of {connections.length} active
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
                          <div className="text-[11.5px] text-mute">{item.account ?? 'No account label'}</div>
                        </>
                      }
                      trailing={
                        <>
                          <Pill tone={current.tone}>{current.label}</Pill>
                          <button
                            type="button"
                            className="btn btn-quiet btn-sm"
                            disabled={busy}
                            onClick={() => check(item.id)}
                          >
                            Test
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm btn-danger"
                            disabled={busy}
                            onClick={() => remove(item.id)}
                          >
                            Disconnect
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm btn-danger"
                            disabled={busy}
                            onClick={() => forget(item.id, item.appName)}
                          >
                            Delete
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
              <div className="mt-3 text-[13px] font-semibold">No connections yet</div>
              <div className="mt-1 text-[12px] text-mute">
                Connect a service below to use it in a workflow.
              </div>
            </div>
          )}

          <div className="mt-5 text-[11px] font-semibold uppercase tracking-[.09em] text-faint">
            Available services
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
                          {Object.keys(app.triggers).length} triggers · {Object.keys(app.actions).length} actions
                        </div>
                      </>
                    }
                    trailing={
                      fields.length > 0 ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-accent"
                          onClick={() => {
                            setOpen(isOpen ? null : app.id)
                            setValues({})
                            setError('')
                          }}
                        >
                          {isOpen ? 'Close' : 'Connect'}
                        </button>
                      ) : (
                        <Pill>OAuth only</Pill>
                      )
                    }
                  />
                  {isOpen ? (
                    <div className="border-t border-line px-4 py-4">
                      {fields.map((field) => (
                        <label key={field.key} className="mb-3 block">
                          <span className="label">{field.label}</span>
                          <input
                            className="input mt-1"
                            type={field.secret ? 'password' : 'text'}
                            value={values[field.key] ?? field.default ?? ''}
                            placeholder={field.key === 'instanceUrl' ? 'https://mastodon.social' : ''}
                            onChange={(event) =>
                              setValues((current) => ({ ...current, [field.key]: event.target.value }))
                            }
                          />
                          {field.helpText ? <span className="hint mt-1 block">{field.helpText}</span> : null}
                        </label>
                      ))}
                      {error ? <div className="err mb-3">{error}</div> : null}
                      <button
                        type="button"
                        className="btn btn-accent btn-sm"
                        disabled={busy}
                        onClick={() => save(app.id)}
                      >
                        {busy ? 'Connecting…' : `Connect ${app.name}`}
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          <div className="mt-5 text-[11px] font-semibold uppercase tracking-[.09em] text-faint">
            Custom connectors
          </div>
          <div className="card p-0">
            {customConnectors.length === 0 ? (
              <div className="px-4 py-4 text-[12px] text-mute">No custom connectors yet.</div>
            ) : (
              customConnectors.map((connector, index) => (
                <div key={connector.id} className={index > 0 ? 'border-t border-line' : ''}>
                  <ListRow
                    leading={<ServiceMark id={connector.appId} color={connector.spec.color} icon={connector.spec.icon} size={28} />}
                    content={
                      <>
                        <div className="text-[13px] font-medium">{connector.name}</div>
                        <div className="text-[11.5px] text-mute">
                          {Object.keys(connector.spec.actions).length} actions · {Object.keys(connector.spec.triggers).length} triggers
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
                        Delete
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
              {customOpen ? 'Close' : 'New custom connector'}
            </button>
          </div>

          {customOpen ? (
            <div className="mt-3 card p-5">
              <label className="mb-3 block">
                <span className="label">Slug</span>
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
                  <div className="text-[13px] font-medium">{customSlug.trim() || 'Custom connector'}</div>
                  <div className="text-[11.5px] text-mute">{customColor} · {customIcon}</div>
                </div>
              </div>
              <div className="mb-3">
                <span className="label">Colour</span>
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
                <span className="label">Icon</span>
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
                <span className="label">Spec (JSON)</span>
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
                {customBusy ? 'Saving…' : 'Save connector'}
              </button>
            </div>
          ) : null}
        </Page>
      </div>
    </div>
  )
}

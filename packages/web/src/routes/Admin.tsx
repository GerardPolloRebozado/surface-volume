import { useEffect, useRef, useState, type ReactNode } from 'react'

import { I18nProvider } from '@/components/I18nProvider'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { Topbar } from '@/components/Topbar'
import { intlLocale, useI18n, type Locale } from '@/i18n'
import type {
  AdminApp,
  AdminAuditEntry,
  AdminUser,
  AdminUserInspection,
  AdminUserPage,
  AdminUserRow,
  AdminUserRole,
  AdminUserStatus,
} from '@/data/contract'
import {
  fetchAuditPage,
  inspectUser,
  listAdminUsers,
  reactivateUser,
  setAppDisabled,
  setUserRole,
  suspendUser,
  type AdminUserQuery,
} from '@/lib/admin'

type Tab = 'users' | 'services' | 'audit'

const TABS: { id: Tab; label: string }[] = [
  { id: 'users', label: 'Users' },
  { id: 'services', label: 'Services' },
  { id: 'audit', label: 'Audit log' },
]

const PAGE_SIZE = 25

const STATUS_OPTIONS: { value: '' | AdminUserStatus; label: string }[] = [
  { value: '', label: 'Any status' },
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending verification' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'deleting', label: 'Deleting' },
]

const ROLE_OPTIONS: { value: '' | AdminUserRole; label: string }[] = [
  { value: '', label: 'Any role' },
  { value: 'user', label: 'User' },
  { value: 'admin', label: 'Administrator' },
]

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

function formatDate(value: string | null, locale: Locale): string {
  return value ? new Date(value).toLocaleDateString(intlLocale(locale)) : '—'
}

function statusTone(status: AdminUserStatus): 'ok' | 'bad' | 'warn' {
  if (status === 'active') return 'ok'
  if (status === 'pending') return 'warn'
  return 'bad'
}

type Confirmation =
  | { kind: 'suspend'; user: AdminUserRow }
  | { kind: 'reactivate'; user: AdminUserRow }
  | { kind: 'role'; user: AdminUserRow }
  | { kind: 'app'; app: AdminApp }
  | null

type AdminProps = {
  initialUsers: AdminUserPage
  apps: AdminApp[]
  audit: AdminAuditEntry[]
  currentUserId: string
  loadError?: string | null
}

export function AdminRoute({ locale, ...props }: AdminProps & { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <Admin {...props} />
    </I18nProvider>
  )
}

function Admin({
  initialUsers,
  apps: initialApps,
  audit: initialAudit,
  currentUserId,
  loadError = null,
}: AdminProps) {
  const { locale, t } = useI18n()
  const [tab, setTab] = useState<Tab>('users')
  const [error, setError] = useState<string | null>(loadError)
  const [busy, setBusy] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirmation>(null)
  const [reason, setReason] = useState('')

  const [page, setPage] = useState<AdminUserPage>(initialUsers)
  const [usersLoading, setUsersLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState<AdminUserQuery>({ limit: PAGE_SIZE, offset: 0 })
  const requestSeq = useRef(0)
  const firstLoad = useRef(true)

  const [selected, setSelected] = useState<AdminUserInspection | null>(null)
  const [inspecting, setInspecting] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)

  const [apps, setApps] = useState(initialApps)
  const [appSearch, setAppSearch] = useState('')

  const [audit, setAudit] = useState(initialAudit)
  const [auditFilter, setAuditFilter] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery((current) => ({ ...current, q: search.trim() || undefined, offset: 0 }))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false
      return
    }
    const id = ++requestSeq.current
    setUsersLoading(true)
    listAdminUsers(query)
      .then((next) => {
        if (id === requestSeq.current) setPage(next)
      })
      .catch((caught) => {
        if (id === requestSeq.current) setError(errorText(caught))
      })
      .finally(() => {
        if (id === requestSeq.current) setUsersLoading(false)
      })
  }, [query])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }

  function replaceUser(updated: AdminUser) {
    setPage((current) => ({
      ...current,
      items: current.items.map((row) =>
        row.id === updated.id ? { ...row, role: updated.role, status: updated.status } : row,
      ),
    }))
    setSelected((current) =>
      current && current.user.id === updated.id
        ? { ...current, user: { ...current.user, role: updated.role, status: updated.status } }
        : current,
    )
  }

  function openUser(id: string) {
    setDetailOpen(true)
    setInspecting(true)
    void run(async () => {
      setSelected(await inspectUser(id))
    }).finally(() => setInspecting(false))
  }

  function closeUser() {
    setDetailOpen(false)
    setSelected(null)
  }

  function confirmAction() {
    const pending = confirmation
    const givenReason = reason.trim()
    setConfirmation(null)
    setReason('')
    if (!pending) return
    void run(async () => {
      if (pending.kind === 'suspend') {
        const result = await suspendUser(pending.user.id, givenReason)
        replaceUser(result)
        if (!result.notified) {
          setError('The account is suspended, but the email with the reason could not be sent.')
        }
      }
      if (pending.kind === 'reactivate') replaceUser(await reactivateUser(pending.user.id))
      if (pending.kind === 'role') {
        replaceUser(await setUserRole(pending.user.id, pending.user.role === 'admin' ? 'user' : 'admin'))
      }
      if (pending.kind === 'app') {
        const updated = await setAppDisabled(pending.app.appId, !pending.app.disabled)
        setApps((current) => current.map((row) => (row.appId === updated.appId ? updated : row)))
      }
    })
  }

  function toggleApp(app: AdminApp) {
    if (app.disabled) {
      void run(async () => {
        const updated = await setAppDisabled(app.appId, false)
        setApps((current) => current.map((row) => (row.appId === updated.appId ? updated : row)))
      })
      return
    }
    setConfirmation({ kind: 'app', app })
  }

  function loadMoreAudit() {
    const last = audit.at(-1)
    if (!last) return
    void run(async () => {
      const next = await fetchAuditPage(last.id)
      setAudit((current) => [...current, ...next])
    })
  }

  const rangeStart = page.total === 0 ? 0 : page.offset + 1
  const rangeEnd = Math.min(page.offset + page.limit, page.total)
  const hasFilters = Boolean(query.q || query.status || query.role)
  const visibleApps = apps.filter((app) => app.appId.toLowerCase().includes(appSearch.trim().toLowerCase()))
  const visibleAudit = audit.filter((entry) => {
    const needle = auditFilter.trim().toLowerCase()
    if (!needle) return true
    return [entry.action, entry.actorType, entry.actorId, entry.targetType, entry.targetId]
      .some((value) => value?.toLowerCase().includes(needle))
  })

  return (
    <>
      <Topbar title={t('nav.admin')} subtitle="Users, services and audit trail" />
      <div className="scroll flex-1 overflow-auto">
        <Page maxWidth={1240}>
          <div role="tablist" aria-label="Admin sections" className="tabs">
            {TABS.map((item) => (
              <button
                key={item.id}
                id={`admin-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                aria-controls={`admin-panel-${item.id}`}
                onClick={() => setTab(item.id)}
                className="tab"
              >
                {item.label}
              </button>
            ))}
          </div>

          {error ? (
            <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">
              {error}
            </p>
          ) : null}

          {tab === 'users' ? (
            <section
              id="admin-panel-users"
              role="tabpanel"
              aria-labelledby="admin-tab-users"
              className="flex min-w-0 flex-col gap-3"
            >
              <div className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-sm">
                    <span className="font-medium">Search users</span>
                    <input
                      type="search"
                      className="input"
                      placeholder="Email or username"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    <span className="font-medium">Status</span>
                    <select
                      className="select"
                      value={query.status ?? ''}
                      onChange={(event) =>
                        setQuery((current) => ({ ...current, status: event.target.value || undefined, offset: 0 }))
                      }
                    >
                      {STATUS_OPTIONS.map((option) => (
                        <option key={option.label} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    <span className="font-medium">Role</span>
                    <select
                      className="select"
                      value={query.role ?? ''}
                      onChange={(event) =>
                        setQuery((current) => ({ ...current, role: event.target.value || undefined, offset: 0 }))
                      }
                    >
                      {ROLE_OPTIONS.map((option) => (
                        <option key={option.label} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {hasFilters ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSearch('')
                        setQuery({ limit: PAGE_SIZE, offset: 0 })
                      }}
                    >
                      Clear filters
                    </button>
                  ) : null}
                </div>

                <p role="status" aria-live="polite" className="text-sm text-mute">
                  {usersLoading
                    ? 'Loading users…'
                    : page.total === 0
                      ? 'No users match.'
                      : `Showing ${rangeStart}–${rangeEnd} of ${page.total} users`}
                </p>

                <div className="panel overflow-x-auto">
                  <table className="data-table" aria-busy={usersLoading}>
                    <caption className="sr-only">Users, with their role, status and actions</caption>
                    <thead>
                      <tr>
                        <th scope="col">User</th>
                        <th scope="col">Role</th>
                        <th scope="col">Status</th>
                        <th scope="col">Email</th>
                        <th scope="col" className="num">Workflows</th>
                        <th scope="col" className="num">Connections</th>
                        <th scope="col">Joined</th>
                        <th scope="col">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.items.length === 0 && !usersLoading ? (
                        <tr>
                          <td colSpan={8} className="py-6 text-center text-mute">
                            {hasFilters ? 'No users match these filters.' : 'No users yet.'}
                          </td>
                        </tr>
                      ) : null}
                      {page.items.map((row) => {
                        const isSelf = row.id === currentUserId
                        const isSelected = selected?.user.id === row.id
                        return (
                          <tr key={row.id} aria-selected={isSelected} className={isSelected ? 'bg-fill' : undefined}>
                            <td>
                              <div className="font-medium">{row.username ?? 'No username'}</div>
                              {isSelf ? <div className="text-xs text-mute">This is your account</div> : null}
                            </td>
                            <td>
                              <Pill tone={row.role === 'admin' ? 'accent' : 'neutral'}>
                                {row.role === 'admin' ? 'Administrator' : 'User'}
                              </Pill>
                            </td>
                            <td>
                              <Pill tone={statusTone(row.status)}>{row.status}</Pill>
                            </td>
                            <td className="break-all">
                              <div className="flex flex-col gap-1">
                                <span>{row.email}</span>
                                <Pill tone={row.emailVerified ? 'ok' : 'warn'}>
                                  {row.emailVerified ? 'Verified' : 'Not verified'}
                                </Pill>
                              </div>
                            </td>
                            <td className="num">{row.workflowCount}</td>
                            <td className="num">{row.connectionCount}</td>
                            <td>{formatDate(row.createdAt, locale)}</td>
                            <td>
                              <div className="flex flex-wrap justify-end gap-1.5">
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={busy || inspecting}
                                  aria-pressed={isSelected}
                                  aria-label={`Inspect ${row.email}`}
                                  onClick={() => openUser(row.id)}
                                >
                                  Inspect
                                </button>
                                {row.status === 'suspended' ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={busy || isSelf}
                                    title={isSelf ? 'You cannot change your own account here' : undefined}
                                    aria-label={`Reactivate ${row.email}`}
                                    onClick={() => setConfirmation({ kind: 'reactivate', user: row })}
                                  >
                                    Reactivate
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-danger"
                                    disabled={busy || isSelf}
                                    title={isSelf ? 'You cannot change your own account here' : undefined}
                                    aria-label={`Suspend ${row.email}`}
                                    onClick={() => setConfirmation({ kind: 'suspend', user: row })}
                                  >
                                    Suspend
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  disabled={busy || isSelf}
                                  title={isSelf ? 'You cannot change your own account here' : undefined}
                                  aria-label={`${row.role === 'admin' ? 'Remove administrator role from' : 'Make administrator'} ${row.email}`}
                                  onClick={() => setConfirmation({ kind: 'role', user: row })}
                                >
                                  {row.role === 'admin' ? 'Remove admin' : 'Make admin'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <nav aria-label="Users pages" className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={usersLoading || page.offset === 0}
                    onClick={() => setQuery((current) => ({ ...current, offset: Math.max(0, page.offset - PAGE_SIZE) }))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={usersLoading || page.offset + page.limit >= page.total}
                    onClick={() => setQuery((current) => ({ ...current, offset: page.offset + PAGE_SIZE }))}
                  >
                    Next
                  </button>
                </nav>
              </div>

              <DetailDialog open={detailOpen} onClose={closeUser}>
                {inspecting ? (
                  <p role="status" className="text-sm text-mute">Loading details…</p>
                ) : selected ? (
                  <UserDetail inspection={selected} onClose={closeUser} />
                ) : null}
              </DetailDialog>
            </section>
          ) : null}

          {tab === 'services' ? (
            <section
              id="admin-panel-services"
              role="tabpanel"
              aria-labelledby="admin-tab-services"
              className="flex flex-col gap-3"
            >
              <label className="flex max-w-md flex-col gap-1 text-sm">
                <span className="font-medium">Search services</span>
                <input
                  type="search"
                  className="input"
                  placeholder="Service id, for example mastodon"
                  value={appSearch}
                  onChange={(event) => setAppSearch(event.target.value)}
                />
              </label>
              <p role="status" aria-live="polite" className="text-sm text-mute">
                Showing {visibleApps.length} of {apps.length} services. A disabled service stops every workflow that uses it.
              </p>
              <div className="panel overflow-x-auto">
                <table className="data-table">
                  <caption className="sr-only">Catalogue services and their administrative state</caption>
                  <thead>
                    <tr>
                      <th scope="col">Service</th>
                      <th scope="col">State</th>
                      <th scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleApps.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-mute">
                          No services match.
                        </td>
                      </tr>
                    ) : null}
                    {visibleApps.map((app) => (
                      <tr key={app.appId}>
                        <td className="font-medium">{app.appId}</td>
                        <td>
                          <Pill tone={app.disabled ? 'bad' : 'ok'}>{app.disabled ? 'Disabled' : 'Enabled'}</Pill>
                        </td>
                        <td>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              className={`btn btn-sm ${app.disabled ? '' : 'btn-danger'}`}
                              disabled={busy}
                              aria-label={`${app.disabled ? 'Enable' : 'Disable'} ${app.appId}`}
                              onClick={() => toggleApp(app)}
                            >
                              {app.disabled ? 'Enable' : 'Disable'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {tab === 'audit' ? (
            <section
              id="admin-panel-audit"
              role="tabpanel"
              aria-labelledby="admin-tab-audit"
              className="flex flex-col gap-3"
            >
              <label className="flex max-w-md flex-col gap-1 text-sm">
                <span className="font-medium">Filter the audit log</span>
                <input
                  type="search"
                  className="input"
                  placeholder="Action, actor or target"
                  value={auditFilter}
                  onChange={(event) => setAuditFilter(event.target.value)}
                />
              </label>
              <p role="status" aria-live="polite" className="text-sm text-mute">
                Showing {visibleAudit.length} of {audit.length} loaded entries. Filters apply to loaded entries only.
              </p>
              <div className="panel overflow-x-auto">
                <table className="data-table">
                  <caption className="sr-only">Audit log, newest first</caption>
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Action</th>
                      <th scope="col">Actor</th>
                      <th scope="col">Target</th>
                      <th scope="col">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleAudit.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-mute">
                          {audit.length === 0 ? 'No audited actions yet.' : 'No entries match.'}
                        </td>
                      </tr>
                    ) : null}
                    {visibleAudit.map((entry) => (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap">{new Date(entry.createdAt).toLocaleString(intlLocale(locale))}</td>
                        <td>
                          <code className="text-xs">{entry.action}</code>
                        </td>
                        <td className="break-all text-sm">
                          {entry.actorType}
                          {entry.actorId ? <span className="block text-xs text-mute">{entry.actorId}</span> : null}
                        </td>
                        <td className="break-all text-sm">
                          {entry.targetType ?? '—'}
                          {entry.targetId ? <span className="block text-xs text-mute">{entry.targetId}</span> : null}
                        </td>
                        <td>
                          <details>
                            <summary className="cursor-pointer text-sm underline">Show</summary>
                            <pre className="code mt-2 max-w-xs overflow-x-auto text-xs">
                              {JSON.stringify(entry.metadata, null, 2)}
                            </pre>
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {audit.length > 0 ? (
                <div>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={loadMoreAudit}>
                    Load older entries
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}
        </Page>
      </div>

      <ConfirmDialog
        confirmation={confirmation}
        reason={reason}
        onReasonChange={setReason}
        onCancel={() => {
          setConfirmation(null)
          setReason('')
        }}
        onConfirm={confirmAction}
      />
    </>
  )
}

function DetailDialog({
  open,
  onClose,
  children,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby="admin-detail-title"
      className="dlg-card m-auto max-h-[calc(100vh-2rem)] w-[min(760px,calc(100vw-2rem))] p-0 backdrop:bg-black/40"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="max-h-[calc(100vh-2rem)] overflow-y-auto p-5">{children}</div>
    </dialog>
  )
}

function ConfirmDialog({
  confirmation,
  reason,
  onReasonChange,
  onCancel,
  onConfirm,
}: {
  confirmation: Confirmation
  reason: string
  onReasonChange: (value: string) => void
  onCancel: () => void
  onConfirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const open = confirmation !== null

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const copy = describe(confirmation)

  return (
    <dialog
      ref={ref}
      aria-labelledby="admin-confirm-title"
      aria-describedby="admin-confirm-body"
      className="dlg-card m-auto w-[min(460px,calc(100vw-2rem))] p-0 backdrop:bg-black/40"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id="admin-confirm-title" className="text-base font-semibold">
          {copy.title}
        </h2>
        <p id="admin-confirm-body" className="text-sm text-mute">
          {copy.body}
        </p>
        {confirmation?.kind === 'suspend' ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-suspend-reason" className="text-sm font-medium">
              Reason
            </label>
            <textarea
              id="admin-suspend-reason"
              className="textarea"
              rows={4}
              maxLength={500}
              required
              aria-describedby="admin-suspend-reason-help"
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              placeholder="For example: repeated abuse reports about a workflow"
            />
            <p id="admin-suspend-reason-help" className="text-xs text-mute">
              The user sees this reason when they try to sign in, and receives it by email. {reason.length}/500
            </p>
          </div>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${copy.danger ? 'btn-danger' : 'btn-accent'}`}
            disabled={confirmation?.kind === 'suspend' && reason.trim().length === 0}
            onClick={onConfirm}
          >
            {copy.confirm}
          </button>
        </div>
      </div>
    </dialog>
  )
}

function describe(confirmation: Confirmation): {
  title: string
  body: string
  confirm: string
  danger: boolean
} {
  if (!confirmation) return { title: '', body: '', confirm: '', danger: false }
  if (confirmation.kind === 'suspend') {
    return {
      title: `Suspend ${confirmation.user.email}?`,
      body: 'They cannot sign in, their current sessions stop working, and their workflow triggers are paused until you reactivate them.',
      confirm: 'Suspend account',
      danger: true,
    }
  }
  if (confirmation.kind === 'reactivate') {
    return {
      title: `Reactivate ${confirmation.user.email}?`,
      body: 'They can sign in again, and only the triggers paused by the suspension are resumed.',
      confirm: 'Reactivate account',
      danger: false,
    }
  }
  if (confirmation.kind === 'role') {
    const removing = confirmation.user.role === 'admin'
    return {
      title: removing
        ? `Remove the administrator role from ${confirmation.user.email}?`
        : `Make ${confirmation.user.email} an administrator?`,
      body: removing
        ? 'They lose access to the admin area on their next request.'
        : 'They get full access to the admin area, including inspecting users. This is recorded in the audit log.',
      confirm: removing ? 'Remove admin role' : 'Make administrator',
      danger: removing,
    }
  }
  return {
    title: `Disable the ${confirmation.app.appId} service?`,
    body: 'Every workflow that uses this service stops running for all users until you enable it again. Existing workflows and connections are kept.',
    confirm: 'Disable service',
    danger: true,
  }
}

function UserDetail({ inspection, onClose }: { inspection: AdminUserInspection; onClose: () => void }) {
  const { locale } = useI18n()
  const { user } = inspection
  return (
    <article aria-labelledby="admin-detail-title" className="flex flex-col gap-4 text-sm">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="admin-detail-title" className="break-all text-base font-semibold">
            {user.email}
          </h2>
          <p className="text-mute">
            {user.role === 'admin' ? 'Administrator' : 'User'} · {user.status}
          </p>
        </div>
        <button type="button" className="btn btn-sm shrink-0" onClick={onClose}>
          Close
        </button>
      </header>

      {user.status === 'suspended' ? (
        <section aria-labelledby="admin-detail-suspension" className="rounded-lg bg-bad-soft p-3 text-bad">
          <h3 id="admin-detail-suspension" className="font-semibold">
            Suspended{user.suspendedAt ? ` on ${formatDate(user.suspendedAt, locale)}` : ''}
          </h3>
          <p className="break-words text-ink">{user.suspensionReason ?? 'No reason was recorded.'}</p>
        </section>
      ) : null}

      <section aria-labelledby="admin-detail-connections" className="flex flex-col gap-1.5">
        <h3 id="admin-detail-connections" className="font-semibold">
          Connections
        </h3>
        {inspection.connections.length === 0 ? (
          <p className="text-mute">No connections.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {inspection.connections.map((connection) => (
              <li key={connection.id} className="flex flex-wrap items-center gap-2">
                <span>{connection.appId}</span>
                <span className="text-mute">{connection.displayName}</span>
                <Pill tone={connection.disabledByAdminAt ? 'bad' : connection.status === 'active' ? 'ok' : 'warn'}>
                  {connection.disabledByAdminAt ? 'Disabled by administrator' : connection.status}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="admin-detail-workflows" className="flex flex-col gap-1.5">
        <h3 id="admin-detail-workflows" className="font-semibold">
          Workflows
        </h3>
        {inspection.workflows.length === 0 ? (
          <p className="text-mute">No workflows.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {inspection.workflows.map((workflow) => (
              <li key={workflow.id} className="rounded-lg border border-line p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{workflow.name}</span>
                  <Pill tone={workflow.status === 'on' ? 'ok' : workflow.status === 'error' ? 'bad' : 'neutral'}>
                    {workflow.status}
                  </Pill>
                </div>
                {workflow.statusReason ? <p className="text-mute">{workflow.statusReason}</p> : null}
                <p className="text-mute">
                  Steps: {workflow.graph.map((node) => node.type).join(' → ') || 'none'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="admin-detail-runs" className="flex flex-col gap-1.5">
        <h3 id="admin-detail-runs" className="font-semibold">
          Recent runs
        </h3>
        <a className="underline" href="/runs">
          Open execution records in Runs
        </a>
        {inspection.runs.length === 0 ? (
          <p className="text-mute">No runs yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {inspection.runs.map((run) => (
              <li key={run.id} className="rounded-lg border border-line p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-xs">{run.id.slice(0, 8)}</code>
                  <Pill tone={run.status === 'succeeded' ? 'ok' : run.status === 'failed' ? 'bad' : 'neutral'}>
                    {run.status}
                  </Pill>
                  {run.errorKind ? <span className="text-mute">{run.errorKind}</span> : null}
                </div>
                {run.errorMessage ? <p className="mt-1 break-words text-mute">{run.errorMessage}</p> : null}
                <details className="mt-1">
                  <summary className="cursor-pointer underline">{run.steps.length} steps</summary>
                  <ol className="mt-1 flex flex-col gap-0.5 text-xs">
                    {run.steps.map((step) => (
                      <li key={step.id}>
                        {step.nodeType} · {step.status}
                        {step.errorKind ? ` · ${step.errorKind}` : ''}
                      </li>
                    ))}
                  </ol>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  )
}

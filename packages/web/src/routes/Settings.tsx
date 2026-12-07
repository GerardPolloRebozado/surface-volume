import { useEffect, useState } from 'react'

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { ListRow } from '@/components/ListRow'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { loadOidcIdentities, removeOidcIdentity, type OidcIdentity } from '@/lib/oidc'
import { initials, type AuthUser } from '@/lib/session'
import { readTheme, writeTheme, type ThemeMode } from '@/lib/theme'

export function SettingsRoute({ user }: { user: AuthUser }) {
  const [mode, setMode] = useState<ThemeMode>(readTheme)
  const [identities, setIdentities] = useState<OidcIdentity[]>([])
  const [identitiesError, setIdentitiesError] = useState<string | null>(null)
  const [unlinking, setUnlinking] = useState<string | null>(null)

  useEffect(() => {
    writeTheme(mode)
  }, [mode])

  useEffect(() => {
    let active = true
    loadOidcIdentities()
      .then((result) => {
        if (active) setIdentities(result)
      })
      .catch((error: unknown) => {
        if (active) {
          setIdentitiesError(
            error instanceof Error
              ? error.message
              : 'Could not load linked identities',
          )
        }
      })
    return () => {
      active = false
    }
  }, [])

  async function unlink(provider: string) {
    setUnlinking(provider)
    setIdentitiesError(null)
    try {
      await removeOidcIdentity(provider)
      setIdentities((current) =>
        current.filter((identity) => identity.provider !== provider),
      )
    } catch (error) {
      setIdentitiesError(
        error instanceof Error ? error.message : 'Could not unlink the identity',
      )
    } finally {
      setUnlinking(null)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Topbar title="Settings" subtitle="Workspace and account" />

      <div className="scroll flex-1 overflow-auto">
        <Page maxWidth={720}>
          <div className="card flex items-center gap-4 p-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent-soft text-[15px] font-semibold text-accent">
              {initials(user)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">{user.username}</div>
              <div className="text-[12px] text-mute">{user.email}</div>
              <div className="mt-1 flex gap-1.5">
                <Pill tone="accent">{user.role}</Pill>
                <Pill>{user.status}</Pill>
              </div>
            </div>
          </div>

          <div className="card p-0">
            <ListRow
              leading={<Icon name="sliders" size={16} className="text-mute" />}
              content={
                <>
                  <div className="text-[13px] font-medium">Dark mode</div>
                  <div className="text-[11.5px] text-mute">Follows your system setting until you toggle it here.</div>
                </>
              }
              trailing={
                <button
                  type="button"
                  role="switch"
                  aria-checked={mode === 'dark'}
                  className="sw"
                  onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
                />
              }
            />
            <div className="h-px bg-line" />
            <ListRow
              leading={<Icon name="shield" size={16} className="text-mute" />}
              content={
                <>
                  <div className="text-[13px] font-medium">Sessions</div>
                  <div className="text-[11.5px] text-mute">Account settings are managed by the API.</div>
                </>
              }
            />
          </div>

          <div className="card p-4">
            <div className="text-[13px] font-semibold">Linked identities</div>
            <div className="mt-0.5 text-[11.5px] text-mute">
              External accounts you can use to sign in.
            </div>
            {identitiesError ? (
              <div role="alert" className="mt-3 text-[12px] text-bad">
                {identitiesError}
              </div>
            ) : null}
            {!identitiesError && identities.length === 0 ? (
              <div className="mt-3 text-[12px] text-mute">
                No external identity is linked to this account.
              </div>
            ) : null}
            {identities.length > 0 ? (
              <div className="mt-3 flex flex-col gap-2">
                {identities.map((identity) => (
                  <div
                    key={identity.provider}
                    className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium">
                        {identity.provider}
                      </div>
                      <div className="truncate text-[11.5px] text-mute">
                        {identity.emailAtLink}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={unlinking === identity.provider}
                      onClick={() => void unlink(identity.provider)}
                    >
                      {unlinking === identity.provider ? 'Unlinking…' : 'Unlink'}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="card p-4">
            <div className="text-[13px] font-semibold">Sign out</div>
            <div className="mt-0.5 text-[11.5px] text-mute">You can sign back in with your account.</div>
            <a href="/api/auth/signout" className="btn btn-danger mt-3 inline-block">Sign out</a>
          </div>
        </Page>
      </div>
    </div>
  )
}

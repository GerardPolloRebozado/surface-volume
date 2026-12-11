import { useEffect, useState } from 'react'

import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { LanguageSelect } from '@/components/LanguageSelect'
import { ListRow } from '@/components/ListRow'
import { Page } from '@/components/Page'
import { Pill } from '@/components/Pill'
import { useI18n, type Locale } from '@/i18n'
import { loadOidcIdentities, removeOidcIdentity, type OidcIdentity } from '@/lib/oidc'
import { initials, type AuthUser } from '@/lib/session'
import { readTheme, writeTheme, type ThemeMode } from '@/lib/theme'

export function SettingsRoute({ locale, user }: { locale: Locale; user: AuthUser }) {
  return (
    <I18nProvider locale={locale}>
      <Settings user={user} />
    </I18nProvider>
  )
}

function Settings({ user }: { user: AuthUser }) {
  const { locale, t } = useI18n()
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
              : t('settings.identitiesLoadFailed'),
          )
        }
      })
    return () => {
      active = false
    }
  }, [t])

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
        error instanceof Error ? error.message : t('settings.unlinkFailed'),
      )
    } finally {
      setUnlinking(null)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.settings')} subtitle={t('settings.subtitle')} />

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
                  <div className="text-[13px] font-medium">{t('settings.darkMode')}</div>
                  <div className="text-[11.5px] text-mute">{t('settings.darkModeHint')}</div>
                </>
              }
              trailing={
                <button
                  type="button"
                  role="switch"
                  aria-checked={mode === 'dark'}
                  aria-label={t('settings.darkMode')}
                  className="sw"
                  onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
                />
              }
            />
            <div className="h-px bg-line" />
            <ListRow
              leading={<Icon name="globe" size={16} className="text-mute" />}
              content={
                <>
                  <div className="text-[13px] font-medium">{t('language.label')}</div>
                  <div className="text-[11.5px] text-mute">{t('language.description')}</div>
                </>
              }
              trailing={<LanguageSelect locale={locale} />}
            />
            <div className="h-px bg-line" />
            <ListRow
              leading={<Icon name="shield" size={16} className="text-mute" />}
              content={
                <>
                  <div className="text-[13px] font-medium">{t('settings.sessions')}</div>
                  <div className="text-[11.5px] text-mute">{t('settings.sessionsHint')}</div>
                </>
              }
            />
          </div>

          <div className="card p-4">
            <div className="text-[13px] font-semibold">{t('settings.identities')}</div>
            <div className="mt-0.5 text-[11.5px] text-mute">
              {t('settings.identitiesHint')}
            </div>
            {identitiesError ? (
              <div role="alert" className="mt-3 text-[12px] text-bad">
                {identitiesError}
              </div>
            ) : null}
            {!identitiesError && identities.length === 0 ? (
              <div className="mt-3 text-[12px] text-mute">
                {t('settings.identitiesEmpty')}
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
                      {unlinking === identity.provider ? t('settings.unlinking') : t('settings.unlink')}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="card p-4">
            <div className="text-[13px] font-semibold">{t('nav.signOut')}</div>
            <div className="mt-0.5 text-[11.5px] text-mute">{t('settings.signOutHint')}</div>
            <a href="/api/auth/signout" className="btn btn-danger mt-3 inline-block">{t('nav.signOut')}</a>
          </div>
        </Page>
      </div>
    </div>
  )
}

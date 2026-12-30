import { useState } from 'react'

import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { LanguageSelect } from '@/components/LanguageSelect'
import { Page } from '@/components/Page'
import { useI18n, type Locale } from '@/i18n'
import { authErrorMessage } from '@/lib/auth-errors'
import { requestOidcAuthorization, type OidcProvider } from '@/lib/oidc'

interface RegisterProps {
  providers?: OidcProvider[]
}

export function RegisterRoute({ locale, ...props }: RegisterProps & { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <Register {...props} />
    </I18nProvider>
  )
}

function Register({ providers = [] }: RegisterProps) {
  const { locale, t } = useI18n()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [oidcError, setOidcError] = useState<string | null>(null)
  const [oidcBusy, setOidcBusy] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)

    if (password.length < 12) {
      setError(t('register.passwordTooShort'))
      setBusy(false)
      return
    }

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, email, password }),
      })

      if (!response.ok) {
        const body: unknown = await response.json().catch(() => ({}))
        setError(authErrorMessage(t, response.status, body, t('register.failed', { status: response.status })))
        return
      }

      const signIn = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password }),
      })
      if (!signIn.ok) {
        setError(t('register.signInAfterFailed'))
        return
      }
      window.location.href = '/workflows'
    } catch {
      setError(t('common.networkError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-win px-4 py-12 text-ink">
      <div className="mb-8 text-center text-[20px] font-black tracking-tighter">
        area<span className="text-accent">.</span>
      </div>
      <Page maxWidth={420}>
        <form className="card p-6" onSubmit={submit}>
          <h1 className="text-[15px] font-semibold">{t('register.title')}</h1>
          <div className="mt-1 text-[12.5px] text-mute">
            {t('register.subtitle')}
          </div>

          <label className="mt-4 block text-[12px] font-medium text-mute" htmlFor="username">
            {t('auth.username')}
          </label>
          <input
            id="username"
            type="text"
            autoComplete="username"
            required
            maxLength={64}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="input mt-1.5 w-full"
          />

          <label className="mt-3 block text-[12px] font-medium text-mute" htmlFor="email">
            {t('auth.email')}
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input mt-1.5 w-full"
          />

          <label className="mt-3 block text-[12px] font-medium text-mute" htmlFor="password">
            {t('auth.password')}
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input mt-1.5 w-full"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'register-error' : 'register-password-hint'}
          />
          <div id="register-password-hint" className="mt-1 text-[11px] text-faint">{t('register.passwordHint')}</div>

          {error ? <div id="register-error" role="alert" className="mt-3 text-[12px] text-bad">{error}</div> : null}

          <button type="submit" className="btn btn-accent mt-4 w-full" disabled={busy}>
            <Icon name="plus" size={15} />
            {busy ? t('register.submitting') : t('register.submit')}
          </button>

          <div className="mt-4 text-center text-[12px] text-mute">
            {t('register.haveAccount')}{' '}
            <a href="/signin" className="text-accent underline">{t('register.signIn')}</a>
          </div>
          <div className="mt-4">
            <LanguageSelect locale={locale} centered />
          </div>
        </form>

        {providers.length > 0 ? (
          <div className="card mt-3 p-5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-faint">
              {t('auth.orContinueWith')}
            </div>
            <div className="mt-3 flex flex-col gap-2">
              {providers.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  className="btn w-full"
                  disabled={oidcBusy !== null}
                  onClick={async () => {
                    setOidcBusy(provider.id)
                    setOidcError(null)
                    try {
                      const result = await requestOidcAuthorization(provider.id)
                      window.location.href = result.url
                    } catch (err) {
                      setOidcError(
                        err instanceof Error
                          ? err.message
                          : t('auth.providerStartFailed'),
                      )
                      setOidcBusy(null)
                    }
                  }}
                >
                  {provider.iconUrl ? (
                    <img
                      src={provider.iconUrl}
                      alt=""
                      className="h-5 w-5 shrink-0 rounded bg-white/95 p-0.5 object-contain"
                    />
                  ) : null}
                  {oidcBusy === provider.id
                    ? t('auth.redirectingTo', { provider: provider.name })
                    : t('auth.continueWith', { provider: provider.name })}
                </button>
              ))}
            </div>
            {oidcError ? (
              <div role="alert" className="mt-3 text-[12px] text-bad">{oidcError}</div>
            ) : null}
          </div>
        ) : null}
      </Page>
    </div>
  )
}

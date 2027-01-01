import { useState } from 'react'

import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { LanguageSelect } from '@/components/LanguageSelect'
import { Page } from '@/components/Page'
import { useI18n, type Locale } from '@/i18n'
import { authErrorMessage } from '@/lib/auth-errors'
import type { OidcProvider } from '@/lib/oidc'

interface SigninProps {
  oidcLink?: string
  loginError?: string
  providers: OidcProvider[]
}

export function SigninRoute({ locale, ...props }: SigninProps & { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <Signin {...props} />
    </I18nProvider>
  )
}

function Signin({ oidcLink, loginError, providers }: SigninProps) {
  const { locale, t } = useI18n()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(loginError || null)
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)

    try {
      const response = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password }),
      })
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => ({}))
        setError(authErrorMessage(t, response.status, body, t('signin.failed', { status: response.status })))
        return
      }
      if (oidcLink) {
        const linkResponse = await fetch('/api/auth/oidc/link', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ linkToken: oidcLink }),
        })
        if (!linkResponse.ok) {
          const body: unknown = await linkResponse.json().catch(() => ({}))
          setError(
            authErrorMessage(
              t,
              linkResponse.status,
              body,
              t('signin.linkFailed', { status: linkResponse.status }),
            ),
          )
          return
        }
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
        {oidcLink ? (
          <div
            role="status"
            aria-live="polite"
            className="card p-4 text-[12px] text-mute"
          >
            {t('signin.oidcLinkNotice')}
          </div>
        ) : null}
        <form className="card p-6" onSubmit={submit}>
          <h1 className="text-[15px] font-semibold">{t('signin.title')}</h1>
          <div className="mt-1 text-[12.5px] text-mute">
            {t('signin.subtitle')}
          </div>

          <label className="mt-4 block text-[12px] font-medium text-mute" htmlFor="email">
            {t('auth.email')}
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input mt-1.5 w-full"
            placeholder={t('auth.emailPlaceholder')}
          />

          <label className="mt-3 block text-[12px] font-medium text-mute" htmlFor="password">
            {t('auth.password')}
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input mt-1.5 w-full"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'signin-error' : undefined}
          />

          {error ? (
            <div id="signin-error" role="alert" className="mt-3 text-[12px] text-bad">{error}</div>
          ) : null}

          <button type="submit" className="btn btn-accent mt-4 w-full" disabled={busy}>
            <Icon name="logout" size={15} />
            {busy ? t('signin.submitting') : t('signin.submit')}
          </button>
          <div className="mt-4 text-center text-[12px] text-mute">
            {t('signin.noAccount')}{' '}
            <a href="/register" className="text-accent underline">{t('signin.createOne')}</a>
          </div>
          <div className="mt-4 text-center">
            <a href="/" className="text-[12px] text-mute hover:text-ink">{t('signin.backHome')}</a>
          </div>
          <div className="mt-4">
            <LanguageSelect locale={locale} centered />
          </div>
        </form>

        {providers.length > 0 ? (
          <div className="card p-6">
            <div className="text-[13px] font-semibold">{t('auth.orContinueWith')}</div>
            <div className="mt-3 flex flex-col gap-2">
              {providers.map((provider) => (
                <a
                  key={provider.id}
                  href={`/api/auth/oidc/start?provider=${encodeURIComponent(provider.id)}`}
                  className="btn btn-ghost w-full"
                >
                  {provider.iconUrl ? (
                    <img
                      src={provider.iconUrl}
                      alt=""
                      className="h-5 w-5 shrink-0 rounded bg-white/95 p-0.5 object-contain"
                    />
                  ) : null}
                  {t('auth.continueWith', { provider: provider.name })}
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </Page>
    </div>
  )
}

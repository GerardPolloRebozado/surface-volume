import { useState } from 'react'

import { Icon } from '@/components/Icon'
import { Page } from '@/components/Page'
import type { OidcProvider } from '@/lib/oidc'

interface SigninRouteProps {
  oidcLink?: string
  loginError?: string
  providers: OidcProvider[]
}

function errorMessage(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null) {
    const message = (body as { message?: unknown }).message
    if (typeof message === 'string' && message) return message
  }
  return fallback
}

export function SigninRoute({ oidcLink, loginError, providers }: SigninRouteProps) {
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
        setError(errorMessage(body, `Sign in failed (${response.status})`))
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
            errorMessage(
              body,
              `Could not link the external identity (${linkResponse.status})`,
            ),
          )
          return
        }
      }
      window.location.href = '/workflows'
    } catch {
      setError('Cannot reach the server. Is the backend running?')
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
            Sign in with your local account below to link the external identity
            to it. No new account will be created.
          </div>
        ) : null}
        <form className="card p-6" onSubmit={submit}>
          <div className="text-[15px] font-semibold">Welcome back</div>
          <div className="mt-1 text-[12.5px] text-mute">
            Sign in with your Surface Volume account.
          </div>

          <label className="mt-4 block text-[12px] font-medium text-mute" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input mt-1.5 w-full"
            placeholder="you@company.com"
          />

          <label className="mt-3 block text-[12px] font-medium text-mute" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input mt-1.5 w-full"
          />

          {error ? (
            <div role="alert" className="mt-3 text-[12px] text-bad">{error}</div>
          ) : null}

          <button type="submit" className="btn btn-accent mt-4 w-full" disabled={busy}>
            <Icon name="logout" size={15} />
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <div className="mt-4 text-center text-[12px] text-mute">
            No account yet?{' '}
            <a href="/register" className="text-accent hover:underline">Create one</a>
          </div>
          <div className="mt-4 text-center">
            <a href="/" className="text-[12px] text-mute hover:text-ink">Back to home</a>
          </div>
        </form>

        {providers.length > 0 ? (
          <div className="card p-6">
            <div className="text-[13px] font-semibold">Or continue with</div>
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
                  Continue with {provider.name}
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </Page>
    </div>
  )
}

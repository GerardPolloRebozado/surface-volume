import { useState } from 'react'

import { Icon } from '@/components/Icon'
import { Page } from '@/components/Page'
import { requestOidcAuthorization, type OidcProvider } from '@/lib/oidc'

interface RegisterRouteProps {
  providers?: OidcProvider[]
}

export function RegisterRoute({ providers = [] }: RegisterRouteProps) {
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
      setError('Password must be at least 12 characters.')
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
        const body = await response.json().catch(() => ({}))
        setError(body.message ?? `Registration failed (${response.status})`)
        return
      }

      const signIn = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password }),
      })
      if (!signIn.ok) {
        setError('Account created, but sign in failed. Please sign in manually.')
        return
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
        <form className="card p-6" onSubmit={submit}>
          <div className="text-[15px] font-semibold">Create your account</div>
          <div className="mt-1 text-[12.5px] text-mute">
            Start automating in less than a minute.
          </div>

          <label className="mt-4 block text-[12px] font-medium text-mute" htmlFor="username">
            Username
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
            Email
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
            Password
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
          />
          <div className="mt-1 text-[11px] text-faint">At least 12 characters.</div>

          {error ? <div className="mt-3 text-[12px] text-bad">{error}</div> : null}

          <button type="submit" className="btn btn-accent mt-4 w-full" disabled={busy}>
            <Icon name="plus" size={15} />
            {busy ? 'Creating…' : 'Create account'}
          </button>

          <div className="mt-4 text-center text-[12px] text-mute">
            Already have an account?{' '}
            <a href="/signin" className="text-accent hover:underline">Sign in</a>
          </div>
        </form>

        {providers.length > 0 ? (
          <div className="card mt-3 p-5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-faint">
              Or continue with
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
                          : 'Could not start sign-in with this provider',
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
                    ? `Redirecting to ${provider.name}…`
                    : `Continue with ${provider.name}`}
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

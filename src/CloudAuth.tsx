import { useEffect, useState } from 'react'
import { request } from './hosted'

export function CloudAuth({
  close,
  title,
}: {
  close: () => void
  title: (name: string) => void
}) {
  const [signup, setSignup] = useState(false),
    [pending, wait] = useState(false),
    [google, enable] = useState(false)
  useEffect(() => title(signup ? 'Create account' : 'Sign in'), [signup, title])
  const [error, fail] = useState(
    location.search === '?auth=failed'
      ? 'The sign-in link expired or opened in another browser. Try signing in here.'
      : '',
  )
  const [confirm, sent] = useState(false)
  useEffect(() => {
    if (location.search === '?auth=failed') history.replaceState({}, '', '/')
    request<{ google: boolean }>('auth/options')
      .then((v) => enable(v.google))
      .catch(() => {})
  }, [])
  async function authenticate(method: string, data: unknown) {
    wait(true)
    fail('')
    try {
      const result = await request<{ confirm?: boolean; url?: string }>(
        'auth/' + method,
        'POST',
        data,
      )
      if (result.confirm) {
        sent(true)
        setSignup(false)
      } else location.assign(result.url || '/')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="account-info">
      <p>
        Save reports to a private workspace. Download any guest work first.
        Signing in closes open files.
      </p>
      {confirm ? (
        <p role="status">
          Check your inbox for a confirmation link. Open it in this browser,
          then sign in.
        </p>
      ) : (
        <form
          className="cloud-auth"
          onSubmit={(e) => {
            e.preventDefault()
            void authenticate(
              signup ? 'signup' : 'login',
              Object.fromEntries(new FormData(e.currentTarget)),
            )
          }}
        >
          <label>
            Email address
            <input
              autoComplete="email"
              type="email"
              name="email"
              required
              maxLength={254}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete={signup ? 'new-password' : 'current-password'}
              required
              minLength={8}
              maxLength={128}
              placeholder={signup ? 'At least 8 characters' : undefined}
            />
          </label>
          {error && (
            <span role="alert" className="warning">
              {error}
            </span>
          )}
          <button className="primary" disabled={pending}>
            {pending ? 'Connecting…' : signup ? 'Create account' : 'Sign in'}
          </button>
          {google && (
            <button
              className="attach"
              type="button"
              disabled={pending}
              onClick={() => authenticate('google', {})}
            >
              Continue with Google
            </button>
          )}
        </form>
      )}
      <div className="flex flex-wrap gap-4 justify-between mt-4">
        <button
          className="link"
          disabled={pending}
          onClick={() => {
            fail('')
            if (confirm) sent(false)
            else setSignup(!signup)
          }}
        >
          {signup || confirm ? 'Back to sign in' : 'Create an account'}
        </button>
        <button className="link" disabled={pending} onClick={close}>
          Continue as guest
        </button>
      </div>
    </section>
  )
}

export function SignOut({ notify }: { notify: () => void }) {
  const [pending, wait] = useState(false),
    [error, fail] = useState(false)
  return (
    <>
      {error && (
        <p role="alert">Sign-out failed. Check your connection and retry.</p>
      )}
      <button
        className="primary"
        disabled={pending}
        onClick={async () => {
          wait(true)
          fail(false)
          try {
            await request('auth/logout', 'POST', {})
            notify()
            location.replace('/')
          } catch {
            fail(true)
            wait(false)
          }
        }}
      >
        {pending ? 'Signing out…' : 'Sign out'}
      </button>
    </>
  )
}

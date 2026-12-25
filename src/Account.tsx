import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldAlert,
  UserRound,
} from 'lucide-react'
import './account.css'

// Identify the running bundle even if the server has changed since page load.
const build = new URL(import.meta.url).pathname.match(/\/assets\/index-([\w-]+)\.js$/)?.[1]

type Mode = 'register' | 'login' | 'password' | 'profile'
type Action = Exclude<Mode, 'profile'> | 'logout'

function PasswordField({
  label,
  current = false,
  name = 'password',
}: {
  label: string
  current?: boolean
  name?: 'password' | 'currentPassword'
}) {
  const [visible, setVisible] = useState(false)
  const id = 'account-' + name
  return (
    <div className="account-field">
      <label htmlFor={id}>{label}</label>
      <div className="account-secret">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={current ? 'current-password' : 'new-password'}
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={12}
          maxLength={128}
          aria-describedby={current ? undefined : 'password-length'}
        />
        <button
          type="button"
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          aria-controls={id}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {!current && <small id="password-length">12–128 characters</small>}
    </div>
  )
}

function sessionChanged(action: Action) {
  try {
    for (const key of ['trip', 'date']) {
      const signed = 'signed-in-' + key
      if (action === 'register') {
        const previous = localStorage.getItem(key)
        if (previous) localStorage.setItem(signed, previous)
        else localStorage.removeItem(signed)
        localStorage.removeItem(key)
      } else if (action === 'login' || action === 'logout') {
        localStorage.removeItem(signed)
      }
    }
    localStorage.setItem('calmapit-session', crypto.randomUUID())
  } catch {
    // The session cookie is enough to refresh this tab when storage is blocked.
  }
  window.location.reload()
}

export function Account({
  user,
  scope,
}: {
  user: { username: string } | null
  scope: string
}) {
  const [mode, setMode] = useState<Mode>(user ? 'profile' : 'register')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Wait for the parent dialog to open before moving focus.
    const id = requestAnimationFrame(() => {
      panel.current
        ?.querySelector<HTMLElement>('input:not([type=hidden]), button')
        ?.focus()
    })
    return () => cancelAnimationFrame(id)
  }, [mode])

  function switchMode(next: Mode) {
    setError('')
    setMode(next)
  }

  async function request(action: Action, fields?: FormData) {
    if (busy) return
    setBusy(true)
    setError('')
    const payload = { scope, ...Object.fromEntries(fields ?? []) }
    try {
      const response = await fetch('./api/auth/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        redirect: 'error',
      })
      if (response.ok) {
        sessionChanged(action)
        return
      }
      const data = await response.json().catch(() => null)
      setError(
        typeof data?.error === 'string' && data.error
          ? data.error
          : 'The request failed. Please try again.',
      )
    } catch {
      setError('Unable to reach CALMAPIT. Check your connection and try again.')
    }
    setBusy(false)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode !== 'profile') request(mode, new FormData(event.currentTarget))
  }

  const warning = error && (
    <div className="error" role="alert">
      {error}
    </div>
  )
  const creating = mode === 'register'
  const changing = mode === 'password'

  return (
    <div ref={panel} className="account-panel form" aria-busy={busy}>
      {user && (
        <div className="account-profile">
          <UserRound aria-hidden="true" />
          <div>
            <small>Signed in as</small>
            <strong>{user.username}</strong>
          </div>
        </div>
      )}
      {mode === 'profile' ? (
        <>
          {warning}
          <button
            className="primary"
            type="button"
            disabled={busy}
            onClick={() => switchMode('password')}
          >
            <KeyRound /> Change password
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => request('logout')}
          >
            <LogOut /> {busy ? 'Signing out…' : 'Sign out'}
          </button>
        </>
      ) : (
        <form
          key={mode}
          method="post"
          onSubmit={submit}
          onChange={() => setError('')}
        >
          <fieldset className="form" disabled={busy}>
            {changing ? (
              <>
                <input
                  type="hidden"
                  autoComplete="username"
                  value={user?.username}
                />
                <PasswordField
                  label="Current password"
                  name="currentPassword"
                  current
                />
              </>
            ) : (
              <>
                <p>
                  {creating
                    ? 'Your saved guest trips will move to your new account.'
                    : 'Sign in to see your account trips. Your guest trips will return when you sign out.'}
                </p>
                <div className="account-field">
                  <label htmlFor="account-username">Username</label>
                  <input
                    id="account-username"
                    name="username"
                    required
                    minLength={3}
                    maxLength={24}
                    pattern="[A-Za-z0-9_]{3,24}"
                    autoComplete="username"
                    spellCheck={false}
                    autoCapitalize="none"
                    aria-describedby="username-rules"
                  />
                  <small id="username-rules">
                    3–24 letters (A–Z), numbers or underscores. Case doesn’t
                    matter.
                  </small>
                </div>
              </>
            )}
            <PasswordField
              label={changing ? 'New password' : 'Password'}
              current={mode === 'login'}
            />
            {mode !== 'login' && (
              <div className="account-note">
                <ShieldAlert aria-hidden="true" />
                <span>
                  Use a unique test password for this preview. Password recovery
                  is unavailable.
                </span>
              </div>
            )}
            {warning}
            <button className="primary" type="submit">
              {busy
                ? 'Please wait…'
                : changing
                  ? 'Save password'
                  : creating
                    ? 'Create account'
                    : 'Sign in'}
            </button>
            <div className="account-switch">
              {!changing &&
                (creating ? 'Already have an account?' : 'New to CALMAPIT?')}
              <button
                type="button"
                onClick={() =>
                  switchMode(
                    changing ? 'profile' : creating ? 'login' : 'register',
                  )
                }
              >
                {changing ? 'Cancel' : creating ? 'Sign in' : 'Create account'}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {build && <small className="account-build">CALMAPIT · Build {build}</small>}
    </div>
  )
}

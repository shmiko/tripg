import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldAlert,
  UserRound,
} from 'lucide-react'
import { authRequest, sessionChanged, type AuthAction } from './session'
import './account.css'

// Identify the running bundle even if the server has changed since page load.
const build = new URL(import.meta.url).pathname.match(/\/assets\/classic-([\w-]+)\.js$/)?.[1]

type Mode = 'register' | 'login' | 'password' | 'profile'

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

export function Account({
  user,
  scope,
  recovery,
}: {
  user: { username: string } | null
  scope: string
  /** The site can send password reset emails. */
  recovery: boolean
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

  async function request(action: AuthAction, fields?: FormData) {
    if (busy) return
    setBusy(true)
    setError('')
    const problem = await authRequest(
      action,
      scope,
      Object.fromEntries(fields ?? []),
    )
    if (!problem) {
      sessionChanged(action)
      return
    }
    setError(problem)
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
                  {recovery ? (
                    <>
                      To be able to reset a forgotten password, add an email in{' '}
                      <a href="./#account">your account in the new design</a>.
                    </>
                  ) : (
                    'Keep your password somewhere safe. A forgotten password can’t be reset yet.'
                  )}
                </span>
              </div>
            )}
            {mode === 'login' && recovery && (
              <a href="./#forgot">Forgot your password?</a>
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

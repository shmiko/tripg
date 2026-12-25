import { useState, type FormEvent } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { authRequest, sessionChanged, type AuthAction } from '../session'
import type { Trip } from '../types'
import { findCity } from './destinations'
import { Notice, type Saving } from './saving'
import { Poster } from './Trips'

// Identify the running bundle even if the server has changed since page load.
const build = new URL(import.meta.url).pathname.match(
  /\/assets\/index-([\w-]+)\.js$/,
)?.[1]

type Mode = 'login' | 'register' | 'password' | 'profile'
const words = {
  login: { title: 'Sign in', action: 'Sign in' },
  register: { title: 'Create an account', action: 'Create account' },
  password: { title: 'Change password', action: 'Change password' },
  profile: { title: 'Your account', action: '' },
}

function Password({
  label,
  name = 'password',
  current = false,
}: {
  label: string
  name?: string
  current?: boolean
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="secret">
      <label>
        {label}
        <input
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={current ? 'current-password' : 'new-password'}
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={12}
          maxLength={128}
          placeholder={current ? '' : 'At least 12 characters'}
        />
      </label>
      <button
        type="button"
        aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff /> : <Eye />}
      </button>
    </div>
  )
}

export function AccountPage({
  scope,
  saving,
  trip,
  back,
}: {
  scope: string
  saving: Saving
  /** Its city sets the scene. */
  trip?: Trip
  back: () => void
}) {
  const { username } = saving
  const [mode, setMode] = useState<Mode>(username ? 'profile' : 'login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Switching accounts with a change still on its way would lose it.
  const waiting = saving.status.kind !== 'saved'

  async function request(action: AuthAction, fields?: FormData) {
    if (busy || waiting) return
    setBusy(true)
    setError('')
    const problem = await authRequest(
      action,
      scope,
      Object.fromEntries(fields ?? []),
    )
    if (problem) {
      setError(problem)
      setBusy(false)
      return
    }
    history.replaceState(null, '', '#trips')
    sessionChanged(action)
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (mode !== 'profile') request(mode, new FormData(e.currentTarget))
  }
  function turn(next: Mode) {
    setError('')
    setMode(next)
  }

  return (
    <main className="new account">
      <button className="back" onClick={back}>
        <ArrowLeft /> My trips
      </button>
      <div className="easel">
        <Poster city={trip && findCity(trip.destination)}>
          <strong>{username ? 'Signed in' : 'With an account'}</strong>
          <h2>Your trips on every device</h2>
        </Poster>
      </div>
      <form key={mode} onSubmit={submit} onChange={() => setError('')}>
        <h1>{mode === 'profile' ? username : words[mode].title}</h1>
        {mode === 'profile' && (
          <>
            <p>
              Your trips are saved to this account. Signing out brings back any
              trips you planned in this browser without it.
            </p>
            <div className="choices">
              <button type="button" onClick={() => turn('password')}>
                Change password
              </button>
              <button
                type="button"
                disabled={busy || waiting}
                onClick={() => request('logout')}
              >
                {busy ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </>
        )}
        {mode === 'login' && (
          <p>
            Trips planned here without an account stay in this browser. They
            come back when you sign out.
          </p>
        )}
        {mode === 'register' && (
          <p>The trips in this browser move to your new account.</p>
        )}
        {(mode === 'login' || mode === 'register') && (
          <label>
            Username
            <input
              name="username"
              autoFocus
              required
              minLength={3}
              maxLength={24}
              pattern="[A-Za-z0-9_]{3,24}"
              title="3 to 24 letters, numbers or underscores"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={
                mode === 'register' ? 'Letters, numbers or underscores' : ''
              }
            />
          </label>
        )}
        {mode === 'password' && (
          <>
            <input type="hidden" autoComplete="username" value={username} />
            <Password label="Current password" name="currentPassword" current />
          </>
        )}
        {mode !== 'profile' && (
          <Password
            label={mode === 'password' ? 'New password' : 'Password'}
            current={mode === 'login'}
          />
        )}
        {(mode === 'register' || mode === 'password') && (
          <p className="hint">
            Keep it somewhere safe. A forgotten password can’t be reset yet.
          </p>
        )}
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        {waiting && <Notice className="hint" saving={saving} />}
        {mode !== 'profile' && (
          <>
            <button className="add" disabled={busy || waiting}>
              {busy ? 'One moment…' : words[mode].action}
            </button>
            <p className="switch">
              {mode === 'login' && 'New to CALMAPIT? '}
              {mode === 'register' && 'Already have an account? '}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  turn(
                    mode === 'login'
                      ? 'register'
                      : mode === 'register'
                        ? 'login'
                        : 'profile',
                  )
                }
              >
                {mode === 'login'
                  ? 'Create an account'
                  : mode === 'register'
                    ? 'Sign in'
                    : 'Cancel'}
              </button>
            </p>
          </>
        )}
        {build && <p className="hint build">CALMAPIT build {build}</p>}
      </form>
    </main>
  )
}

import { useState, type FormEvent } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { authRequest, sessionChanged, type AuthAction } from '../session'
import type { Workspace } from '../storage'
import type { Trip } from '../types'
import { findCity } from './destinations'
import { Notice, type Saving } from './saving'
import { Poster } from './Trips'

// Identify the running bundle even if the server has changed since page load.
const build = new URL(import.meta.url).pathname.match(
  /\/assets\/index-([\w-]+)\.js$/,
)?.[1]

type Mode = Exclude<AuthAction, 'logout'> | 'profile'
const words = {
  login: { title: 'Sign in', action: 'Sign in' },
  register: { title: 'Create an account', action: 'Create account' },
  password: { title: 'Change password', action: 'Change password' },
  profile: { title: 'Your account', action: '' },
  email: { title: 'Email for password resets', action: 'Send confirmation' },
  forgot: { title: 'Reset your password', action: 'Send reset link' },
  confirm: { title: 'Confirm your email', action: 'Confirm email' },
  reset: { title: 'Choose a new password', action: 'Save and sign in' },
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

function Email({
  label = 'Email',
  value,
  optional = false,
}: {
  label?: string
  value?: string
  optional?: boolean
}) {
  return (
    <label>
      {label}
      <input
        name="email"
        type="email"
        autoFocus={!optional}
        autoComplete="email"
        maxLength={254}
        required={!optional}
        defaultValue={value}
      />
    </label>
  )
}

export function AccountPage({
  route,
  recovery,
  scope,
  saving,
  trip,
  back,
}: {
  /** account, forgot, or an emailed link: confirm/… or reset/… */
  route: string
  recovery: Workspace['recovery']
  scope: string
  saving: Saving
  /** Its city sets the scene. */
  trip?: Trip
  back: () => void
}) {
  const { username } = saving
  const [link, token] = route.split('/')
  const [mode, setMode] = useState<Mode>(
    link !== 'account' ? (link as Mode) : username ? 'profile' : 'login',
  )
  const [email, setEmail] = useState(recovery)
  // What happened, once there is nothing left to fill in.
  const [done, setDone] = useState<{ title: string; text: string }>()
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
    const address = String(fields?.get('email') ?? '').trim()
    if (action === 'email' && !address) {
      setEmail({ email: null, pending: null })
      turn('profile')
    } else if (action === 'email') {
      setEmail({ ...email, pending: address })
      turn('profile')
    } else if (action === 'forgot') {
      setDone({
        title: 'Check your email',
        text: `If ${address} is confirmed on an account, a reset link is on its way. It works for one hour. If nothing arrives in a few minutes, look in your spam folder.`,
      })
    } else if (action === 'confirm') {
      setDone({
        title: 'Email confirmed',
        text: 'If you ever forget your password, we’ll send the reset link there.',
      })
    }
    if (['email', 'forgot', 'confirm'].includes(action)) {
      setBusy(false)
      return
    }
    history.replaceState(null, '', '#trips')
    sessionChanged(action)
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (mode === 'profile') return
    const fields = new FormData(e.currentTarget)
    if (token) fields.set('token', token)
    request(mode, fields)
  }
  function remove(form: HTMLFormElement) {
    const secret = form.elements.namedItem(
      'currentPassword',
    ) as HTMLInputElement
    if (!secret.reportValidity()) return
    const fields = new FormData(form)
    fields.set('email', '')
    request('email', fields)
  }
  function turn(next: Mode) {
    setError('')
    setMode(next)
  }

  // The page loaded before the link was used, so fetch the account again.
  function leave() {
    history.replaceState(null, '', '#trips')
    location.reload()
  }
  const expired = Boolean(token) && error.startsWith('This link')

  return (
    <main className="new account">
      <button className="back" onClick={done ? leave : back}>
        <ArrowLeft /> My trips
      </button>
      <div className="easel">
        <Poster city={trip && findCity(trip.destination)}>
          <strong>{username ? 'Signed in' : 'With an account'}</strong>
          <h2>Your trips on every device</h2>
        </Poster>
      </div>
      {done ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            leave()
          }}
        >
          <h1>{done.title}</h1>
          <p role="status">{done.text}</p>
          <button className="add" autoFocus>
            Go to my trips
          </button>
        </form>
      ) : (
        <form key={mode} onSubmit={submit} onChange={() => setError('')}>
          <h1>{mode === 'profile' ? username : words[mode].title}</h1>
          {mode === 'profile' && (
            <>
              <p>
                Your trips are saved to this account. Signing out brings back
                any trips you planned in this browser without it.
              </p>
              {email && (
                <div className="recovery">
                  <strong>Email for password resets</strong>
                  <span>
                    {email.email ??
                      (email.pending
                        ? 'Not confirmed yet'
                        : 'None yet. Without one, a forgotten password can’t be reset.')}
                  </span>
                  {email.pending && (
                    <span role="status">
                      Open the link we sent to {email.pending} to confirm it.
                    </span>
                  )}
                  <button type="button" onClick={() => turn('email')}>
                    {email.email || email.pending
                      ? 'Change email'
                      : 'Add email'}
                  </button>
                </div>
              )}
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
          {mode === 'forgot' && (
            <p>Enter the email on your account and we’ll send you a link.</p>
          )}
          {mode === 'confirm' && (
            <p>This lets you reset your password if you ever forget it.</p>
          )}
          {mode === 'reset' && (
            <p>
              Every other device signed in to this account will be signed out.
            </p>
          )}
          {mode === 'email' && (
            <p>
              We’ll send a link to confirm it’s yours.
              {email?.email && ' Your current email stays until then.'}
            </p>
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
          {(mode === 'forgot' || mode === 'email') && (
            <Email value={email?.pending ?? email?.email ?? ''} />
          )}
          {(mode === 'password' || mode === 'email') && (
            <>
              <input type="hidden" autoComplete="username" value={username} />
              <Password
                label="Current password"
                name="currentPassword"
                current
              />
            </>
          )}
          {['login', 'register', 'password', 'reset'].includes(mode) && (
            <Password
              label={
                mode === 'password' || mode === 'reset'
                  ? 'New password'
                  : 'Password'
              }
              current={mode === 'login'}
            />
          )}
          {mode === 'register' && email && (
            <>
              <Email label="Email (optional)" optional />
              <p className="hint">
                Only used to reset a forgotten password. We’ll send a link to
                confirm it.
              </p>
            </>
          )}
          {mode === 'login' && email && (
            <p className="forgot">
              <button type="button" onClick={() => turn('forgot')}>
                Forgot your password?
              </button>
            </p>
          )}
          {(mode === 'register' || mode === 'password') && !email && (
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
              {mode === 'email' && email?.email && (
                <p className="switch">
                <button
                  type="button"
                  disabled={busy || waiting}
                  onClick={(e) => remove(e.currentTarget.form!)}
                >
                  Remove {email.email}
                </button>
              </p>
              )}
              <p className="switch">
                {mode === 'login' && 'New to CALMAPIT? '}
                {mode === 'register' && 'Already have an account? '}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    turn(
                      expired
                        ? link === 'reset'
                          ? 'forgot'
                          : username
                            ? 'profile'
                            : 'login'
                        : mode === 'login'
                          ? 'register'
                          : username
                            ? 'profile'
                            : 'login',
                    )
                  }
                >
                  {expired && link === 'reset'
                    ? 'Send a new link'
                    : mode === 'login'
                      ? 'Create an account'
                      : username
                        ? 'Cancel'
                        : 'Sign in'}
                </button>
              </p>
            </>
          )}
          {build && <p className="hint build">CALMAPIT build {build}</p>}
        </form>
      )}
    </main>
  )
}

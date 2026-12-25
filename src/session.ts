export type AuthAction =
  | 'register'
  | 'login'
  | 'password'
  | 'logout'
  | 'email'
  | 'confirm'
  | 'forgot'
  | 'reset'

/** Sends an account request. Returns what went wrong, or null on success. */
export async function authRequest(
  action: AuthAction,
  scope: string,
  fields: Record<string, unknown> = {},
): Promise<string | null> {
  try {
    const response = await fetch('./api/auth/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope, ...fields }),
      redirect: 'error',
    })
    if (response.ok) return null
    const data = await response.json().catch(() => null)
    return typeof data?.error === 'string' && data.error
      ? data.error
      : 'The request failed. Please try again.'
  } catch {
    return 'Unable to reach CALMAPIT. Check your connection and try again.'
  }
}

/** Tells other tabs about the new session, then reloads into it. */
export function sessionChanged(action: AuthAction) {
  try {
    for (const key of ['trip', 'date']) {
      const signed = 'signed-in-' + key
      if (action === 'register') {
        const previous = localStorage.getItem(key)
        if (previous) localStorage.setItem(signed, previous)
        else localStorage.removeItem(signed)
        localStorage.removeItem(key)
      } else if (['login', 'logout', 'reset'].includes(action)) {
        localStorage.removeItem(signed)
      }
    }
    localStorage.setItem('calmapit-session', crypto.randomUUID())
  } catch {
    // The session cookie is enough to refresh this tab when storage is blocked.
  }
  window.location.reload()
}

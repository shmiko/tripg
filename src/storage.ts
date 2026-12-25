import type { Trip } from './types'
import { singapore } from './demo'

export type Workspace = {
  trips: Trip[]
  revision: number
  scope: string
  user: { username: string } | null
  /** Missing when the site can't send email. Empty without an account. */
  recovery?: { email?: string | null; pending?: string | null }
}
export async function loadTrips(): Promise<Workspace> {
  const res = await fetch('./api/trips')
  if (!res.ok) throw new Error('Could not load trips')
  const data = await res.json()
  if (!data.scope) throw new Error('Please update the server')
  return { ...data, trips: data.trips?.length ? data.trips : [singapore] }
}

export async function saveTrips(
  trips: Trip[],
  revision: number,
  scope: string,
): Promise<number> {
  const res = await fetch('./api/trips', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trips, revision, scope }),
  })
  if (!res.ok) {
    const error = new Error(
      res.status === 409
        ? 'Your session or trips changed in another tab. Reload before saving.'
        : res.status === 401
          ? 'Your session expired. Check cookies and reload.'
          : res.status === 413
            ? 'Your collection is too large to save. The preview limit is 2 MB.'
            : 'Could not save your changes. Review your details or try again.',
    )
    throw Object.assign(error, { status: res.status })
  }
  return (await res.json()).revision
}

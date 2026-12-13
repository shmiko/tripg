import type { Trip } from './types'
import { singapore } from './demo'

let revision = 0
export async function loadTrips(): Promise<Trip[]> {
  const res = await fetch('./api/trips')
  if (!res.ok) throw new Error('Could not load trips')
  const data = await res.json()
  revision = data.revision
  return data.trips?.length ? data.trips : [singapore]
}
export async function saveTrips(trips: Trip[]) {
  const res = await fetch('./api/trips', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trips, revision }),
  })
  if (!res.ok)
    throw new Error(
      res.status === 409
        ? 'Another tab changed your trips. Reload to see the latest version.'
        : res.status === 401
          ? 'Your session expired. Check cookies and reload.'
          : 'Could not save your changes. Review your details or try again.',
    )
  revision = (await res.json()).revision
}

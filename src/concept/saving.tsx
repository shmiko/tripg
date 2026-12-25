import { useEffect, useRef, useState } from 'react'
import { loadTrips, saveTrips, type Workspace } from '../storage'
import type { Trip } from '../types'

type Status =
  | { kind: 'saved' | 'saving' }
  // A retry can still work, unless the page is out of date.
  | { kind: 'failed' | 'stale'; message: string }

/** Why another trip would not fit, if it would not. The server has the same limits. */
function noRoom(trips: Trip[], next: Trip) {
  if (trips.length >= 100) return 'You already have 100 trips, which is the limit.'
  const size = new Blob([JSON.stringify([next, ...trips])]).size
  return size > 2 * 1024 * 1024 - 1024
    ? 'There isn’t enough room for this trip. All your trips together can take up 2 MB.'
    : ''
}

export type Saving = {
  status: Status
  username?: string
  retry: () => void
}

/** Holds the trips and saves each change, one request at a time. */
export function useSavedTrips(workspace: Workspace) {
  const [trips, setTrips] = useState(workspace.trips)
  const [status, setStatus] = useState<Status>({ kind: 'saved' })
  const box = useRef({
    latest: workspace.trips,
    stored: workspace.trips,
    revision: workspace.revision,
    busy: false,
    stale: false,
    tries: 0,
    timer: 0,
  }).current

  function later(ms: number) {
    clearTimeout(box.timer)
    box.timer = window.setTimeout(flush, ms)
  }

  async function flush() {
    clearTimeout(box.timer)
    if (box.busy || box.stale || box.latest === box.stored) return
    box.busy = true
    const sending = box.latest
    setStatus({ kind: 'saving' })
    try {
      box.revision = await send(sending)
      box.stored = sending
      box.tries = 0
      box.busy = false
      // Someone may have kept editing while this was on its way.
      if (box.latest === sending) setStatus({ kind: 'saved' })
      else flush()
    } catch (e) {
      box.busy = false
      const code = (e as { status?: number }).status
      box.stale = code === 409 || code === 401
      setStatus({
        kind: box.stale ? 'stale' : 'failed',
        message: box.stale
          ? 'Your trips or sign-in changed in another tab, so your latest changes here aren’t saved.'
          : code === 413
            ? 'Not saved. Your trips have reached the 2 MB limit.'
            : code === 400
              ? 'Not saved. Undo your last change and try again.'
              : 'Not saved yet. Check your connection.',
      })
      // Dropped connections and server trouble usually pass.
      if (!code || code >= 500) later(Math.min(60000, 4000 * 2 ** box.tries++))
    }
  }

  async function send(sending: Trip[]) {
    try {
      return await saveTrips(sending, box.revision, workspace.scope)
    } catch (e) {
      // The previous attempt may have been stored although its reply was lost.
      if ((e as { status?: number }).status === 409 && box.tries) {
        const now = await loadTrips().catch(() => null)
        if (
          now?.scope === workspace.scope &&
          JSON.stringify(now.trips) === JSON.stringify(sending)
        )
          return now.revision
      }
      throw e
    }
  }

  function update(next: Trip[]) {
    box.latest = next
    setTrips(next)
    if (box.stale) return
    setStatus({ kind: 'saving' })
    later(400)
  }

  useEffect(() => {
    const leaving = (e: BeforeUnloadEvent) => {
      if (box.latest !== box.stored) e.preventDefault()
    }
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    const online = () => flush()
    const session = (e: StorageEvent) => {
      if (e.key === 'calmapit-session') location.reload()
    }
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('beforeunload', leaving)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('online', online)
    window.addEventListener('storage', session)
    window.addEventListener('pageshow', restored)
    return () => {
      window.removeEventListener('beforeunload', leaving)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('online', online)
      window.removeEventListener('storage', session)
      window.removeEventListener('pageshow', restored)
    }
  }, [])

  return {
    trips,
    /** Returns what went wrong, or an empty string. */
    add: (t: Trip) => {
      const problem = noRoom(box.latest, t)
      if (!problem) update([t, ...box.latest])
      return problem
    },
    /** Opening a trip hands it straight back, which is not a change. */
    keep: (t: Trip) => {
      if (box.latest.some((x) => x.id === t.id && x !== t))
        update(box.latest.map((x) => (x.id === t.id ? t : x)))
    },
    saving: {
      status,
      username: workspace.user?.username,
      retry: () => {
        if (!box.stale) return void flush()
        box.latest = box.stored // Reload without asking about the lost change.
        location.reload()
      },
    } satisfies Saving,
  }
}

export function Notice({
  saving: { status, username, retry },
  className,
}: {
  saving: Saving
  className: string
}) {
  const trouble = status.kind === 'failed' || status.kind === 'stale'
  return (
    <p className={className + (trouble ? ' trouble' : '')} role="status">
      {trouble ? (
        <>
          {status.message}{' '}
          <button onClick={retry}>
            {status.kind === 'stale' ? 'Reload' : 'Try again'}
          </button>
        </>
      ) : (
        <>
          {status.kind === 'saving'
            ? 'Saving…'
            : username
              ? `Saved to ${username}.`
              : 'Saved in this browser.'}{' '}
          <a href="./classic.html">Classic planner</a>
        </>
      )}
    </p>
  )
}

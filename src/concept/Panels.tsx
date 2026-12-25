import { useState, type FormEvent, type ReactNode } from 'react'
import { Bookmark, X } from 'lucide-react'
import { formatDate, ordered } from '../helpers'
import type { Point } from '../routes'
import type { Activity, Task } from '../types'

const kinds = {
  Sight: 'Sight',
  Food: 'Food',
  Activity: 'Activity',
  Stay: 'Stay',
  Transport: 'Transport',
}

/** Reads "1.2834, 103.8607", the way map apps copy it. */
function readPin(text: string): Point | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)\s*$/.exec(text)
  if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) return null
  return [+m[1], +m[2]]
}

export function StopEditor({
  stop,
  days,
  hidden,
  pick,
  save,
  cancel,
}: {
  stop: Activity
  days: string[]
  /** Out of the way while someone picks a point on the map. */
  hidden: boolean
  pick: (use: (p: Point) => void) => void
  save: (a: Activity) => void
  cancel: () => void
}) {
  const [initial] = useState(stop)
  const [kind, setKind] = useState(stop.kind)
  const [pin, setPin] = useState(
    stop.lat === null ? '' : `${stop.lat}, ${stop.lng}`,
  )
  const [error, setError] = useState('')

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const text = (name: string) => String(data.get(name)).trim()
    const point = readPin(pin)
    if (!text('title')) return setError('Give the stop a name.')
    if (pin.trim() && !point)
      return setError(
        'That map pin doesn’t look right. Pick it on the map, or paste latitude and longitude.',
      )
    const draft: Activity = {
      ...initial,
      title: text('title'),
      location: text('location'),
      date: text('date'),
      time: text('time'),
      duration: Number(text('duration')),
      kind,
      lat: point && point[0],
      lng: point && point[1],
      // A photo belongs to the place it was taken of.
      image: text('title') === initial.title ? initial.image : '',
    }
    // The stop may have been dragged meanwhile, so send only what changed here.
    const changed = Object.fromEntries(
      Object.entries(draft).filter(
        ([k, v]) => v !== initial[k as keyof Activity],
      ),
    )
    save({ ...stop, ...changed })
  }

  return (
    <form
      className="editor"
      style={hidden ? { display: 'none' } : undefined}
      onSubmit={submit}
      onChange={() => setError('')}
    >
      <h2>Edit stop</h2>
      <label>
        Name
        <input name="title" required maxLength={200} defaultValue={stop.title} />
      </label>
      <label>
        Address or area
        <input name="location" maxLength={300} defaultValue={stop.location} />
      </label>
      <label>
        Day
        <select name="date" defaultValue={stop.date}>
          {days.map((d, i) => (
            <option key={d} value={d}>
              {formatDate(d)}, day {i + 1}
            </option>
          ))}
        </select>
      </label>
      <div className="two">
        <label>
          Starts
          <input name="time" type="time" required defaultValue={stop.time} />
        </label>
        <label>
          Minutes
          <input
            name="duration"
            type="number"
            required
            min={1}
            max={1440}
            defaultValue={stop.duration}
          />
        </label>
      </div>
      <fieldset>
        <legend>Type</legend>
        {Object.entries(kinds).map(([value, name]) => (
          <label key={value} className={'kind-' + value}>
            <input
              type="radio"
              name="kind"
              value={value}
              checked={kind === value}
              onChange={() => setKind(value)}
            />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>
      <label>
        Map pin
        <input
          value={pin}
          maxLength={60}
          placeholder="No pin yet"
          onChange={(e) => setPin(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="wide"
        onClick={() =>
          pick(([lat, lng]) => {
            setError('')
            setPin(`${lat}, ${lng}`)
          })
        }
      >
        Pick on the map
      </button>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <div className="foot">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button className="go">Save stop</button>
      </div>
    </form>
  )
}

export type Side = 'tasks' | 'notes'

/** The checklist and the memories share one panel beside the map. */
export function SidePanel({
  side,
  turn,
  close,
  children,
}: {
  side: Side
  turn: (side: Side) => void
  close: () => void
  children: ReactNode
}) {
  return (
    <aside aria-label={side === 'tasks' ? 'Checklist' : 'Memories'}>
      <button className="close" aria-label="Close" onClick={close}>
        <X />
      </button>
      <div className="sides">
        <button aria-pressed={side === 'tasks'} onClick={() => turn('tasks')}>
          Checklist
        </button>
        <button aria-pressed={side === 'notes'} onClick={() => turn('notes')}>
          Memories
        </button>
      </div>
      {children}
    </aside>
  )
}

/** Every note from the trip, in the order it happened. */
export function Memories({
  stops,
  open,
}: {
  stops: Activity[]
  open: (a: Activity) => void
}) {
  const noted = ordered(stops).filter((a) => a.notes.trim())
  if (!noted.length)
    return (
      <p>
        Notes you write on your stops gather here, so you can read the whole
        trip back.
      </p>
    )
  return (
    <div className="memories">
      {[...new Set(noted.map((a) => a.date))].map((date) => (
        <section key={date}>
          <h3>{formatDate(date)}</h3>
          {noted
            .filter((a) => a.date === date)
            .map((a) => (
              <button
                key={a.id}
                className={'kind-' + a.kind}
                onClick={() => open(a)}
              >
                <strong>{a.title}</strong>
                <span>{a.notes}</span>
              </button>
            ))}
        </section>
      ))}
    </div>
  )
}

export function Checklist({
  tasks,
  save,
}: {
  tasks: Task[]
  save: (tasks: Task[], message?: string) => void
}) {
  const [title, setTitle] = useState('')
  const left = tasks.filter((x) => !x.done).length
  return (
    <>
      <p>
        {!tasks.length
          ? 'Tickets to book, things to pack, anything to do before you go.'
          : left
            ? `${left} left to do.`
            : 'All done.'}
      </p>
      <ul className="tasks">
        {tasks.map((task) => (
          <li key={task.id}>
            <label>
              <input
                type="checkbox"
                checked={task.done}
                onChange={() =>
                  save(
                    tasks.map((x) =>
                      x.id === task.id ? { ...x, done: !x.done } : x,
                    ),
                  )
                }
              />
              <span>{task.title}</span>
            </label>
            <button
              aria-label={'Remove ' + task.title}
              title="Remove"
              onClick={() =>
                save(
                  tasks.filter((x) => x.id !== task.id),
                  `${task.title} removed.`,
                )
              }
            >
              <X />
            </button>
          </li>
        ))}
      </ul>
      {tasks.length < 100 ? (
        <form
          className="todo"
          onSubmit={(e) => {
            e.preventDefault()
            if (!title.trim()) return
            save([
              ...tasks,
              { id: crypto.randomUUID(), title: title.trim(), done: false },
            ])
            setTitle('')
          }}
        >
          <input
            value={title}
            maxLength={150}
            aria-label="New task"
            placeholder="Book airport transfer"
            onChange={(e) => setTitle(e.target.value)}
          />
          <button className="go" disabled={!title.trim()}>
            Add
          </button>
        </form>
      ) : (
        <p>That’s the most a list can hold. Remove a task to add another.</p>
      )}
    </>
  )
}

export function Keep({
  title,
  kept,
  toggle,
}: {
  title: string
  kept: boolean
  toggle: () => void
}) {
  return (
    <button
      type="button"
      className="keep"
      aria-pressed={kept}
      aria-label={'Save ' + title + ' for later'}
      title={kept ? 'Remove from saved places' : 'Save for later'}
      onClick={toggle}
    >
      <Bookmark />
    </button>
  )
}

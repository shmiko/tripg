import { useState, type FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  FileUp,
  MapPin,
  Menu,
  Pencil,
  Plus,
  Search,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import type { Trip, Task } from './types'
import { range, dates, formatDate } from './helpers'
import { duplicateTrip, importTrip } from './tripTools'
import './dashboard.css'

export function todayLocal() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10)
}
const today = todayLocal()
function status(t: Trip) {
  return t.archived
    ? 'Archived'
    : t.start > today
      ? 'Upcoming'
      : t.end < today
        ? 'Past'
        : 'Active'
}
function countdown(t: Trip) {
  switch (status(t)) {
    case 'Active':
      return 'Travelling now · Day ' + (dates(t).indexOf(today) + 1)
    case 'Upcoming': {
      const n = (Date.parse(t.start) - Date.parse(today)) / 86400000
      return n === 1 ? 'Leaving tomorrow' : n + ' days to go'
    }
    case 'Past':
      return 'Past trip'
    default:
      return 'Archived trip'
  }
}
const isSingapore = (t: Trip) => /singapore/i.test(t.destination)
const filters = ['All trips', 'Upcoming', 'Active', 'Past', 'Archived']
function sortTrips(trips: Trip[]) {
  return [...trips].sort((a, b) => {
    const rank = (t: Trip) =>
      ['Active', 'Upcoming', 'Past', 'Archived'].indexOf(status(t))
    return (
      rank(a) - rank(b) ||
      (status(a) === 'Past'
        ? b.end.localeCompare(a.end)
        : a.start.localeCompare(b.start))
    )
  })
}
type Props = {
  trips: Trip[]
  busy: boolean
  user: { username: string } | null
  visit: (t: Trip) => void
  change: (t: Trip) => Promise<boolean>
  edit: (t: Trip) => void
  copy: (t: Trip) => void
  show: (m: 'Menu' | 'New trip' | 'Account' | 'Import trip') => void
}
function Checklist({
  trip,
  save,
  busy,
}: {
  trip: Trip
  save: Props['change']
  busy: boolean
}) {
  const tasks = trip.checklist ?? []
  const [value, setValue] = useState('')
  const done = tasks.filter((t) => t.done).length
  async function update(checklist: Task[]) {
    return save({ ...trip, checklist })
  }
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!value.trim() || busy) return
    const task = { id: crypto.randomUUID(), title: value.trim(), done: false }
    if (await update([...tasks, task])) setValue('')
  }
  return (
    <div className="prep panel">
      <div className="row">
        <h3>
          <ClipboardList /> Trip checklist
        </h3>
        <small>
          {done} of {tasks.length}
        </small>
      </div>
      <progress
        value={done}
        max={tasks.length || 1}
        aria-label="Preparation progress"
      />
      <div className="task-list">
        {!tasks.length && (
          <p>What do you need to organise for {trip.destination}?</p>
        )}
        {tasks.map((task) => (
          <div key={task.id}>
            <label>
              <input
                type="checkbox"
                checked={task.done}
                disabled={busy}
                onChange={() =>
                  update(
                    tasks.map((x) =>
                      x === task ? { ...x, done: !x.done } : x,
                    ),
                  )
                }
              />
              <span>{task.title}</span>
            </label>
            <button
              title={'Remove ' + task.title}
              disabled={busy}
              onClick={() => update(tasks.filter((x) => x !== task))}
            >
              <X />
            </button>
          </div>
        ))}
      </div>
      {tasks.length < 100 ? (
        <form onSubmit={add}>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Add task"
            placeholder={
              tasks.length ? 'Add a task…' : 'e.g. Book airport transfer'
            }
            maxLength={150}
            disabled={busy}
          />
          <button
            disabled={busy || !value.trim()}
            aria-label="Add task"
            title="Add task"
          >
            <Plus />
          </button>
        </form>
      ) : (
        <small>Task limit reached</small>
      )}
    </div>
  )
}

export function Dashboard({
  trips,
  user,
  visit,
  change,
  show,
  copy,
  edit,
  busy,
}: Props) {
  const [filter, setFilter] = useState('All trips')
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState('')
  const sorted = sortTrips(trips)
  const matches = sorted.filter(
    (t) =>
      (filter === 'All trips' ? !t.archived : filter === status(t)) &&
      (t.title + ' ' + t.destination)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const feature = matches.find((t) => t.id === focus) ?? matches[0]
  function select(t: Trip) {
    setFocus(t.id)
    document.querySelector('.dashboard')?.scrollTo({ top: 0 })
  }
  async function archive(t: Trip) {
    if (await change({ ...t, archived: !t.archived })) {
      setFocus('')
      if (t.archived) {
        setFilter('All trips')
        setFocus(t.id)
      } else if (
        matches.length === 1 &&
        !sorted.some((x) => x.id !== t.id && !x.archived)
      )
        setFilter('Archived')
    }
  }
  return (
    <main className="dashboard">
      <header>
        <button
          className="mobile menu"
          title="Menu"
          onClick={() => show('Menu')}
        >
          <Menu />
        </button>
        <h1>My trips</h1>
        <button
          className="identity"
          onClick={() => show('Account')}
          aria-label="Account"
        >
          <UserRound />
          <span>{user?.username || 'Guest'}</span>
        </button>
        <button className="primary" onClick={() => show('New trip')}>
          <Plus /> New trip
        </button>
      </header>
      <div className="dash-content">
        {feature && (
          <div className="featured">
            <article
              className={
                'cover panel ' + (isSingapore(feature) ? 'skyline' : '')
              }
            >
              <div className="cover-body">
                <div className="kicker">{countdown(feature)}</div>
                <h2>{feature.title}</h2>
                <p>
                  <CalendarDays />
                  {range(feature)}
                </p>
                <button className="primary" onClick={() => visit(feature)}>
                  Open planner <ArrowRight />
                </button>
              </div>
              <div className="cover-foot">
                <span>
                  <MapPin />
                  {feature.destination}
                </span>
                <span>
                  <Users />
                  {feature.travellers}{' '}
                  {feature.travellers === 1 ? 'traveller' : 'travellers'}
                </span>
                <span>
                  {feature.activities.length}{' '}
                  {feature.activities.length === 1 ? 'stop' : 'stops'}
                </span>
              </div>
            </article>
            <Checklist
              key={feature.id}
              trip={feature}
              save={change}
              busy={busy}
            />
          </div>
        )}
        <div className="trip-controls">
          <div className="filters">
            {filters.map((f) => (
              <button
                key={f}
                aria-pressed={f === filter}
                onClick={() => {
                  setFilter(f)
                  setFocus('')
                }}
              >
                {f}
              </button>
            ))}
          </div>
          <label className="searchbox">
            <Search />
            <input
              aria-label="Search trips"
              type="search"
              placeholder="Search trips"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <section className="trip-rows panel" aria-label="Trip list">
          {matches.map((t) => (
            <div
              key={t.id}
              className={'trip-row ' + (feature.id === t.id ? 'focused' : '')}
            >
              <button
                className="pick-trip"
                onClick={() => select(t)}
                aria-label={'Show checklist for ' + t.title}
                aria-pressed={t.id === feature.id}
              >
                <span
                  className={'stamp ' + (isSingapore(t) ? 'sg-stamp' : '')}
                />
                <span>
                  <b>{t.title}</b>
                  <small>{range(t)}</small>
                </span>
              </button>
              <small className="trip-status">{status(t)}</small>
              <button
                className="count"
                onClick={() => select(t)}
                title={'Checklist for ' + t.title}
              >
                <Check />
                {(t.checklist ?? []).filter((x) => x.done).length}/
                {t.checklist?.length ?? 0} tasks
              </button>
              <div className="trip-actions">
                <button title={'Edit ' + t.title} onClick={() => edit(t)}>
                  <Pencil />
                </button>
                <button
                  title={'Duplicate ' + t.title}
                  aria-label={'Duplicate ' + t.title}
                  onClick={() => copy(t)}
                >
                  <Copy />
                </button>
                <button
                  disabled={busy}
                  title={(t.archived ? 'Restore ' : 'Archive ') + t.title}
                  onClick={() => archive(t)}
                >
                  {t.archived ? <ArchiveRestore /> : <Archive />}
                </button>
                <button
                  className="visit"
                  aria-label={'Open ' + t.title}
                  onClick={() => visit(t)}
                >
                  Open <ChevronRight />
                </button>
              </div>
            </div>
          ))}
          {!matches.length && (
            <div className="empty-trips">
              <h3>
                {query
                  ? 'No trips match your search'
                  : filter === 'All trips'
                    ? 'No unarchived trips'
                    : 'No ' + filter.toLowerCase() + ' trips'}
              </h3>
              <button
                onClick={() => {
                  setQuery('')
                  setFilter(
                    filter === 'All trips' && !query ? 'Archived' : 'All trips',
                  )
                }}
              >
                {filter === 'All trips' && !query
                  ? 'See archived trips'
                  : 'Show all trips'}
                <ArrowRight />
              </button>
            </div>
          )}
        </section>
        <div className="dash-foot">
          <button onClick={() => show('Import trip')}>
            <FileUp />
            Import trip
          </button>
          {document.querySelector('meta[name=workspace-download]') && (
            <div className="build-downloads">
              <a href="./calmapit.zip" download>
                <Download />
                Download project ZIP
              </a>
              <a href="./calmapit-cpanel.zip" className="primary" download>
                <Download />
                Download cPanel ZIP
              </a>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}

export function CopyForm({
  trip,
  save,
}: {
  trip: Trip
  save: (t: Trip) => void
}) {
  const [start, setStart] = useState(trip.start)
  const [error, setError] = useState('')
  const end = new Date(
    Date.parse(start) + Date.parse(trip.end) - Date.parse(trip.start),
  )
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        try {
          save(
            duplicateTrip(
              trip,
              String(new FormData(e.currentTarget).get('title')),
              start,
            ),
          )
        } catch (e) {
          setError((e as Error).message)
        }
      }}
    >
      <label>
        Trip name
        <input
          required
          maxLength={200}
          name="title"
          defaultValue={trip.title.slice(0, 193) + ' (copy)'}
        />
      </label>
      <label>
        Start date
        <input
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          required
          min="0001-01-01"
          max="9999-12-31"
        />
      </label>
      <small>
        {dates(trip).length} days
        {Number.isFinite(end.getTime())
          ? ' · Ends ' +
            formatDate(end.toISOString(), {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : ''}
        . Stops move with the new dates and all tasks start unchecked.
      </small>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <button className="primary">Create copy</button>
    </form>
  )
}
export function ImportForm({ save }: { save: (t: Trip) => void }) {
  const [error, setError] = useState('')
  const [trip, setTrip] = useState<Trip>()
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (trip) save(trip)
      }}
    >
      <small>
        Choose a CALMAPIT JSON file from Trip details → Save a copy. Importing
        creates a separate trip.
      </small>
      <label>
        Trip file
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const input = e.currentTarget
            const file = input.files?.[0]
            setTrip(undefined)
            setError('')
            if (!file) return
            try {
              if (file.size > 2 * 1024 * 1024)
                throw new Error('Choose a file smaller than 2 MB.')
              const data = await file.text()
              if (input.files?.[0] === file)
                setTrip(importTrip(JSON.parse(data)))
            } catch (e) {
              setError(
                e instanceof SyntaxError
                  ? 'This file is not valid JSON.'
                  : (e as Error).message,
              )
            }
          }}
        />
      </label>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      {trip && (
        <p>
          <strong>{trip.title}</strong>
          <br />
          {range(trip)} · {trip.activities.length} stops
        </p>
      )}
      <button className="primary" disabled={!trip}>
        Import trip
      </button>
    </form>
  )
}

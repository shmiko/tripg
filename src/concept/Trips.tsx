import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronDown, Minus, PenLine, Plus, Search } from 'lucide-react'
import { dates, download, range } from '../helpers'
import { searchCities } from '../places'
import { importTrip } from '../tripTools'
import type { Trip } from '../types'
import { CalendarExport } from './Calendar'
import {
  cityOf,
  destinations,
  findCity,
} from './destinations'
import { Notice, type Saving } from './saving'
import { pack, unpack } from './photos'
import { Credit, PhotoPicker, Shot, useCityPhoto } from './Pictures'

const DAY = 86400000
export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10)
}
const later = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)

function countdown(t: Trip) {
  const now = today()
  if (t.start > now) {
    const n = Math.round((Date.parse(t.start) - Date.parse(now)) / DAY)
    return n === 1 ? 'Tomorrow' : `In ${n} days`
  }
  if (t.end >= now) return `Day ${dates(t).indexOf(now) + 1} of ${dates(t).length}`
  return 'Been there'
}

function Cover({
  trip,
  open,
  edit,
}: {
  trip: Trip
  open: () => void
  edit: () => void
}) {
  const photo = useCityPhoto(trip.destination, trip.image)
  return (
    <li>
      <button className="frame" onClick={open}>
        <Shot photo={photo} />
        <strong>{trip.title}</strong>
        <span>{range(trip)}</span>
      </button>
      <button
        className="edit"
        aria-label={'Edit details of ' + trip.title}
        title="Trip details"
        onClick={edit}
      >
        <PenLine />
      </button>
    </li>
  )
}

export function Trips({
  trips,
  saving,
  open,
  edit,
  restore,
  create,
  add,
}: {
  trips: Trip[]
  saving: Saving
  open: (t: Trip) => void
  edit: (t: Trip) => void
  restore: (t: Trip) => void
  create: () => void
  /** Keeps a trip read from a file. Returns what went wrong, if anything. */
  add: (t: Trip) => string
}) {
  const [problem, setProblem] = useState('')
  async function read(file?: File) {
    setProblem('')
    if (!file) return
    try {
      if (file.size > 2 * 1024 * 1024)
        throw new Error('Choose a file smaller than 2 MB.')
      setProblem(add(importTrip(JSON.parse(await file.text()))))
    } catch (e) {
      setProblem(
        e instanceof SyntaxError
          ? 'That isn’t a trip file. Choose one made with “Save a copy”.'
          : (e as Error).message,
      )
    }
  }
  const now = today()
  const [stored, setStored] = useState(false)
  const archived = trips.filter((t) => t.archived)
  const shown = trips
    .filter((t) => !t.archived)
    .sort((a, b) => {
      const past = Number(a.end < now) - Number(b.end < now)
      return (
        past ||
        (a.end < now
          ? b.end.localeCompare(a.end)
          : a.start.localeCompare(b.start))
      )
    })
  const [next, ...rest] = shown
  const photo = useCityPhoto(next?.destination ?? 'Santorini', next?.image)
  return (
    <main className="trips">
      <section className="hero">
        <Shot photo={photo} width={1920} className="full" />
        <div className="top">
          <span>Calmapit</span>
          <button className="add" onClick={create}>
            Plan a trip
          </button>
        </div>
        <div className="front">
          {next ? (
            <div className="next">
              <h1 className={next.title.length > 24 ? 'long' : ''}>{next.title}</h1>
              <p>
                {range(next)}. {countdown(next)}.
              </p>
              <div>
                <button className="open" onClick={() => open(next)}>
                  Open trip
                </button>
                <button
                  className="pill"
                  aria-label={'Edit details of ' + next.title}
                  onClick={() => edit(next)}
                >
                  <PenLine /> Details
                </button>
              </div>
            </div>
          ) : (
            <div className="next">
              <h1 className="long">Where to next?</h1>
              <div>
                <button className="open" onClick={create}>
                  Plan a trip
                </button>
              </div>
            </div>
          )}
          {rest.length > 0 && (
            <ul className="wall" aria-label="Your other trips">
              {rest.map((t) => (
                <Cover key={t.id} trip={t} open={() => open(t)} edit={() => edit(t)} />
              ))}
            </ul>
          )}
        </div>
      </section>
      <footer>
      <Credit photo={photo} />
      {archived.length > 0 && (
        <section className="stored">
          <button aria-expanded={stored} onClick={() => setStored(!stored)}>
            {stored ? 'Hide' : 'Show'} {archived.length} archived{' '}
            {archived.length === 1 ? 'trip' : 'trips'} <ChevronDown />
          </button>
          {stored && (
            <ul>
              {archived.map((t) => (
                <li key={t.id}>
                  <button onClick={() => open(t)}>
                    <strong>{t.title}</strong>
                    {range(t)}
                  </button>
                  <button
                    aria-label={'Restore ' + t.title}
                    onClick={() => restore(t)}
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <div className="import">
        <label>
          Import a trip from a file
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              read(e.target.files?.[0])
              e.target.value = '' // The same file can be chosen again.
            }}
          />
        </label>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
      </div>
      <Notice className="note" saving={saving} />
      </footer>
    </main>
  )
}

type Option = { name: string; detail: string }
const favourites = ['Tokyo', 'Paris', 'Sydney', 'New York', 'Ubud', 'London']

const nameFor = (place: string, length: number) =>
  `${length} ${length === 1 ? 'day' : 'days'} in ${cityOf(place)}`

/** One form plans a new trip and edits the details of an existing one. */
export function TripPage({
  trip,
  copy = false,
  back,
  save,
  duplicate,
}: {
  trip?: Trip
  /** Start a new trip from this one. */
  copy?: boolean
  back: () => void
  /** May return a reason why the trip could not be kept. */
  save: (t: Trip) => string | void
  duplicate?: () => void
}) {
  const [problem, setProblem] = useState('')
  const [query, setQuery] = useState(trip?.destination ?? '')
  const [place, setPlace] = useState(trip?.destination ?? '')
  const [found, setFound] = useState<Option[]>([])
  const [start, setStart] = useState(() => trip?.start ?? later(today(), 30))
  const [length, setLength] = useState(trip ? dates(trip).length : 5)
  const [people, setPeople] = useState(trip?.travellers ?? 2)
  // A name we made up keeps following the city and the number of days.
  const [title, setTitle] = useState(
    copy && trip
      ? trip.title.slice(0, 193) + ' (copy)'
      : !trip || trip.title === nameFor(trip.destination, dates(trip).length)
        ? ''
        : trip.title,
  )
  const [move, setMove] = useState(true)
  const [cover, setCover] = useState(unpack(trip?.image))
  const photo = useCityPhoto(place || 'Santorini', cover && pack(cover))

  useEffect(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2 || query === place) {
      setFound([])
      return
    }
    const guided = destinations
      .filter((d) => d.name.toLowerCase().includes(q))
      .map((d) => ({ name: d.name, detail: 'Map and place ideas ready' }))
    setFound(guided.slice(0, 6))
    let active = true
    searchCities(q)
      .then((cities) => {
        if (!active) return
        const others = cities
          .map((c) => ({
            name: c.location ? `${c.title}, ${c.location}` : c.title,
            detail: 'Simple map',
          }))
          .filter(
            (c) =>
              !guided.some(
                (g) =>
                  cityOf(g.name) === cityOf(c.name) &&
                  c.name.split(', ').at(-1) === g.name.split(', ').at(-1),
              ),
          )
        setFound([...guided, ...others].slice(0, 6))
      })
      .catch(() => {
        // The guide still works when the city index cannot load.
      })
    return () => {
      active = false
    }
  }, [query, place])

  const valid = /^\d{4}-\d\d-\d\d$/.test(start) && Number.isFinite(Date.parse(start))
  const name =
    title.trim() ||
    (place ? nameFor(place, length) : '')
  function pick(option: string) {
    if (option !== place) setCover('')
    setPlace(option)
    setQuery(option)
    setFound([])
  }
  const end = valid ? later(start, length - 1) : ''
  const stops = trip?.activities ?? []
  const shifted = Boolean(valid && stops.length && start !== trip?.start)
  const shift =
    shifted && (move || copy) ? (Date.parse(start) - Date.parse(trip!.start)) / DAY : 0
  const activities = shift
    ? stops.map((a) => ({ ...a, date: later(a.date, shift) }))
    : stops
  const outside = valid
    ? activities.filter((a) => a.date < start || a.date > end)
    : []
  const pinned = stops.some((a) => a.lat !== null)
  return (
    <main className="new">
      <button className="back" onClick={back}>
        <ArrowLeft /> {trip ? trip.title : 'My trips'}
      </button>
      <div className="easel">
        <Shot photo={photo} width={1920} />
        <div className="words">
          <strong>
            {valid
              ? range({ start, end } as Trip)
              : 'Choose a start date'}
          </strong>
          <h2>{name || 'Somewhere new'}</h2>
          <p>
            {people} {people === 1 ? 'traveller' : 'travellers'}
          </p>
        </div>
        <Credit photo={photo} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!place) {
            // Enter chooses the first match before it creates anything.
            if (found[0]) pick(found[0].name)
            return
          }
          if (!valid || outside.length) return
          const next: Trip = {
            ...trip,
            id: trip?.id ?? crypto.randomUUID(),
            title: name,
            destination: place,
            start,
            end,
            travellers: people,
            activities,
          }
          if (cover) next.image = pack(cover)
          else delete next.image
          if (!copy) return setProblem(save(next) || '')
          try {
            // Reading it like a file gives the copy its own identity.
            const fresh = importTrip(next)
            for (const task of fresh.checklist ?? []) task.done = false
            setProblem(save(fresh) || '')
          } catch (e) {
            setProblem((e as Error).message)
          }
        }}
      >
        <h1>{copy ? 'Duplicate trip' : trip ? 'Trip details' : 'Where to next?'}</h1>
        <div className="where">
          <Search />
          <input
            autoFocus={!trip}
            value={query}
            maxLength={200}
            onChange={(e) => {
              setQuery(e.target.value)
              setPlace('')
            }}
            aria-label="Destination"
            placeholder="Type a city"
          />
        </div>
        {found.length > 0 && (
          <ul className="found">
            {found.map((o, i) => (
              <li key={o.name + i}>
                <button type="button" onClick={() => pick(o.name)}>
                  <span>
                    <strong>{o.name}</strong>
                    {o.detail}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!query && (
          <div className="picks">
            {favourites.map((f) => (
              <button
                type="button"
                key={f}
                onClick={() => pick(findCity(f)!.name)}
              >
                {f}
              </button>
            ))}
          </div>
        )}
        {query.trim().length > 1 && !place && !found.length && (
          <p className="hint">
            No city by that name. Check the spelling or try the nearest city.
          </p>
        )}
        {copy && (
          <p className="hint">
            {stops.length ? 'Stops keep their day and time. ' : ''}Checklist
            tasks start unticked, and the original stays as it is.
          </p>
        )}
        {trip && pinned && place && cityOf(place) !== cityOf(trip.destination) && (
          <p className="hint">
            Your stops stay in the plan, but their pins won’t show on the{' '}
            {cityOf(place)} map.
          </p>
        )}
        <div className="when">
          <label>
            Leaving
            <input
              type="date"
              required
              value={start}
              max="9998-12-31"
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <Stepper label="Days" value={length} max={90} set={setLength} />
          <Stepper label="Travellers" value={people} max={99} set={setPeople} />
        </div>
        {shifted && !copy && (
          <label className="tick">
            <input
              type="checkbox"
              checked={move}
              onChange={(e) => setMove(e.target.checked)}
            />
            Move the stops to the new dates too
          </label>
        )}
        {outside.length > 0 && (
          <p className="problem" role="alert">
            {outside[0].title}
            {outside.length > 1 && ` and ${outside.length - 1} more`}{' '}
            {outside.length > 1 ? 'fall' : 'falls'} outside these dates. Add
            days here, or move {outside.length > 1 ? 'them' : 'it'} in the plan
            first.
          </p>
        )}
        <label>
          Trip name
          <input
            value={title}
            maxLength={200}
            placeholder={name || 'We’ll name it after the city'}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {place && (
          <PhotoPicker key={place} words={cityOf(place)} chosen={cover} choose={setCover} />
        )}
        <button
          className="add"
          disabled={!place || !valid || outside.length > 0}
        >
          {copy ? 'Create copy' : trip ? 'Save changes' : 'Create trip'}
        </button>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {trip && !copy && (
          <div className="extras">
            <CalendarExport trip={trip} />
            <button type="button" onClick={duplicate}>
              Duplicate this trip
            </button>
            <button
              type="button"
              onClick={() =>
                download(
                  trip.title + '.json',
                  JSON.stringify(trip, null, 2),
                  'application/json',
                )
              }
            >
              Save a copy to a file
            </button>
            <button
              type="button"
              onClick={() => save({ ...trip, archived: !trip.archived })}
            >
              {trip.archived ? 'Restore this trip' : 'Archive this trip'}
            </button>
          </div>
        )}
      </form>
    </main>
  )
}

function Stepper({
  label,
  value,
  max,
  set,
}: {
  label: string
  value: number
  max: number
  set: (n: number) => void
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      {label}
      <div>
        <button
          type="button"
          aria-label={'Fewer ' + label.toLowerCase()}
          disabled={value <= 1}
          onClick={() => set(value - 1)}
        >
          <Minus />
        </button>
        <output>{value}</output>
        <button
          type="button"
          aria-label={'More ' + label.toLowerCase()}
          disabled={value >= max}
          onClick={() => set(value + 1)}
        >
          <Plus />
        </button>
      </div>
    </div>
  )
}

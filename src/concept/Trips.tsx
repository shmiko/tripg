import { useEffect, useState } from 'react'
import { ArrowLeft, Minus, Plus, Search } from 'lucide-react'
import { dates, range } from '../helpers'
import { searchCities } from '../places'
import type { Trip } from '../types'
import { hhmm } from './dayline'
import { dusk } from './DayMap'
import {
  cityOf,
  destinations,
  findCity,
  skyTime,
  timeThere,
  type Destination,
} from './destinations'
import { Notice, type Saving } from './saving'
import { PosterSky, sky } from './sky'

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

/** The sky and skyline at a destination right now. */
function Poster({
  city,
  children,
}: {
  city?: Destination
  children: React.ReactNode
}) {
  const [now, setNow] = useState(() => timeThere(city))
  useEffect(() => {
    setNow(timeThere(city))
    const timer = setInterval(() => setNow(timeThere(city)), 30000)
    return () => clearInterval(timer)
  }, [city])
  const t = skyTime(now)
  const air = sky(t)
  return (
    <div
      className={'poster' + (dusk(t) > 0.5 ? ' night' : '')}
      style={
        {
          '--dusk': dusk(t).toFixed(2),
          '--top': air.top,
          '--low': air.low,
        } as React.CSSProperties
      }
    >
      <PosterSky t={t} city={city?.slug} />
      <div className="words">{children}</div>
      {city && <p className="there">{hhmm(now)} there now</p>}
    </div>
  )
}

export function Trips({
  trips,
  saving,
  open,
  create,
}: {
  trips: Trip[]
  saving: Saving
  open: (t: Trip) => void
  create: () => void
}) {
  const now = today()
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
  return (
    <main className="trips">
      <div className="top">
        <h1>My trips</h1>
        <button className="add" onClick={create}>
          <Plus /> New trip
        </button>
      </div>
      <ul className={'wall' + (shown.length < 2 ? ' few' : '')}>
        {shown.map((t) => (
          <li key={t.id}>
            <button className="frame" onClick={() => open(t)}>
              <Poster city={findCity(t.destination)}>
                <strong>{countdown(t)}</strong>
                <h2>{t.title}</h2>
                <p>{range(t)}</p>
              </Poster>
            </button>
          </li>
        ))}
        <li>
          <button className="blank" onClick={create}>
            <Plus />
            Plan somewhere new
          </button>
        </li>
      </ul>
      <Notice className="note" saving={saving} />
    </main>
  )
}

type Option = { name: string; detail: string }
const favourites = ['Tokyo', 'Paris', 'Sydney', 'New York', 'Ubud', 'London']

export function NewTrip({
  back,
  save,
}: {
  back: () => void
  save: (t: Trip) => void
}) {
  const [query, setQuery] = useState('')
  const [place, setPlace] = useState('')
  const [found, setFound] = useState<Option[]>([])
  const [start, setStart] = useState(() => later(today(), 30))
  const [length, setLength] = useState(5)
  const [people, setPeople] = useState(2)
  const [title, setTitle] = useState('')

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
    (place ? `${length} ${length === 1 ? 'day' : 'days'} in ${cityOf(place)}` : '')
  function pick(option: string) {
    setPlace(option)
    setQuery(option)
    setFound([])
  }
  const end = valid ? later(start, length - 1) : ''
  return (
    <main className="new">
      <button className="back" onClick={back}>
        <ArrowLeft /> My trips
      </button>
      <div className="easel">
        <Poster city={place ? findCity(place) : undefined}>
          <strong>
            {valid
              ? range({ start, end } as Trip)
              : 'Choose a start date'}
          </strong>
          <h2>{name || 'Somewhere new'}</h2>
          <p>
            {people} {people === 1 ? 'traveller' : 'travellers'}
          </p>
        </Poster>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!place) {
            // Enter chooses the first match before it creates anything.
            if (found[0]) pick(found[0].name)
            return
          }
          if (!valid) return
          save({
            id: crypto.randomUUID(),
            title: name,
            destination: place,
            start,
            end,
            travellers: people,
            activities: [],
          })
        }}
      >
        <h1>Where to next?</h1>
        <div className="where">
          <Search />
          <input
            autoFocus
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
        <label>
          Trip name
          <input
            value={title}
            maxLength={200}
            placeholder={name || 'We’ll name it after the city'}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <button className="add" disabled={!place || !valid}>
          Create trip
        </button>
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

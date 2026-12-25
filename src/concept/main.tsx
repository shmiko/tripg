import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Car,
  ChevronLeft,
  Footprints,
  ListChecks,
  Pause,
  PenLine,
  Play,
  Plus,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import '@fontsource-variable/jost'
import '@fontsource-variable/sofia-sans-condensed'
import { loadTrips, type Workspace } from '../storage'
import { searchCities } from '../places'
import type { Point } from '../routes'
import {
  asPlace,
  dates,
  directions,
  formatDate,
  key as fold,
  ordered,
  samePlace,
} from '../helpers'
import { dayTitle } from '../Schedule'
import type { Activity, Place, Trip } from '../types'
import { DayMap, dusk, gold, near } from './DayMap'
import { cityOf, findCity, sheetsFor } from './destinations'
import { Notice, useSavedTrips, type Saving } from './saving'
import { CalendarExport } from './Calendar'
import {
  Checklist,
  Keep,
  Memories,
  SidePanel,
  StopEditor,
  type Side,
} from './Panels'
import { TripPage, Trips, today } from './Trips'
import { searchPlaces } from './search'
import { Scene } from './scenes'
import { Skyline, height, sky, strip } from './sky'
import {
  AXIS,
  firstRoom,
  guide,
  hhmm,
  ideas,
  locate,
  mins,
  segments,
  span,
  useMedia,
  useWalks,
  type Segment,
} from './dayline'
import './concept.css'

const [A0, A1] = AXIS
const pct = (m: number) => ((m - A0) / (A1 - A0)) * 100 + '%'
const PX = 1.7 // Phone layout, pixels per minute.
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
const hours = Array.from({ length: (A1 - A0) / 60 + 1 }, (_, i) => A0 + i * 60)

const kinds = {
  Sight: 'Sights',
  Food: 'Food',
  Activity: 'Activities',
  Stay: 'Stays',
  Transport: 'Transport',
}

type Drag = { id: string; date: string; start: number; duration: number }

function Planner({
  initial,
  keep,
  home,
  saving,
  editing,
  edit,
  done,
  duplicate,
}: {
  initial: Trip
  keep: (t: Trip) => void
  home: () => void
  saving: Saving
  editing: boolean
  edit: () => void
  /** Leaves the details page, with the trip if it was saved. */
  done: (next?: Trip) => void
  duplicate: () => void
}) {
  const [trip, setTrip] = useState(initial)
  useEffect(() => keep(trip), [trip])
  const sheets = useMemo(() => sheetsFor(trip.destination), [trip.destination])
  const city = findCity(trip.destination)
  const [found, setFound] = useState<Point>()
  const centre = city?.centre ?? found
  useEffect(() => {
    setFound(undefined)
    if (city) return
    let current = true
    searchCities(cityOf(trip.destination))
      .then(([c]) => {
        if (current && c && c.lat !== null && c.lng !== null)
          setFound([c.lat, c.lng])
      })
      .catch(() => {
        // The world map still shows without a starting point.
      })
    return () => {
      current = false
    }
  }, [trip.destination])
  // Printed sheets cover the middle of a guide city. Anywhere else, and any
  // day trip off the sheet, needs streets drawn for it.
  const [plain, setPlain] = useState(false)
  const [west, south, east, north] = sheets[0].box
  const streets =
    !plain &&
    (!city ||
      trip.activities.some(
        ({ lat, lng }) =>
          lat !== null &&
          lng !== null &&
          near(city.centre, [lat, lng]) &&
          (lat < south || lat > north || lng < west || lng > east),
      ))
  const [past, setPast] = useState<Trip[]>([])
  const [day, setActive] = useState(() =>
    trip.id === 'singapore' && !dates(trip).includes(today())
      ? 3
      : Math.max(0, dates(trip).indexOf(today())),
  )
  // The trip can get shorter, also through undo.
  const active = Math.min(day, dates(trip).length - 1)
  const [whole, setWhole] = useState(false)
  const [t, setT] = useState(() => {
    if (trip.id === 'singapore') return 12 * 60 + 20
    const first = segments(
      ordered(trip.activities).filter((a) => a.date === dates(trip)[active]),
    ).find((s) => s.type === 'stop')
    return first ? clamp(first.from, A0, A1) : 9 * 60 + 30
  })
  const [playing, setPlaying] = useState(false)
  const [picked, setPicked] = useState('')
  const [gapAfter, setGapAfter] = useState(
    trip.activities.length ? '' : 'start',
  )
  const [drag, setDrag] = useState<Drag>()
  const [adding, setAdding] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [listing, setListing] = useState<Side>()
  const [pick, setPick] = useState<(p: Point) => void>()
  const [said, setSaid] = useState('')
  const narrow = useMedia('(max-width: 760px)')
  const low = useMedia('(min-width: 761px) and (max-height: 780px)')
  const scroller = useRef<HTMLDivElement>(null)
  const days = dates(trip)

  const live = useMemo(
    () =>
      drag
        ? trip.activities.map((a) =>
            a.id === drag.id
              ? {
                  ...a,
                  date: drag.date,
                  time: hhmm(drag.start),
                  duration: drag.duration,
                }
              : a,
          )
        : trip.activities,
    [trip, drag],
  )
  const byDay = useMemo(
    () => days.map((d) => ordered(live).filter((a) => a.date === d)),
    [live],
  )
  const version = useWalks(byDay)
  const lines = useMemo(() => byDay.map(segments), [byDay, version])
  const line = lines[active]
  const now = locate(line, t)
  const stop = live.find((a) => a.id === picked)
  const gap = line.find(
    (s): s is Segment & { type: 'free' } =>
      s.type === 'free' && s.prev.id === gapAfter,
  )

  function commit(next: Trip, message: string) {
    setPast((p) => [...p.slice(-30), trip])
    setTrip(next)
    setSaid(message)
  }
  function change(a: Activity, message = `${a.title} is now at ${a.time}.`) {
    commit(
      {
        ...trip,
        activities: trip.activities.map((x) => (x.id === a.id ? a : x)),
      },
      message,
    )
  }
  function undo() {
    const last = past.at(-1)
    if (!last) return
    setTrip(last)
    setPast(past.slice(0, -1))
    setSaid('Change undone.')
  }
  // Only one panel fits beside the map.
  const side = stop || gapAfter ? undefined : listing
  function openSide(next: Side) {
    setPicked('')
    setGapAfter('')
    setAdding(false)
    setListing(side === next ? undefined : next)
  }
  const saved = trip.savedPlaces ?? []
  const kept = (p: Place) => saved.some((s) => samePlace(s, p))
  function toggleKept(p: Place) {
    if (!kept(p) && saved.length >= 300)
      return setSaid('You can save up to 300 places per trip.')
    const { id, title, location, kind, duration, lat, lng, notes, image } = p
    commit(
      {
        ...trip,
        savedPlaces: kept(p)
          ? saved.filter((s) => !samePlace(s, p))
          : [
              { id, title, location, kind, duration, lat, lng, notes, image },
              ...saved,
            ],
      },
      kept(p)
        ? `${title} removed from saved places.`
        : `${title} saved. Find it under Add.`,
    )
  }
  const starting = gapAfter === 'start'
  const fresh = starting ? guide(trip).slice(0, 6) : []

  function insert(place: Place, start: number, stay = place.duration) {
    if (trip.activities.length >= 1000)
      return setSaid('This trip has reached 1,000 stops.')
    const id = crypto.randomUUID()
    // The server accepts exactly these fields.
    const a: Activity = {
      id,
      date: days[active],
      time: hhmm(start),
      duration: stay,
      title: place.title,
      location: place.location,
      lat: place.lat,
      lng: place.lng,
      notes: place.notes,
      image: place.image,
      kind: place.kind,
    }
    commit(
      { ...trip, activities: [...trip.activities, a] },
      `${place.title} added at ${a.time}.`,
    )
    setAdding(false)
    // Keep the ideas open while someone fills an empty trip.
    if (starting) travelTo(start)
    else choose(a)
  }
  function choose(a: Activity) {
    const i = days.indexOf(a.date)
    if (i >= 0) setActive(i)
    setGapAfter('')
    if (a.id !== picked) setFixing(false)
    setPicked(a.id)
    travelTo(mins(a.time))
  }
  function travelTo(m: number) {
    setPlaying(false)
    setT(clamp(m, A0, A1))
  }
  function openDay(i: number) {
    setActive(i)
    setPicked('')
    setGapAfter('')
    const first = lines[i][0]
    travelTo(first ? first.from : 9 * 60)
  }
  function nudge(a: Activity, by: number) {
    const start = clamp(mins(a.time) + by, A0, A1 - 15)
    change({ ...a, time: hhmm(start) })
    travelTo(start)
  }

  useEffect(() => {
    if (!playing) return
    const last = line.at(-1)
    const end = Math.min(A1, (last?.to ?? A0) + 20)
    let at = t >= end ? (line[0]?.from ?? A0) - 10 : t
    let before = performance.now()
    let frame = requestAnimationFrame(function step(time) {
      at += ((time - before) / 1000) * 55
      before = time
      setT(Math.min(at, end))
      if (at >= end) setPlaying(false)
      else frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, active])

  // On a phone the scroll position is the time of day.
  useEffect(() => {
    const el = scroller.current
    if (narrow && !whole && el && Math.abs(el.scrollTop - (t - A0) * PX) > 2)
      el.scrollTop = (t - A0) * PX
  }, [t, narrow, whole, editing])

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (editing) return
      if (e.key === 'Escape') {
        // Step back one level at a time. Leaving a field first keeps its text.
        if (pick) return setPick(undefined)
        if (fixing && stop) return setFixing(false)
        ;(document.activeElement as HTMLElement | null)?.blur()
        setListing(undefined)
        setPicked('')
        setGapAfter('')
        setAdding(false)
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === 'z' &&
        !(e.target as HTMLElement).closest('input:not([type=range]),textarea')
      ) {
        e.preventDefault()
        undo()
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })

  function startDrag(e: React.PointerEvent, a: Activity, resize: boolean) {
    if (narrow || e.button) return
    e.stopPropagation()
    const track = (e.currentTarget as HTMLElement).closest('.track')!
    const scale = (A1 - A0) / track.getBoundingClientRect().width
    const from = { x: e.clientX, y: e.clientY }
    let next: Drag | undefined
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - from.x
      if (!next && Math.hypot(dx, ev.clientY - from.y) < 5) return
      const by = Math.round((dx * scale) / 5) * 5
      const row = document
        .elementsFromPoint(ev.clientX, ev.clientY)
        .map((x) => x.closest<HTMLElement>('[data-day]')?.dataset.day)
        .find(Boolean)
      next = resize
        ? {
            id: a.id,
            date: a.date,
            start: mins(a.time),
            duration: clamp(a.duration + by, 15, A1 - mins(a.time)),
          }
        : {
            id: a.id,
            date: row ?? next?.date ?? a.date,
            start: clamp(mins(a.time) + by, A0, A1 - 15),
            duration: a.duration,
          }
      setDrag(next)
    }
    const stopDrag = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', stopDrag)
      setDrag(undefined)
    }
    const finish = () => {
      stopDrag()
      if (!next) return
      const moved = {
        ...a,
        date: next.date,
        time: hhmm(next.start),
        duration: next.duration,
      }
      // The click that follows a drag must not reopen the old position.
      window.addEventListener('click', (ev) => ev.stopPropagation(), {
        capture: true,
        once: true,
      })
      setTimeout(() => window.dispatchEvent(new Event('click')))
      if (
        moved.date === a.date &&
        moved.time === a.time &&
        moved.duration === a.duration
      )
        return
      change(
        moved,
        moved.date !== a.date
          ? `${a.title} moved to ${formatDate(moved.date)}, ${moved.time}.`
          : moved.duration !== a.duration
            ? `${a.title} now lasts ${span(moved.duration)}.`
            : undefined,
      )
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', stopDrag)
  }

  function row(list: Segment[], vertical = false, compact = false) {
    // Very early or late stops stay reachable at the ends of the line.
    const first = (s: Segment) => clamp(s.from, A0, A1 - 20)
    const last = (s: Segment) => clamp(s.to, first(s), A1)
    const place = (s: Segment) =>
      vertical
        ? { top: (first(s) - A0) * PX, height: (last(s) - first(s)) * PX }
        : { left: pct(first(s)), width: pct(A0 + last(s) - first(s)) }
    return list.map((s) => {
      if (s.type === 'stop') {
        const a = s.stop
        return (
          <button
            key={a.id}
            style={place(s)}
            className={
              `block kind-${a.kind}` +
              (a.id === picked ? ' chosen' : '') +
              (a.id === drag?.id ? ' held' : '') +
              (s.clash ? ' clash' : '')
            }
            title={`${a.title}, ${a.time}, ${span(a.duration)}`}
            onPointerDown={(e) => startDrag(e, a, false)}
            onClick={() => choose(a)}
            onKeyDown={(e) => {
              const by = { ArrowLeft: -15, ArrowRight: 15 }[e.key]
              if (by) {
                e.preventDefault()
                nudge(a, by)
              }
            }}
          >
            {!compact && <Scene place={a} />}
            <strong>{a.title}</strong>
            {!compact && (
              <span>
                {s.clash ? (
                  'Overlaps'
                ) : (
                  <>
                    {hhmm(s.from)}
                    <b> to {hhmm(s.to)}</b>
                  </>
                )}
              </span>
            )}
            {!vertical && !compact && (
              <i
                className="grip"
                onPointerDown={(e) => startDrag(e, a, true)}
              />
            )}
          </button>
        )
      }
      if (s.type === 'travel') {
        const Icon = s.travel.mode === 'walk' ? Footprints : Car
        const wide = vertical ? s.to - s.from >= 9 : s.to - s.from >= 14
        return (
          <div
            key={'t' + s.next.id}
            style={place(s)}
            className={'travel' + (s.short ? ' short' : '')}
            title={
              `About ${s.travel.min} min ${s.travel.mode === 'walk' ? 'walk' : 'ride'} to ${s.next.title}` +
              (s.short ? `, ${s.short} min short` : '')
            }
          >
            {!compact && (wide || s.short > 0) && (
              <span>
                <Icon />
                {s.short ? `${s.short} short` : s.travel.min}
                {vertical && ' min'}
              </span>
            )}
          </div>
        )
      }
      return s.to - s.from < 25 || compact ? null : (
        <button
          key={'f' + s.prev.id}
          style={place(s)}
          className={'free' + (s.prev.id === gapAfter ? ' chosen' : '')}
          aria-label={`${span(s.to - s.from)} free after ${s.prev.title}. See ideas`}
          onClick={() => {
            setPicked('')
            setGapAfter(s.prev.id)
            travelTo(s.from + 1)
          }}
        >
          <Plus />
          <span>{span(s.to - s.from)} free</span>
        </button>
      )
    })
  }

  // The overview always uses daylight so every day can be compared.
  const shade = whole ? 13 * 60 : t
  const air = sky(shade)
  const empty = (style?: React.CSSProperties) => (
    <button
      className={'free first' + (starting ? ' chosen' : '')}
      style={style ?? { left: pct(9 * 60), width: '56%' }}
      onClick={() => {
        setPicked('')
        setGapAfter('start')
      }}
    >
      <Plus />
      <span>Choose a first place</span>
    </button>
  )
  const suggestions = gap ? ideas(trip, gap) : []
  const undone = (trip.checklist ?? []).filter((x) => !x.done).length
  const tight = lines.map((l) =>
    l.some((s) => (s.type === 'travel' && s.short > 0) || (s.type === 'stop' && s.clash)),
  )

  if (editing)
    return (
      <TripPage
        trip={trip}
        back={() => done()}
        duplicate={duplicate}
        save={(next) => {
          if (JSON.stringify(next) !== JSON.stringify(trip)) {
            commit(next, 'Trip details saved.')
            setPicked('')
            setGapAfter('')
          }
          done(next)
        }}
      />
    )
  return (
    <div
      className={
        'app' + (whole ? ' whole' : '') + (pick ? ' picking' : '') + (dusk(shade) > 0.5 ? ' night' : '')
      }
      style={
        {
          '--dusk': dusk(shade).toFixed(2),
          '--gold': gold(shade).toFixed(2),
          '--top': air.top,
          '--low': air.low,
          '--strip': strip,
          '--lift': (-18 * Math.max(0, height(t))).toFixed(1) + 'px',
        } as React.CSSProperties
      }
    >
      <section className="stage">
        <DayMap
          key={streets ? 'live' : sheets[0].url}
          sheets={sheets}
          live={streets}
          failed={() => setPlain(true)}
          centre={centre}
          days={lines}
          active={active}
          whole={whole}
          narrow={narrow}
          t={t}
          here={whole ? null : now.point}
          selected={picked}
          choose={choose}
          pick={pick}
        />
        <header>
          <Skyline short={low} city={city?.slug} t={shade} narrow={narrow} rise={whole ? 142 : 226} />
          <button className="back" onClick={home}>
            <ChevronLeft /> {trip.title}
          </button>
          {whole ? (
            <>
              <h1>{days.length} days</h1>
              <p className="detail">
                {narrow
                  ? 'Tap a day to open it.'
                  : 'Drag a stop to any day or time.'}
              </p>
            </>
          ) : (
            <>
              <time aria-label={hhmm(t)}>
                {[...hhmm(t)].map((c, i) => (
                  <span key={i}>{c}</span>
                ))}
              </time>
              <h1>{now.line}</h1>
              <p className="detail">{now.detail}</p>
            </>
          )}
        </header>
        <Notice className="preview" saving={saving} />
        {pick && (
          <p className="pickbar">
            Choose the spot on the map.
            <button onClick={() => setPick(undefined)}>Cancel</button>
          </p>
        )}
        {side && (
          <SidePanel
            side={side}
            turn={setListing}
            close={() => setListing(undefined)}
          >
            {side === 'tasks' ? (
              <Checklist
                tasks={trip.checklist ?? []}
                save={(checklist, message = '') =>
                  commit({ ...trip, checklist }, message)
                }
              />
            ) : (
              <Memories stops={trip.activities} open={choose} />
            )}
          </SidePanel>
        )}
        {stop && fixing && (
          <aside
            aria-label={'Edit ' + stop.title}
            style={pick ? { display: 'none' } : undefined}
          >
            <StopEditor
              key={stop.id}
              stop={stop}
              days={days}
              hidden={Boolean(pick)}
              pick={(use) =>
                setPick(() => (p: Point) => {
                  use(p)
                  setPick(undefined)
                })
              }
              cancel={() => setFixing(false)}
              save={(next) => {
                setFixing(false)
                if (JSON.stringify(next) === JSON.stringify(stop)) return
                change(next, `${next.title} saved.`)
                choose(next)
              }}
            />
          </aside>
        )}
        {stop && !fixing && (
          <aside aria-label={stop.title}>
            <div className={'plate kind-' + stop.kind}>
              <Scene place={stop} />
            </div>
            <button
              className="close"
              aria-label="Close"
              onClick={() => setPicked('')}
            >
              <X />
            </button>
            <Keep
              title={stop.title}
              kept={kept(stop)}
              toggle={() => toggleKept(asPlace(stop))}
            />
            <h2>{stop.title}</h2>
            <p>
              {stop.time} to {hhmm(mins(stop.time) + stop.duration)}
              {stop.location && ', ' + stop.location}
              {stop.lat === null && '. No map pin yet.'}
            </p>
            <div className="nudge">
              <button onClick={() => nudge(stop, -15)}>15 min earlier</button>
              <button onClick={() => nudge(stop, 15)}>15 min later</button>
            </div>
            <label>
              Notes
              <textarea
                key={stop.id}
                rows={3}
                maxLength={5000}
                defaultValue={stop.notes}
                onBlur={(e) => {
                  if (e.target.value !== stop.notes)
                    change({ ...stop, notes: e.target.value }, 'Notes updated.')
                }}
              />
            </label>
            <CalendarExport key={'calendar' + stop.id} trip={trip} stop={stop} />
            <div className="foot">
              <a href={directions(stop)} target="_blank" rel="noreferrer">
                Get directions
              </a>
              <button className="calm" onClick={() => setFixing(true)}>
                Edit
              </button>
              <button
                onClick={() => {
                  setPicked('')
                  commit(
                    {
                      ...trip,
                      activities: trip.activities.filter(
                        (a) => a.id !== stop.id,
                      ),
                    },
                    `${stop.title} removed.`,
                  )
                }}
              >
                Remove
              </button>
            </div>
          </aside>
        )}
        {starting && (
          <aside aria-label={'Ideas for ' + cityOf(trip.destination)}>
            <button
              className="close"
              aria-label="Close"
              onClick={() => setGapAfter('')}
            >
              <X />
            </button>
            <h2>{city ? 'Ideas for ' : 'Your days in '}{cityOf(trip.destination)}</h2>
            <p>
              {fresh.length
                ? `Tap to add to ${formatDate(days[active])}. Travel time is worked out for you.`
                : city
                  ? 'Everything in the guide is in your trip. Search for anywhere else.'
                  : 'There are no ready-made ideas here yet. Search for your hotel, a restaurant or a sight.'}
            </p>
            <ul>
              {fresh.map((p) => (
                <li key={p.id}>
                  <button onClick={() => insert(p, firstRoom(line, p))}>
                    <i className={'stamp kind-' + p.kind}>
                      <Scene place={p} />
                    </i>
                    <span>
                      <strong>{p.title}</strong>
                      Usually {span(p.duration)}
                    </span>
                    <Plus />
                  </button>
                </li>
              ))}
            </ul>
            {!fresh.length && (
              <button
                className="own"
                onClick={() => {
                  setGapAfter('')
                  setAdding(true)
                }}
              >
                Add a place
              </button>
            )}
          </aside>
        )}
        {gap && (
          <aside aria-label="Ideas for this gap">
            <button
              className="close"
              aria-label="Close"
              onClick={() => setGapAfter('')}
            >
              <X />
            </button>
            <h2>{span(gap.to - gap.from)} free</h2>
            <p>
              {suggestions.length
                ? `These fit before ${gap.next.title}, travel included.`
                : `Nothing in the guide fits before ${gap.next.title}. Keep it open, or add your own place.`}
            </p>
            <ul>
              {suggestions.map((i) => (
                <li key={i.place.id}>
                  <button onClick={() => insert(i.place, i.start, i.stay)}>
                    <i className={'stamp kind-' + i.place.kind}>
                      <Scene place={i.place} />
                    </i>
                    <span>
                      <strong>{i.place.title}</strong>
                      {i.reach.min} min{' '}
                      {i.reach.mode === 'walk' ? 'walk' : 'ride'}, stay{' '}
                      {span(i.stay)}
                    </span>
                    <Plus />
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </section>

      <section className="panel">
        <div className="bar">
          {whole ? (
            <div className="legend">
              {Object.entries(kinds).map(([kind, name]) => (
                <span key={kind}>
                  <i className={'dot kind-' + kind} />
                  {name}
                </span>
              ))}
            </div>
          ) : (
          <nav aria-label="Days">
            {days.map((d, i) => (
              <button
                key={d}
                data-day={d}
                className={drag?.date === d ? 'target' : ''}
                aria-pressed={i === active}
                aria-label={
                  formatDate(d) + (tight[i] ? ', timing needs attention' : '')
                }
                onClick={() => {
                  openDay(i)
                }}
              >
                {formatDate(d, { weekday: 'short' })} <b>{+d.slice(8)}</b>
                {tight[i] && <i className="warn" />}
              </button>
            ))}
          </nav>
          )}
          <div className="acts">
            {!whole && (
              <button
                className="round"
                aria-label={playing ? 'Pause' : 'Play the day'}
                title={playing ? 'Pause' : 'Play the day'}
                onClick={() => {
                  setPicked('')
                  setGapAfter('')
                  setPlaying(!playing)
                }}
              >
                {playing ? <Pause /> : <Play />}
              </button>
            )}
            <button
              className="round only-phone"
              aria-label="My trips"
              title="My trips"
              onClick={home}
            >
              <ChevronLeft />
            </button>
            <button
              className="round"
              aria-label="Undo"
              title="Undo"
              disabled={!past.length}
              onClick={undo}
            >
              <Undo2 />
            </button>
            <button
              className="round"
              aria-label={
                'Checklist' + (undone ? `, ${undone} left to do` : '')
              }
              aria-pressed={side === 'tasks'}
              title="Checklist"
              onClick={() => openSide('tasks')}
            >
              <ListChecks />
              {undone > 0 && <i className="count">{undone}</i>}
            </button>
            <button
              className="round not-phone"
              aria-label="Memories"
              aria-pressed={side === 'notes'}
              title="Memories"
              onClick={() => openSide('notes')}
            >
              <BookOpen />
            </button>
            <button
              className={'round' + (whole ? '' : ' not-phone')}
              aria-label="Trip details"
              title="Trip details"
              onClick={() => {
                setPlaying(false)
                edit()
              }}
            >
              <PenLine />
            </button>
            <button
              className="zoom"
              onClick={() => {
                setPlaying(false)
                setPicked('')
                setGapAfter('')
                setWhole(!whole)
              }}
            >
              {whole ? <ZoomIn /> : <ZoomOut />}
              {whole ? 'One day' : 'Whole trip'}
            </button>
            <button className="add" onClick={() => setAdding(!adding)}>
              <Plus />
              <span>Add</span>
            </button>
          </div>
        </div>
        {adding && (
          <AddPlace
            centre={centre}
            choices={guide(trip)}
            saved={saved}
            planned={trip.activities}
            kept={kept}
            toggle={toggleKept}
            day={formatDate(days[active])}
            close={() => setAdding(false)}
            add={(p) => {
              setWhole(false)
              insert(p, firstRoom(line, p))
            }}
          />
        )}
        {narrow && !whole ? (
          <div
            className="vertical"
            ref={scroller}
            onScroll={(e) => {
              if (!playing)
                setT(clamp(A0 + e.currentTarget.scrollTop / PX, A0, A1))
            }}
          >
            <i className="sun" />
            <div className="tall" style={{ height: (A1 - A0) * PX }}>
              <div className="sky" />
              {hours.map((h) => (
                <time key={h} style={{ top: (h - A0) * PX }}>
                  {hhmm(h)}
                </time>
              ))}
              <div className="lane">
                {row(line, true)}
                {!line.length && empty({ top: 150 * PX, height: 240 * PX })}
              </div>
            </div>
          </div>
        ) : (
          <div className="rows">
            <div className="ruler">
              <span className="label" />
              <div className="track">
                {hours.map((h) => (
                  <time
                    key={h}
                    className={h >= 1170 ? 'dark' : ''}
                    style={{ left: pct(h) }}
                  >
                    {Math.floor(h / 60)}
                  </time>
                ))}
                {!whole && (
                  <input
                    type="range"
                    aria-label="Time of day"
                    aria-valuetext={`${hhmm(t)}. ${now.line}`}
                    min={A0}
                    max={A1}
                    step={1}
                    value={Math.round(t)}
                    onChange={(e) => travelTo(+e.target.value)}
                  />
                )}
              </div>
            </div>
            {days.map((d, i) => (
              <div
                key={d}
                data-day={d}
                inert={!whole && i !== active}
                className={
                  'row' +
                  (i === active ? ' active' : '') +
                  (drag?.date === d ? ' target' : '')
                }
              >
                <button
                  className="label"
                  onClick={() => {
                    if (whole) openDay(i)
                    setWhole(!whole)
                  }}
                >
                  <strong>
                    {formatDate(d, { weekday: 'short', day: 'numeric' })}
                  </strong>
                  <span>
                    {trip.id === 'singapore'
                      ? dayTitle(trip, i)
                      : `Day ${i + 1}`}
                  </span>
                </button>
                <div className="track">
                  {row(lines[i], false, whole)}
                  {!whole && i === active && !line.length && empty()}
                  {!whole && i === active && (
                    <div className="playhead" style={{ left: pct(t) }} />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <p className="said" role="status" key={past.length + said}>
        {said}
      </p>
    </div>
  )
}

function AddPlace({
  centre,
  choices,
  saved,
  planned,
  kept,
  toggle,
  day,
  add,
  close,
}: {
  /** Results near here come first. */
  centre?: Point
  choices: Place[]
  saved: Place[]
  planned: Place[]
  kept: (p: Place) => boolean
  toggle: (p: Place) => void
  day: string
  add: (p: Place) => void
  close: () => void
}) {
  const [q, setQ] = useState('')
  const [mine, setMine] = useState(false)
  const only = mine && saved.length > 0
  const found = (only ? saved : choices)
    .filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, only ? 300 : 6)
  const [results, setResults] = useState<Place[]>([])
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const query = q.trim()
  useEffect(() => {
    setResults([])
    if (only || query.length < 3) return setState('idle')
    setState('busy')
    const search = new AbortController()
    // Wait for a pause in typing rather than asking about every letter.
    const timer = setTimeout(() => {
      searchPlaces(query, centre, search.signal)
        .then((next) => {
          if (search.signal.aborted) return
          setResults(next)
          setState('done')
        })
        .catch(() => {
          if (!search.signal.aborted) setState('failed')
        })
    }, 350)
    return () => {
      clearTimeout(timer)
      search.abort()
    }
  }, [query, only, centre?.[0], centre?.[1]])
  const more = results.filter(
    (r) => !found.some((p) => fold(p.title) === fold(r.title)),
  )
  // Enter takes the top of the list, unless the search only found something
  // loosely related to what was typed.
  function enter() {
    const words = fold(query).split(/\s+/)
    const close = more.find((p) => {
      const text = fold(p.title + ' ' + p.location)
      return words.every((w) => text.includes(w))
    })
    add(found[0] ?? close ?? own())
  }
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    if (entered && state !== 'busy') enter()
  }, [entered, state])
  const own = (): Place => ({
    id: '',
    title: q.trim(),
    location: '',
    kind: 'Sight',
    duration: 60,
    lat: null,
    lng: null,
    notes: '',
    image: '',
  })
  return (
    <form
      className="finder"
      onSubmit={(e) => {
        e.preventDefault()
        if (!query) return
        if (found.length || state !== 'busy') enter()
        else setEntered(true)
      }}
    >
      <div>
        <input
          autoFocus
          value={q}
          maxLength={200}
          onChange={(e) => {
            setQ(e.target.value)
            setEntered(false)
          }}
          aria-label={'Add a place to ' + day}
          placeholder={'Add a place to ' + day}
        />
        <button type="button" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {saved.length > 0 && (
        <p className="tabs">
          <button
            type="button"
            aria-pressed={!only}
            onClick={() => setMine(false)}
          >
            Ideas
          </button>
          <button
            type="button"
            aria-pressed={only}
            onClick={() => setMine(true)}
          >
            Saved ({saved.length})
          </button>
        </p>
      )}
      <ul>
        {[...found, ...more].map((p) => (
          <li key={p.id} className="pair">
            <button type="button" onClick={() => add(p)}>
              <i className={'stamp kind-' + p.kind}>
                <Scene place={p} />
              </i>
              <span>
                <strong>{p.title}</strong>
                {planned.some((a) => samePlace(a, p))
                  ? 'Already in your trip'
                  : p.id.startsWith('osm-') && p.location
                    ? p.location
                    : 'Usually ' + span(p.duration)}
              </span>
            </button>
            <Keep title={p.title} kept={kept(p)} toggle={() => toggle(p)} />
          </li>
        ))}
        {q.trim() && (
          <li>
            <button type="button" onClick={() => add(own())}>
              <Plus />
              <span>
                <strong>Add “{q.trim()}”</strong>
                One hour, no map pin yet
              </span>
            </button>
          </li>
        )}
      </ul>
      {state !== 'idle' && (
        <p className="source" role="status">
          {state === 'busy' ? (
            'Searching…'
          ) : state === 'failed' ? (
            'Search isn’t available right now. You can still add it by name.'
          ) : results.length ? (
            <>
              Places from{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap
              </a>
            </>
          ) : found.length ? (
            ''
          ) : (
            'Nothing found nearby. Check the spelling, or add it by name.'
          )}
        </p>
      )}
    </form>
  )
}

function App({ workspace }: { workspace: Workspace }) {
  const { trips, add, keep, saving } = useSavedTrips(workspace)
  const [route, setRoute] = useState(location.hash.slice(1))
  // The details page returns to wherever it was opened from.
  const origin = useRef('')
  useEffect(() => {
    const change = () => {
      setRoute(location.hash.slice(1))
      scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const go = (to: string) => {
    location.hash = to
  }
  const edit = (t: Trip) => {
    origin.current = route
    go('trip/' + t.id + '/details')
  }
  const trip = trips.find(
    (t) =>
      route === 'trip/' + t.id ||
      route === 'trip/' + t.id + '/details' ||
      route === 'trip/' + t.id + '/copy',
  )
  const start = (t: Trip) => {
    const problem = add(t)
    if (!problem) go('trip/' + t.id)
    return problem
  }
  if (trip && route.endsWith('/copy'))
    return (
      <TripPage
        key={route}
        trip={trip}
        copy
        back={() => go('trip/' + trip.id + '/details')}
        save={start}
      />
    )
  if (trip)
    return (
      <Planner
        key={trip.id}
        initial={trip}
        home={() => go('trips')}
        keep={keep}
        saving={saving}
        editing={route.endsWith('/details')}
        edit={() => edit(trip)}
        duplicate={() => go('trip/' + trip.id + '/copy')}
        done={(next) => {
          const archived = Boolean(next && next.archived !== trip.archived)
          go(
            archived || origin.current === 'trips' || !origin.current
              ? 'trips'
              : 'trip/' + trip.id,
          )
        }}
      />
    )
  if (route === 'new')
    return (
      <TripPage
        back={() => go('trips')}
        save={start}
      />
    )
  return (
    <Trips
      trips={trips}
      saving={saving}
      open={(t) => go('trip/' + t.id)}
      edit={edit}
      restore={(t) => keep({ ...t, archived: false })}
      create={() => go('new')}
      add={start}
    />
  )
}

const root = createRoot(document.getElementById('root')!)
loadTrips()
  .then((workspace) => root.render(<App workspace={workspace} />))
  // Never stand in a sample here: saving it could hide the real trips.
  .catch(() =>
    root.render(
      <main className="trips">
        <div className="top">
          <h1>We couldn’t load your trips</h1>
          <button className="add" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
        <p>Nothing has been changed. Check your connection, then try again.</p>
      </main>,
    ),
  )

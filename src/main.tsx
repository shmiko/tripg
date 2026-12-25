import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  House,
  Bookmark,
  Footprints,
  Compass,
  Route,
  BookOpen,
  Users,
  CalendarDays,
  List,
  Map as MapIcon,
  MapPin,
  ChevronRight,
  ChevronDown,
  Plus,
  Sparkles,
  Search,
  X,
  Share2,
  Navigation,
  Download,
  Pencil,
  ArrowRight,
  Menu,
  UserRound,
  Images,
} from 'lucide-react'
import { TripMap } from './Map'
import { Days, Timeline, Schedule } from './Schedule'
import { TripForm, StopForm } from './Forms'
import {
  dates,
  formatDate,
  range,
  clock,
  photo,
  directions,
  ordered,
  download,
} from './helpers'
import { loadTrips, saveTrips, type Workspace } from './storage'
import { Account } from './Account'
import { Dashboard, CopyForm, ImportForm, todayLocal } from './Dashboard'
import { CalendarActions } from './CalendarActions'
import { Explore } from './Explore'
import { asPlace, samePlace } from './helpers'
import { Journey, useLegs } from './Journey'
import { summary } from './routes'
import './travel.css'
import { singapore } from './demo'
import type { Activity, Trip, Place } from './types'
import '@fontsource-variable/dm-sans'
import '@fontsource/lora/latin-600.css'
import './style.css'

const nav = [
  ['Home', House],
  ['Explore', Compass],
  ['Planner', CalendarDays],
  ['Journey', Route],
  ['Together', Users],
  ['Memories', BookOpen],
] as const
const views = [
  ['Calendar', CalendarDays],
  ['Map', MapIcon],
  ['Itinerary', List],
] as const
type View = (typeof views)[number][0]
type Modal =
  | 'Account'
  | 'Duplicate trip'
  | 'Import trip'
  | 'Explore'
  | 'Saved places'
  | 'Add to calendar'
  | 'Journey'
  | 'Together'
  | 'Memories'
  | 'New trip'
  | 'Edit trip'
  | 'Search'
  | 'Add stop'
  | 'Edit stop'
  | 'Place'
  | 'Menu'
  | 'Trip details'
const sights = [
  'gardens',
  'marina',
  'beach',
  'mandai',
  'little',
  'universal',
  'merlion',
  'flyer',
  'chinatown',
  'jewel',
].map((img) => singapore.activities.find((a) => a.image === img)!)
function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <section>
        <div className="row dialog-title">
          <h2>{title}</h2>
          <button title="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}

function lastView(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function Planner({ workspace }: { workspace: Workspace }) {
  const { trips: initial, user, scope, recovery } = workspace
  const revision = useRef(workspace.revision)
  // Guest and account collections can both contain the same sample trip.
  const viewPrefix = user ? 'signed-in-' : ''
  const [home, setHome] = useState(location.hash === '#home')
  const [target, setTarget] = useState<Trip>()
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === 'calmapit-session') location.reload()
    }
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    const navigate = () => {
      setHome(location.hash === '#home')
      setModal(null)
      setExpanded(false)
    }
    window.addEventListener('storage', changed)
    window.addEventListener('pageshow', restored)
    window.addEventListener('hashchange', navigate)
    return () => {
      window.removeEventListener('storage', changed)
      window.removeEventListener('pageshow', restored)
      window.removeEventListener('hashchange', navigate)
    }
  }, [])
  function screen(dashboard: boolean) {
    if (home !== dashboard) {
      history.pushState(
        null,
        '',
        dashboard ? '#home' : location.pathname + location.search,
      )
      setHome(dashboard)
    }
    setExpanded(false)
    setModal(null)
  }
  const [trips, setTrips] = useState(initial)
  const [trip, setTrip] = useState(
    () =>
      initial.find((t) => t.id === lastView(viewPrefix + 'trip')) ??
      initial.find((t) => !t.archived) ??
      initial[0],
  )
  const [date, setDate] = useState(
    () =>
      dates(trip).find((d) => d === lastView(viewPrefix + 'date')) ||
      (trip.id === 'singapore' && dates(trip)[3]) ||
      trip.start,
  )
  const [selected, setSelected] = useState('')
  const [view, setView] = useState<View>(() =>
    matchMedia('(max-width:760px)').matches ? 'Itinerary' : 'Map',
  )
  const [expanded, setExpanded] = useState(false)
  const [modal, setModal] = useState<Modal | null>(null)
  const [draft, setDraft] = useState<Activity>()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const list = useMemo(() => ordered(trip.activities), [trip])
  const stops = useMemo(() => list.filter((a) => a.date === date), [list, date])
  const legs = useLegs(stops)
  const isSG = trip.destination.toLowerCase().includes('singapore')
  const gallery = isSG ? sights : list.filter((a) => a.image)
  const picked = stops.find((a) => a.id === selected)
  useEffect(() => {
    try {
      localStorage.setItem(viewPrefix + 'trip', trip.id)
      localStorage.setItem(viewPrefix + 'date', date)
    } catch {
      /* Remembering the current view is optional. */
    }
  }, [trip, date, viewPrefix])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !modal) setExpanded(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [modal])
  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => setNotice(''), 2500)
    return () => clearTimeout(timeout)
  }, [notice])
  function open(m: Modal | 'Home' | null, subject?: Trip) {
    if (!busy) {
      setError('')
      setQuery('')
      setTarget(subject)
      if (m === 'Home') {
        screen(true)
        return
      }
      setModal(m)
    }
  }
  function setDay(d: string) {
    setDate(d)
    setSelected('')
  }
  function go(t: Trip, d = t.start) {
    screen(false)
    setTrip(t)
    setDay(d)
    setExpanded(false)
    setModal(null)
    setView(matchMedia('(max-width:760px)').matches ? 'Itinerary' : 'Map')
  }
  async function persist(
    t: Trip,
    d: string,
    selectId = '',
    msg = 'Changes saved',
    stayHome = false,
    keepDialog = false,
  ) {
    if (busy) return false
    const next = trips.some((x) => x.id === t.id)
      ? trips.map((x) => (x.id === t.id ? t : x))
      : [t, ...trips]
    setBusy(true)
    setError('')
    try {
      revision.current = await saveTrips(next, revision.current, scope)
      setTrips(next)
      if (keepDialog) {
        setTrip(t)
      } else if (stayHome) {
        if (t.id === trip.id) {
          setTrip(t)
          if (!dates(t).includes(date)) setDay(t.start)
        }
        setModal(null)
      } else if (t.id !== trip.id) go(t, d)
      else {
        setTrip(t)
        setDate(d)
        setSelected(selectId)
        setModal(null)
      }
      setNotice(msg)
      return true
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Unable to save. Please try again.',
      )
      return false
    } finally {
      setBusy(false)
    }
  }
  function togglePlace(place: Place) {
    const saved = trip.savedPlaces ?? []
    const existing = saved.some((f) => samePlace(f, place))
    if (!existing && saved.length >= 300) {
      setError('You can save up to 300 places per trip.')
      return
    }
    const savedPlaces = existing
      ? saved.filter((f) => !samePlace(f, place))
      : [place, ...saved]
    persist({ ...trip, savedPlaces }, date, selected, '', false, true)
  }
  function saveStop(a: Activity) {
    persist(
      {
        ...trip,
        activities: [...trip.activities.filter((x) => x.id !== a.id), a],
      },
      a.date,
      a.id,
      'Stop saved',
    )
  }
  function add(
    d: string,
    lat: number | null = null,
    lng: number | null = null,
    place?: Place,
  ) {
    setDraft({
      title: '',
      notes: '',
      location: '',
      kind: 'Sight',
      lat,
      lng,
      image: '',
      duration: 60,
      ...place,
      id: '',
      date: d,
      time: '12:00',
    })
    open('Add stop')
  }
  function edit(a: Activity) {
    setDraft(a)
    open('Edit stop')
  }
  function detail(a: Activity) {
    setDraft(list.find((item) => item.id === a.id) ?? a)
    open('Place')
  }
  function select(a: Activity) {
    if (
      a.id === selected ||
      a.lat === null ||
      (matchMedia('(max-width:760px)').matches && view === 'Itinerary')
    ) {
      detail(a)
      return
    }
    setDate(a.date)
    setSelected(a.id)
  }
  function viewStop(a: Activity) {
    screen(false)
    open(null)
    setDate(a.date)
    setSelected(a.id)
    setView(a.lat === null ? 'Itinerary' : 'Map')
  }
  const schedule = {
    trip,
    date,
    selected,
    select,
    edit,
    add,
    setDay,
    move: (a: Activity, d: string) => {
      if (a.date !== d) saveStop({ ...a, date: d })
    },
  }
  const navigation = (
    <nav>
      {nav.map(([name, Icon]) => (
        <button
          key={name}
          className={name === (home ? 'Home' : 'Planner') ? 'active' : ''}
          onClick={() => {
            if (name === 'Planner') {
              screen(false)
              setView(
                matchMedia('(max-width:760px)').matches ? 'Itinerary' : 'Map',
              )
              setExpanded(false)
            } else open(name)
          }}
        >
          <Icon />
          {name}
        </button>
      ))}
      <button onClick={() => location.assign('./')}>
        <Sparkles />
        New design
      </button>
    </nav>
  )
  const tabs = (
    <div className="tabs">
      {views.map(([name, Icon]) => (
        <button
          key={name}
          aria-pressed={view === name}
          onClick={() => {
            setView(name)
            setExpanded(false)
          }}
        >
          <Icon />
          {name}
        </button>
      ))}
    </div>
  )
  const search = (
    <label className="searchbox">
      <Search />
      <input
        type="search"
        aria-label="Search places"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={
          modal === 'Explore' ? 'Find a place…' : 'Search this trip…'
        }
      />
    </label>
  )
  const matches = (data: Activity[]) =>
    data.filter((a) =>
      (a.title + ' ' + a.location + ' ' + a.kind)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
  function results(data: Activity[]) {
    return (
      <div className="results">
        {matches(data).map((a) => (
          <button key={a.id} onClick={() => viewStop(a)}>
            {a.image ? <img alt="" src={photo(a.image)} /> : <MapPin />}
            <span>
              <strong>{a.title}</strong>
              <small>{formatDate(a.date) + ' · ' + clock(a.time)}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
        {!matches(data).length && <p>No matching stops.</p>}
      </div>
    )
  }
  const heading =
    modal === 'Account'
      ? 'Your account'
      : modal === 'Search'
        ? 'Search itinerary'
        : modal === 'Explore'
          ? 'Explore'
          : modal === 'Place'
            ? draft?.title
            : modal === 'Together'
              ? 'Share itinerary'
              : modal === 'Journey'
                ? 'Journey · ' + formatDate(date)
                : modal
  const existing = draft && list.find((a) => a.id === draft.id)
  const kept =
    draft && (trip.savedPlaces ?? []).some((f) => samePlace(f, draft))
  return (
    <div className={'app ' + (expanded ? 'expanded' : '')}>
      <aside>
        <button className="brand" onClick={() => open('Home')}>
          <img src={photo('logo')} alt="" />
          CALMAPIT
        </button>
        {navigation}
        {!home && (
          <div className="aside-extra">
            <button onClick={() => open('New trip')}>
              <Plus />
              New trip
            </button>
            <button title="Saved places" onClick={() => open('Saved places')}>
              <Bookmark />
              Saved
              {trip.savedPlaces?.length
                ? ' (' + trip.savedPlaces.length + ')'
                : ''}
            </button>
            <button
              aria-label="Account"
              title="Account"
              onClick={() => open('Account')}
            >
              <UserRound />
              <span className="user-title">{user?.username || 'Account'}</span>
            </button>
          </div>
        )}
        <div className="art" />
      </aside>
      {home ? (
        <Dashboard
          trips={trips}
          user={user}
          busy={busy}
          show={open}
          visit={(t) =>
            go(
              t,
              t.id === trip.id
                ? date
                : dates(t).includes(todayLocal())
                  ? todayLocal()
                  : t.start,
            )
          }
          edit={(t) => open('Edit trip', t)}
          copy={(t) => open('Duplicate trip', t)}
          change={(t) => persist(t, t.start, '', '', true)}
        />
      ) : (
        <main>
          <header className={isSG ? 'sg' : ''}>
            <button
              className="mobile menu"
              title="Menu"
              onClick={() => open('Menu')}
            >
              <Menu />
            </button>
            <div className="trip-head">
              <button
                className="title"
                title="Switch trip"
                onClick={() => open('Home')}
              >
                <h1>{trip.title}</h1>
                <ChevronDown />
              </button>
              <div className="meta">
                <button onClick={() => open('Edit trip')}>
                  <CalendarDays />
                  {range(trip)}
                </button>
                <button onClick={() => open('Edit trip')}>
                  <Users />
                  {trip.travellers}{' '}
                  {trip.travellers === 1 ? 'traveller' : 'travellers'}
                </button>
              </div>
            </div>
            <div className="tools">
              <button title="Search itinerary" onClick={() => open('Search')}>
                <Search />
              </button>
              <button title="Share itinerary" onClick={() => open('Together')}>
                <Share2 />
              </button>
              <button
                className="avatar"
                title="Trip details"
                onClick={() => open('Trip details')}
              >
                <img src={photo('sunset')} alt="Trip details" />
                <ChevronDown />
              </button>
            </div>
          </header>
          <div className={'workspace view-' + view}>
            <div className="mobile mob-tabs">{tabs}</div>
            <Timeline {...schedule} stops={stops} />
            <div className="right">
              <div className="panel workview">
                <div className="toolbar">{tabs}</div>
                <div className="mobile mob-days">
                  <Days {...schedule} />
                </div>
                {view === 'Map' ? (
                  <div className="mapwrap">
                    <TripMap
                      legs={legs}
                      key={trip.id}
                      destination={trip.destination}
                      stops={stops}
                      selected={selected}
                      choose={(id) => {
                        const a = stops.find((a) => a.id === id)
                        if (a) select(a)
                      }}
                      add={(lat, lng) => add(date, lat, lng)}
                      expanded={expanded}
                      expand={() => setExpanded(!expanded)}
                      singapore={isSG}
                    />
                    {!picked && legs.length > 0 && (
                      <button
                        className="map-summary"
                        onClick={() => open('Journey')}
                        title="Day route and directions"
                      >
                        {legs.every((leg) => leg.minutes !== null) ? (
                          <Footprints />
                        ) : (
                          <Route />
                        )}
                        {summary(legs)}
                        <ChevronRight />
                      </button>
                    )}
                    {picked && (
                      <button
                        className="preview-stop"
                        onClick={() => detail(picked)}
                      >
                        {picked.image && (
                          <img src={photo(picked.image)} alt="" />
                        )}
                        <span>
                          <strong>{picked.title}</strong>
                          <small>{clock(picked.time)} · View details</small>
                        </span>
                        <ChevronRight />
                      </button>
                    )}
                  </div>
                ) : (
                  <Schedule {...schedule} monthView={view === 'Calendar'} />
                )}
              </div>
              {gallery.length > 0 && (
                <section className="gallery">
                  <div className="row">
                    <h3>{isSG ? 'Singapore highlights' : 'Trip highlights'}</h3>
                    <button onClick={() => open(isSG ? 'Explore' : 'Memories')}>
                      View all <ArrowRight />
                    </button>
                  </div>
                  <div className="photos">
                    {gallery.slice(0, 5).map((a) => (
                      <button
                        key={a.id}
                        onClick={() => detail(a)}
                        title={a.title}
                      >
                        <img
                          src={photo(a.image === 'marina' ? 'hotel' : a.image)}
                          alt={a.title}
                        />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        </main>
      )}
      {modal && (
        <Dialog key={modal} title={heading || ''} close={() => open(null)}>
          <fieldset disabled={busy}>
            {modal === 'Menu' && (
              <>
                {navigation}
                <button
                  className="menu-account"
                  onClick={() => open('Saved places')}
                >
                  <Bookmark />
                  Saved places
                </button>
                <button
                  className="menu-account"
                  onClick={() => open('Account')}
                >
                  <UserRound />
                  Account
                </button>
                <div className="actions">
                  <button onClick={() => open('Trip details')}>
                    Trip details
                  </button>
                  <button className="primary" onClick={() => open('New trip')}>
                    <Plus />
                    New trip
                  </button>
                </div>
              </>
            )}
            {modal === 'Account' && <Account user={user} scope={scope} recovery={Boolean(recovery)} />}
            {modal === 'Duplicate trip' && target && (
              <CopyForm
                trip={target}
                save={(t) => persist(t, t.start, '', 'Trip duplicated')}
              />
            )}
            {modal === 'Import trip' && (
              <ImportForm
                save={(t) => persist(t, t.start, '', 'Trip imported')}
              />
            )}
            {modal === 'Trip details' && (
              <>
                <h3>{trip.title}</h3>
                <p>
                  {trip.destination} · {dates(trip).length} days · {list.length}{' '}
                  stops
                </p>
                <p>
                  {user
                    ? 'Saved to your account on this server. Keep a copy of important plans.'
                    : 'Guest trips are linked to this browser. Create an account to open them on another device, or save a copy before clearing cookies.'}
                </p>
                <div className="actions">
                  <button onClick={() => open('Edit trip')}>
                    <Pencil />
                    Edit trip
                  </button>
                  <button
                    className="primary"
                    onClick={() =>
                      download(
                        trip.title + '.json',
                        JSON.stringify(trip, null, 2),
                        'application/json',
                      )
                    }
                  >
                    <Download /> Save a copy
                  </button>
                </div>
              </>
            )}
            {(modal === 'New trip' || modal === 'Edit trip') && (
              <TripForm
                trip={modal === 'Edit trip' ? (target ?? trip) : undefined}
                save={(t) =>
                  persist(
                    t,
                    t.id === trip.id && dates(t).includes(date)
                      ? date
                      : t.start,
                    '',
                    'Trip saved',
                    home && modal === 'Edit trip',
                  )
                }
              />
            )}
            {(modal === 'Add stop' || modal === 'Edit stop') && draft && (
              <StopForm
                trip={trip}
                initial={draft}
                save={saveStop}
                remove={
                  draft.id
                    ? () =>
                        persist(
                          {
                            ...trip,
                            activities: trip.activities.filter(
                              (a) => a.id !== draft.id,
                            ),
                          },
                          draft.date,
                          '',
                          'Stop removed',
                        )
                    : undefined
                }
              />
            )}
            {modal === 'Search' && (
              <>
                {search}
                {results(list)}
              </>
            )}
            {(modal === 'Explore' || modal === 'Saved places') && (
              <Explore
                initialSaved={modal === 'Saved places'}
                trip={trip}
                save={togglePlace}
                add={(p) => {
                  if (home) screen(false)
                  add(date, null, null, p)
                }}
              />
            )}
            {modal === 'Place' && draft && (
              <>
                {draft.image && (
                  <img
                    className="place-photo"
                    alt=""
                    src={photo(draft.image)}
                  />
                )}
                <p>
                  {draft.location}{' '}
                  {existing &&
                    ' · ' + formatDate(draft.date) + ' · ' + clock(draft.time)}
                </p>
                <p className="notes">{draft.notes}</p>
                <div className="place-links">
                  <button
                    aria-pressed={!!kept}
                    onClick={() => togglePlace(asPlace(draft))}
                  >
                    <Bookmark />
                    {kept ? 'Saved' : 'Save place'}
                  </button>
                  {existing && (
                    <button onClick={() => open('Add to calendar')}>
                      <CalendarDays /> Add to calendar
                    </button>
                  )}
                </div>
                <div className="actions">
                  <a href={directions(draft)} target="_blank" rel="noreferrer">
                    <Navigation /> Directions
                  </a>
                  {existing && (
                    <button onClick={() => edit(draft)}>
                      <Pencil /> Edit
                    </button>
                  )}
                  {existing && draft.lat !== null ? (
                    <button className="primary" onClick={() => viewStop(draft)}>
                      View on map
                    </button>
                  ) : (
                    !existing && (
                      <button
                        className="primary"
                        onClick={() => add(date, null, null, draft)}
                      >
                        <Plus /> Add stop
                      </button>
                    )
                  )}
                </div>
                {existing && existing.date !== date && (
                  <button
                    className="workspace-download"
                    onClick={() => add(date, null, null, draft)}
                  >
                    <Plus /> Add another visit on {formatDate(date)}
                  </button>
                )}
              </>
            )}
            {modal === 'Journey' && (
              <Journey
                stops={stops}
                legs={legs}
                detail={detail}
                add={() => {
                  if (home) screen(false)
                  add(date)
                }}
              />
            )}
            {(modal === 'Together' || modal === 'Add to calendar') && (
              <CalendarActions
                trip={trip}
                initial={modal === 'Add to calendar' ? draft : picked}
              />
            )}
            {modal === 'Memories' && (
              <>
                <p>
                  <Images /> {trip.title} · Trip notes
                </p>
                {list
                  .filter((a) => a.notes)
                  .map((a) => (
                    <button
                      className="journal"
                      key={a.id}
                      onClick={() => detail(a)}
                    >
                      {a.image && <img src={photo(a.image)} alt="" />}
                      <span>
                        <small>{formatDate(a.date)}</small>
                        <strong>{a.title}</strong>
                        {a.notes}
                      </span>
                    </button>
                  ))}
                {!list.some((a) => a.notes) && (
                  <p>Add notes to your stops to see them here.</p>
                )}
              </>
            )}
          </fieldset>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {busy && <p role="status">Saving…</p>}
        </Dialog>
      )}
      {!modal && (notice || error) && (
        <button
          className="notice"
          role="status"
          onClick={() => {
            setNotice('')
            setError('')
          }}
        >
          {error || notice}
        </button>
      )}
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)
loadTrips()
  .then((initial) => root.render(<Planner workspace={initial} />))
  .catch(() =>
    root.render(
      <div className="load-error">
        <h2>We couldn’t load your trips.</h2>
        <button className="primary" onClick={() => location.reload()}>
          Try again
        </button>
      </div>,
    ),
  )

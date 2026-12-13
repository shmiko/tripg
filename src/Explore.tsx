import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  BedDouble,
  Bookmark,
  Check,
  Compass,
  Landmark,
  MapPin,
  Navigation,
  Plus,
  Search,
  Train,
  Utensils,
} from 'lucide-react'
import type { Activity, Place, Trip } from './types'
import { duration, photo } from './helpers'
import { singapore } from './demo'
import { places, searchCities } from './places'
import { mapsLink } from './routes'

export function asPlace(a: Activity): Place {
  const { date, time, ...place } = a
  return place
}
function key(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}
export function samePlace(a: Place, b: Place) {
  return (
    a.id === b.id ||
    (key(a.title) === key(b.title) &&
      (a.lat != null && a.lng != null
        ? a.lat === b.lat && a.lng === b.lng
        : key(a.location) === key(b.location)))
  )
}
const catalog = [
  ...places,
  ...singapore.activities.map((a) => ({
    ...asPlace(a),
    location: a.location + ', Singapore',
  })),
]
const mapSearch = (q: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q)
function pinURL(p: Place) {
  return mapSearch(
    p.lat !== null && p.lng !== null
      ? p.lat + ',' + p.lng
      : p.title + ', ' + p.location,
  )
}
type Props = {
  trip: Trip
  save: (p: Place) => void
  add: (p: Place) => void
  initialSaved: boolean
}
export function Explore({ trip, save, add, initialSaved }: Props) {
  const [saved, setSaved] = useState(initialSaved)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [expanded, setExpanded] = useState('')
  const [limit, setLimit] = useState(16)
  const [cities, setCities] = useState<Place[]>([])
  const [offline, setOffline] = useState(false)
  const [cityPending, setCityPending] = useState(false)
  const destination = key(trip.destination.split(',')[0])
  const q = key(query)
  const favourites = trip.savedPlaces ?? []
  const term = q || destination
  useEffect(() => {
    let active = true
    setCities([])
    setOffline(false)
    setCityPending(false)
    setLimit(16)
    setExpanded('')
    if (!saved && term.length >= 2 && !kind) {
      setCityPending(true)
      searchCities(term)
        .then((rows) => {
          if (active) setCities(rows)
        })
        .catch(() => {
          if (active) setOffline(true)
        })
        .finally(() => {
          if (active) setCityPending(false)
        })
    }
    return () => {
      active = false
    }
  }, [term, saved, kind])
  function match(p: Place) {
    const text = key(p.title + ' ' + p.location + ' ' + p.kind)
    return (
      q.split(/\s+/).every((w) => text.includes(w)) &&
      (!kind || kind === p.kind)
    )
  }
  const near = (p: Place) =>
    destination && key(p.location).includes(destination)
  const filtered = catalog.filter(match)
  const nearby = filtered.filter(near)
  const suggestions = filtered.filter((p) => !near(p))
  const results = saved
    ? favourites.filter(match)
    : q
      ? [...nearby, ...suggestions, ...cities]
      : [...nearby, ...cities, ...suggestions]
  const kinds = [
    ['', 'All'],
    ['Sight', 'Sights'],
    ['Food', 'Food'],
    ['Activity', 'Activities'],
    ['Stay', 'Stays'],
    ['Transport', 'Transport'],
  ]
  const switchTab = (val: boolean) => {
    setSaved(val)
    setQuery('')
    setKind('')
  }
  return (
    <div className="discovery">
      <p className="trip-context">
        <MapPin /> {trip.title}
      </p>
      <div className="explore-controls">
        <div className="route-modes">
          <button aria-pressed={!saved} onClick={() => switchTab(false)}>
            <Compass />
            Discover
          </button>
          <button aria-pressed={saved} onClick={() => switchTab(true)}>
            <Bookmark />
            Saved ({favourites.length})
          </button>
        </div>
        <label className="searchbox">
          <Search />
          <input
            type="search"
            placeholder="Find a city or attraction"
            value={query}
            maxLength={160}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search places"
          />
        </label>
      </div>
      <div className="category-rail">
        {kinds.map(([k, title]) => (
          <button
            key={title}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="catalog" key={String(saved) + q + kind}>
        {results.slice(0, limit).map((p) => {
          const kept = favourites.some((f) => samePlace(f, p))
          const planned = trip.activities.some((a) => samePlace(a, p))
          const Icon =
            p.kind === 'Stay'
              ? BedDouble
              : p.kind === 'Food'
                ? Utensils
                : p.kind === 'Transport'
                  ? Train
                  : Landmark
          return (
            <article key={p.id} className="catalog-item">
              <div>
                <button
                  className="place-title"
                  aria-expanded={expanded === p.id}
                  onClick={() => setExpanded(expanded === p.id ? '' : p.id)}
                >
                  {p.image ? (
                    <img alt="" src={photo(p.image)} />
                  ) : (
                    <span className="place-icon">
                      <Icon />
                    </span>
                  )}
                  <span>
                    <strong>{p.title}</strong>
                    <small>{p.location}</small>
                    {planned && (
                      <em>
                        <Check /> In itinerary
                      </em>
                    )}
                  </span>
                </button>
                <button
                  aria-label={(kept ? 'Unsave ' : 'Save ') + p.title}
                  aria-pressed={kept}
                  className="keep"
                  title={kept ? 'Remove from saved places' : 'Save place'}
                  onClick={() => save(p)}
                >
                  <Bookmark />
                </button>
                <button
                  aria-label={'Add ' + p.title + ' to itinerary'}
                  title="Add to itinerary"
                  className="add-place"
                  onClick={() => add(p)}
                >
                  <Plus />
                </button>
              </div>
              {expanded === p.id && (
                <div className="more-place">
                  <p>{p.notes}</p>
                  <div className="row">
                    <small>{duration(p.duration)}</small>
                    <a href={pinURL(p)} target="_blank" rel="noreferrer">
                      <MapPin />
                      View on map
                    </a>
                    <a href={mapsLink(p)} target="_blank" rel="noreferrer">
                      <Navigation />
                      Directions
                    </a>
                  </div>
                </div>
              )}
            </article>
          )
        })}
        {results.length > limit && (
          <button className="show-more" onClick={() => setLimit(limit + 16)}>
            Show more places
          </button>
        )}
        {!results.length && !cityPending && (
          <p>
            {saved && !q && !kind
              ? 'Bookmark a place in Discover to keep it with this trip.'
              : 'No matches. Try another name or category.'}
          </p>
        )}
        {offline && (
          <p role="alert">
            City search is unavailable. Please reload to try again.
          </p>
        )}
      </div>
      <div className="discovery-foot">
        <small>
          {saved
            ? 'Saved for this trip'
            : 'Local guide · Approximate locations'}
        </small>
        <a
          href={mapSearch(query.trim() || trip.destination)}
          target="_blank"
          rel="noreferrer"
        >
          Search Google Maps <ArrowUpRight />
        </a>
      </div>
    </div>
  )
}

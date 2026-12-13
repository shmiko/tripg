import { useState, type FormEvent } from 'react'
import { singapore } from './demo'
import type { Activity, Trip } from './types'

interface TripProps {
  trip?: Trip
  save: (trip: Trip) => void
}

export function TripForm({ trip, save }: TripProps) {
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const title = String(data.get('title')).trim()
    const destination = String(data.get('destination')).trim()
    const start = String(data.get('start'))
    const end = String(data.get('end'))
    if (!title || !destination)
      return setError('Enter a trip name and destination.')
    if (end < start)
      return setError('The end date must be on or after the start date.')
    if (Date.parse(end) - Date.parse(start) >= 90 * 86400000) {
      return setError(
        'Trips can last up to 90 days, including the start and end dates.',
      )
    }
    const activities = trip?.activities ?? []
    const outside = activities.find(
      (stop) => stop.date < start || stop.date > end,
    )
    if (outside)
      return setError(
        `Move “${outside.title}” into the new dates before changing the trip.`,
      )
    save({
      ...trip,
      id: trip?.id || crypto.randomUUID(),
      title,
      destination,
      start,
      end,
      travellers: Number(data.get('travellers')),
      activities,
    })
  }

  return (
    <form className="form" onSubmit={submit} onChange={() => setError('')}>
      <label>
        Trip name
        <input
          name="title"
          required
          maxLength={200}
          defaultValue={trip?.title}
          placeholder="Singapore Adventure"
        />
      </label>
      <label>
        Destination
        <input
          name="destination"
          required
          maxLength={200}
          defaultValue={trip?.destination}
          placeholder="Singapore"
        />
      </label>
      <div className="pair">
        <label>
          Start date
          <input
            name="start"
            type="date"
            required
            max="9999-12-31"
            defaultValue={trip?.start}
          />
        </label>
        <label>
          End date
          <input
            name="end"
            type="date"
            required
            max="9999-12-31"
            defaultValue={trip?.end}
          />
        </label>
      </div>
      <label>
        Travellers
        <input
          name="travellers"
          type="number"
          required
          min={1}
          max={99}
          defaultValue={trip?.travellers ?? 1}
        />
      </label>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <button className="primary" type="submit">
        {trip ? 'Save trip' : 'Create trip'}
      </button>
    </form>
  )
}

interface StopProps {
  trip: Trip
  initial: Activity
  save: (activity: Activity) => void
  remove?: () => void
}

const places = [...singapore.activities].sort((a, b) =>
  a.title.localeCompare(b.title, 'en'),
)
const kinds = ['Sight', 'Food', 'Stay', 'Transport', 'Activity']

export function StopForm({ trip, initial, save, remove }: StopProps) {
  const [stop, setStop] = useState(initial)
  const [latitude, setLatitude] = useState(String(initial.lat ?? ''))
  const [longitude, setLongitude] = useState(String(initial.lng ?? ''))
  const [error, setError] = useState('')

  function fillPlace(id: string) {
    const place = id.startsWith('saved:')
      ? trip.savedPlaces?.find((p) => p.id === id.slice(6))
      : places.find((item) => item.id === id)
    if (!place) return
    const { title, location, kind, image, lat, lng } = place
    setStop({ ...stop, title, location, kind, image, lat, lng })
    setLatitude(String(lat ?? ''))
    setLongitude(String(lng ?? ''))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const title = stop.title.trim()
    if (!title) return setError('Enter a stop name.')
    if (Boolean(latitude) !== Boolean(longitude)) {
      return setError(
        'Enter both latitude and longitude, or leave both blank to skip the pin.',
      )
    }
    if (!stop.id && trip.activities.length >= 1000)
      return setError('This trip has reached 1,000 stops.')
    save({
      ...stop,
      id: stop.id || crypto.randomUUID(),
      title,
      location: stop.location.trim(),
      date: String(data.get('date')),
      time: String(data.get('time')),
      duration: Number(data.get('duration')),
      notes: String(data.get('notes')).trim(),
      lat: latitude ? Number(latitude) : null,
      lng: longitude ? Number(longitude) : null,
    })
  }

  return (
    <form className="form" onSubmit={submit} onChange={() => setError('')}>
      {((trip.savedPlaces?.length ?? 0) > 0 ||
        trip.destination.toLowerCase().includes('singapore')) && (
        <label>
          {trip.savedPlaces?.length ? 'Choose a place' : 'Singapore places'}
          <select value="" onChange={(e) => fillPlace(e.target.value)}>
            <option value="">Choose a place to fill in details…</option>
            {!!trip.savedPlaces?.length && (
              <optgroup label="Saved places">
                {trip.savedPlaces.map((p) => (
                  <option key={p.id} value={'saved:' + p.id}>
                    {p.title}
                  </option>
                ))}
              </optgroup>
            )}
            {trip.destination.toLowerCase().includes('singapore') && (
              <optgroup label="Singapore places">
                {places.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      )}
      <label>
        Stop name
        <input
          name="title"
          required
          maxLength={200}
          value={stop.title}
          onChange={(e) => setStop({ ...stop, title: e.target.value })}
        />
      </label>
      <label>
        Location
        <input
          name="location"
          maxLength={300}
          value={stop.location}
          placeholder="Neighbourhood or address"
          onChange={(e) => setStop({ ...stop, location: e.target.value })}
        />
      </label>
      <div className="pair">
        <label>
          Date
          <input
            name="date"
            type="date"
            required
            min={trip.start}
            max={trip.end}
            defaultValue={stop.date}
          />
        </label>
        <label>
          Time
          <input name="time" type="time" required defaultValue={stop.time} />
        </label>
      </div>
      <div className="pair">
        <label>
          Duration (min)
          <input
            name="duration"
            type="number"
            required
            min={1}
            max={1440}
            defaultValue={stop.duration}
          />
        </label>
        <label>
          Type
          <select
            name="kind"
            value={stop.kind}
            onChange={(e) => setStop({ ...stop, kind: e.target.value })}
          >
            {kinds.map((kind) => (
              <option key={kind}>{kind}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Notes
        <textarea
          name="notes"
          rows={2}
          maxLength={5000}
          defaultValue={stop.notes}
        />
      </label>
      <details
        onInvalidCapture={(e) => {
          e.currentTarget.open = true
        }}
      >
        <summary>
          Map pin {latitude && longitude ? '· Coordinates set' : '(optional)'}
        </summary>
        <div className="pair">
          <label>
            Latitude
            <input
              name="lat"
              type="number"
              step="any"
              min={-90}
              max={90}
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
            />
          </label>
          <label>
            Longitude
            <input
              name="lng"
              type="number"
              step="any"
              min={-180}
              max={180}
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
            />
          </label>
        </div>
      </details>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className="actions">
        {remove && (
          <button
            type="button"
            className="danger"
            onClick={() => {
              if (window.confirm(`Remove “${initial.title}” from this trip?`))
                remove()
            }}
          >
            Remove stop
          </button>
        )}
        <button className="primary" type="submit">
          Save stop
        </button>
      </div>
    </form>
  )
}

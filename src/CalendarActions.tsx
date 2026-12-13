import { useMemo, useState } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import type { Trip, Activity } from './types'
import {
  calendarZones,
  googleCalendarUrl,
  makeICS,
  suggestedTimeZone,
} from './calendar'
import { clock, download, duration, formatDate, ordered } from './helpers'
import './calendar-actions.css'

export function CalendarActions({
  trip,
  initial,
}: {
  trip: Trip
  initial?: Activity
}) {
  const stops = useMemo(() => ordered(trip.activities), [trip.activities])
  const suggestion = suggestedTimeZone(trip.destination)
  const [zone, setZone] = useState('')
  const [stopId, setStopId] = useState(initial?.id)
  const [fileError, setFileError] = useState('')
  const selected = stops.find((stop) => stop.id === stopId) ?? stops[0]

  if (!selected)
    return <p>Add a stop to your itinerary before exporting a calendar.</p>

  let link = ''
  let linkError = ''
  try {
    link = googleCalendarUrl(selected, zone)
  } catch (error) {
    linkError =
      error instanceof Error
        ? error.message
        : 'Check the time zone for this stop.'
  }

  function save(stop?: Activity) {
    setFileError('')
    try {
      const target = stop
        ? { ...trip, title: stop.title, activities: [stop] }
        : trip
      download(
        target.title + '.ics',
        makeICS(target, zone),
        'text/calendar;charset=utf-8',
      )
    } catch (error) {
      setFileError(
        error instanceof Error
          ? error.message
          : 'Could not create the calendar file.',
      )
    }
  }

  return (
    <div className="calendar-actions">
      <div>
        <label htmlFor="calendar-zone">Time zone</label>
        <select
          id="calendar-zone"
          value={zone}
          onChange={(event) => {
            setZone(event.target.value)
            setFileError('')
          }}
        >
          <option value="">Local clock (no time zone)</option>
          {suggestion && (
            <option value={suggestion}>{suggestion} · Suggested</option>
          )}
          {calendarZones
            .filter((item) => item !== suggestion)
            .map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
        </select>
      </div>
      <small>
        {zone
          ? 'This zone applies to every exported stop. For trips across zones, export stops individually.'
          : 'Times follow the receiving calendar’s clock. Choose a zone to keep the destination time.'}
      </small>
      <div className="calendar-file">
        <h3>{trip.title}</h3>
        <p>
          {stops.length} {stops.length === 1 ? 'stop' : 'stops'} · Calendar
          files include notes, locations and map coordinates when available.
        </p>
        <button type="button" className="primary" onClick={() => save()}>
          <Download /> Download calendar (.ics)
        </button>
      </div>
      {fileError && (
        <p className="calendar-error" role="alert">
          {fileError}
        </p>
      )}
      <div>
        <label htmlFor="calendar-stop">Stop</label>
        <select
          id="calendar-stop"
          value={selected.id}
          onChange={(event) => {
            setStopId(event.target.value)
            setFileError('')
          }}
        >
          {stops.map((item) => (
            <option value={item.id} key={item.id}>
              {formatDate(item.date, { day: 'numeric', month: 'short' })} ·{' '}
              {clock(item.time)} · {item.title}
            </option>
          ))}
        </select>
      </div>
      <div className="calendar-preview" aria-live="polite">
        <strong>{selected.title}</strong>
        {selected.location && <span>{selected.location}</span>}
        <span>
          {formatDate(selected.date, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}{' '}
          · {clock(selected.time)} · {duration(selected.duration)}
        </span>
      </div>
      <p>
        Opening Google Calendar sends this stop’s title, location and times to
        Google. Notes and map coordinates stay out of the link. Review and save
        the event there.
      </p>
      {linkError && (
        <p className="calendar-error" role="alert">
          {linkError}
        </p>
      )}
      <div className="calendar-buttons">
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer">
            Open Google Calendar <ExternalLink />
          </a>
        )}
        <button
          type="button"
          disabled={!!linkError}
          onClick={() => save(selected)}
        >
          <Download /> Download stop (.ics)
        </button>
      </div>
    </div>
  )
}

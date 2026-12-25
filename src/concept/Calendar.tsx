import { useMemo, useState } from 'react'
import {
  calendarZones,
  googleCalendarUrl,
  makeICS,
  suggestedTimeZone,
} from '../calendar'
import { download } from '../helpers'
import type { Activity, Trip } from '../types'
import { cityOf, findCity } from './destinations'

/** Sends one stop, or the whole trip, to a calendar. */
export function CalendarExport({ trip, stop }: { trip: Trip; stop?: Activity }) {
  const home =
    findCity(trip.destination)?.zone ?? suggestedTimeZone(trip.destination)
  const [zone, setZone] = useState(home)
  const count = trip.activities.length
  // Some clock times are skipped when daylight saving starts.
  const { file, link, problem } = useMemo(() => {
    try {
      return {
        file: makeICS(
          stop ? { ...trip, title: stop.title, activities: [stop] } : trip,
          zone,
        ),
        link: stop && googleCalendarUrl(stop, zone),
        problem: '',
      }
    } catch (e) {
      return { file: '', link: '', problem: (e as Error).message }
    }
  }, [trip, stop, zone])

  return (
    <details
      className="calendar"
      onToggle={(e) => {
        if (e.currentTarget.open)
          e.currentTarget.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary>Add to calendar</summary>
      {!stop && !count ? (
        <p>Add a stop to the trip first.</p>
      ) : (
        <>
          <label>
            Time zone
            <select value={zone} onChange={(e) => setZone(e.target.value)}>
              <option value="">None</option>
              {home && <option value={home}>{home.replace(/_/g, ' ')}</option>}
              {calendarZones
                .filter((z) => z !== home)
                .map((z) => (
                  <option key={z} value={z}>
                    {z.replace(/_/g, ' ')}
                  </option>
                ))}
            </select>
          </label>
          <p>
            {!zone
              ? 'Times will follow whatever clock your calendar uses.'
              : zone === home
                ? `Times are local to ${cityOf(trip.destination)}, wherever you open your calendar.`
                : 'Every time is read as local to this zone.'}
          </p>
          {problem && (
            <p className="problem" role="alert">
              {problem}
            </p>
          )}
          <div className="send">
            {link && (
              <a href={link} target="_blank" rel="noopener noreferrer">
                Google Calendar
              </a>
            )}
            <button
              type="button"
              disabled={!file}
              onClick={() =>
                download(
                  (stop ?? trip).title + '.ics',
                  file,
                  'text/calendar;charset=utf-8',
                )
              }
            >
              Calendar file
            </button>
          </div>
          <p>
            {stop
              ? 'Google gets the name, address and time, but not your notes. The file has everything and suits Apple, Outlook and others.'
              : `One file with ${count === 1 ? 'your stop' : `all ${count} stops`} and your notes. Open it with Apple, Outlook or Google Calendar.`}
          </p>
        </>
      )}
    </details>
  )
}

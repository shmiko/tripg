import { useEffect, useMemo, useState } from 'react'
import {
  Footprints,
  MapPin,
  Navigation,
  ArrowUpRight,
  Plus,
  Clock3,
  Car,
  TrainFront,
} from 'lucide-react'
import type { Activity } from './types'
import { distance, mapsLink, summary, directLegs, type Leg } from './routes'
import { clock, photo } from './helpers'
import { walkRoute, graphUrl } from './walking'

export function useLegs(stops: Activity[]) {
  const direct = useMemo(() => directLegs(stops), [stops])
  const [result, setResult] = useState<{ base: Leg[]; legs: Leg[] }>()
  useEffect(() => {
    let active = true
    async function route() {
      const legs = [...direct]
      // Bound graph work on long user-entered days and cancel when the day changes.
      for (let i = 0; i < Math.min(legs.length, 30) && active; i++) {
        const { points } = legs[i]
        if (!points.length) continue
        const walk = await walkRoute(points[0], points[1]).catch(() => null)
        if (walk) legs[i] = { ...legs[i], ...walk }
      }
      if (active) setResult({ base: direct, legs })
    }
    if (direct.length) void route()
    return () => {
      active = false
    }
  }, [direct])
  return result?.base === direct ? result.legs : direct
}

const modes = [
  ['walking', 'Walk', Footprints],
  ['driving', 'Drive', Car],
  ['transit', 'Transit', TrainFront],
] as const
export function Journey({
  stops,
  legs,
  detail,
  add,
}: {
  stops: Activity[]
  legs: Leg[]
  detail: (a: Activity) => void
  add: () => void
}) {
  const [mode, setMode] = useState('walking')
  return (
    <div className="day-route">
      {stops.length > 0 && (
        <>
          <div className="route-modes" aria-label="Google Maps travel mode">
            {modes.map(([v, label, Icon]) => (
              <button
                key={v}
                aria-pressed={mode === v}
                onClick={() => setMode(v)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>
          <p className="route-help">
            {mode === 'walking'
              ? 'Walking times are estimates. Dashed lines show direct distances.'
              : 'Open each leg in Google Maps for current routes and travel times.'}
          </p>
          {legs.length > 0 && mode === 'walking' && (
            <strong className="walk-summary">
              <Footprints />
              {summary(legs)}
            </strong>
          )}
        </>
      )}
      {stops.map((a, i) => {
        const leg = legs[i]
        const walking = mode === 'walking' && leg?.minutes != null
        return (
          <div key={a.id}>
            <div className="route-stop">
              <button onClick={() => detail(a)}>
                {a.image ? <img src={photo(a.image)} alt="" /> : <MapPin />}
                <span>
                  <small>{clock(a.time)}</small>
                  <strong>{a.title}</strong>
                </span>
              </button>
              <a
                href={mapsLink(a, undefined, mode)}
                title={'Directions to ' + a.title}
                target="_blank"
                rel="noreferrer"
              >
                <Navigation />
              </a>
            </div>
            {leg && (
              <div className="route-link">
                <div>
                  <span>
                    {walking
                      ? '~' + leg.minutes + ' min · ' + distance(leg.metres!)
                      : leg.metres === null
                        ? 'Address only'
                        : distance(directLegs([a, leg.to])[0].metres!) +
                          ' direct'}
                  </span>
                  {leg.gap < 0 ? (
                    <small>Stops overlap by {-leg.gap} min</small>
                  ) : walking && leg.gap < leg.minutes! ? (
                    <small>Allow ~{leg.minutes! - leg.gap} min more</small>
                  ) : (
                    <em>
                      <Clock3 />
                      {leg.gap} min available
                    </em>
                  )}
                </div>
                <a
                  href={mapsLink(a, leg.to, mode)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={
                    'Open ' +
                    mode +
                    ' directions from ' +
                    a.title +
                    ' to ' +
                    leg.to.title +
                    ' in Google Maps'
                  }
                >
                  Google Maps
                  <ArrowUpRight />
                </a>
              </div>
            )}
          </div>
        )
      })}
      {!stops.length && <p>No stops planned for this day.</p>}
      <button className="primary" onClick={add}>
        <Plus /> Add stop
      </button>
      {mode === 'walking' && legs.some((leg) => leg.minutes !== null) && (
        <p className="route-help">
          <a href={graphUrl} download="singapore-walks.json">
            Download walking data
          </a>{' '}
          · ©{' '}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap contributors
          </a>{' '}
          ·{' '}
          <a
            target="_blank"
            rel="noreferrer"
            href="https://opendatacommons.org/licenses/odbl/1-0/"
          >
            ODbL 1.0
          </a>
        </p>
      )}
    </div>
  )
}

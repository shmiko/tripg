import type { Activity, Place } from './types'
export type Point = [number, number]
export type Walk = { points: Point[]; minutes: number; metres: number }
export type Leg = {
  from: Activity
  to: Activity
  points: Point[]
  metres: number | null
  minutes: number | null
  gap: number
}

function between(a: Point, b: Point) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) *
      Math.cos(b[0] * rad) *
      Math.sin(((b[1] - a[1]) * rad) / 2) ** 2
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, h))))
}
function coordinates(a: Place): Point | null {
  return a.lat === null || a.lng === null ? null : [a.lat, a.lng]
}
export function directLegs(stops: Activity[]): Leg[] {
  const start = (s: Activity) => Date.parse(s.date + 'T' + s.time + 'Z') / 60000
  return stops.slice(1).map((to, i) => {
    const from = stops[i],
      a = coordinates(from),
      b = coordinates(to)
    return {
      from,
      to,
      points: a && b ? [a, b] : [],
      metres: a && b ? between(a, b) : null,
      minutes: null,
      gap: start(to) - start(from) - from.duration,
    }
  })
}
export function distance(m: number) {
  return m < 1000
    ? Math.round(m) + ' m'
    : (m / 1000).toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' km'
}
export function mapsLink(a: Place, b?: Place, mode = 'walking') {
  const target = (x: Place) =>
    coordinates(x)?.join(',') ||
    [x.title, x.location].filter(Boolean).join(', ')
  const q = new URLSearchParams({
    api: '1',
    destination: target(b ?? a),
    travelmode: mode,
  })
  if (b) q.set('origin', target(a))
  return 'https://www.google.com/maps/dir/?' + q
}
export function summary(legs: Leg[]) {
  if (!legs.length) return ''
  if (legs.some((l) => l.metres === null)) return 'Route details'
  const m = legs.reduce((sum, l) => sum + (l.metres ?? 0), 0)
  if (legs.some((l) => l.minutes === null)) {
    if (legs.every((l) => l.minutes === null)) return distance(m) + ' direct'
    return 'Mixed route · ' + legs.length + ' legs'
  }
  return (
    distance(m) +
    ' · ~' +
    legs.reduce((sum, l) => sum + l.minutes!, 0) +
    ' min walk'
  )
}

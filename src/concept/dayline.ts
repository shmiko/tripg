import { useEffect, useRef, useState } from 'react'
import { directLegs, type Point } from '../routes'
import { walkRoute } from '../walking'
import { places } from '../places'
import { samePlace } from '../helpers'
import { findCity } from './destinations'
import type { Activity, Place, Trip } from '../types'

export type Travel = { mode: 'walk' | 'ride'; min: number; points: Point[] }
export type Segment =
  | { type: 'stop'; from: number; to: number; stop: Activity; clash: boolean }
  | { type: 'free'; from: number; to: number; prev: Activity; next: Activity }
  | {
      type: 'travel'
      from: number
      to: number
      prev: Activity
      next: Activity
      travel: Travel
      short: number
    }

export const AXIS = [7 * 60, 23 * 60] as const
export const mins = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3)
export const hhmm = (m: number) => {
  const t = Math.max(0, Math.min(1439, Math.round(m)))
  return (
    String(Math.floor(t / 60)).padStart(2, '0') +
    ':' +
    String(t % 60).padStart(2, '0')
  )
}
export const span = (m: number) => {
  const n = Math.round(m)
  if (n < 60) return n + '\u00a0min'
  return Math.floor(n / 60) + '\u00a0h' + (n % 60 ? '\u00a0' + (n % 60) : '')
}

const walks = new Map<string, Travel | null>()
const key = (a: Place, b: Place) => [a.lat, a.lng, b.lat, b.lng].join()

// Rough planning figures. A routed walk replaces the guess when one is known.
export function travelBetween(a: Place, b: Place): Travel {
  const known = walks.get(key(a, b))
  if (known && known.min <= 35) return known
  const at = { date: '2025-01-01', time: '00:00' }
  const leg = directLegs([
    { ...a, ...at },
    { ...b, ...at },
  ])[0]
  if (leg.metres === null) return { mode: 'ride', min: 15, points: [] }
  if (!known && leg.metres < 1500)
    return {
      mode: 'walk',
      min: Math.max(1, Math.ceil((leg.metres * 1.3) / 80)),
      points: leg.points,
    }
  const km = (leg.metres * 1.35) / 1000
  return {
    mode: 'ride',
    min: Math.ceil(8 + (km / (km > 10 ? 55 : 28)) * 60),
    points: leg.points,
  }
}

export function useWalks(days: Activity[][]) {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    async function load() {
      for (const stops of days)
        for (let i = 1; i < stops.length && active; i++) {
          const a = stops[i - 1],
            b = stops[i]
          if (walks.has(key(a, b)) || a.lat === null || b.lat === null) continue
          const walk = await walkRoute([a.lat, a.lng!], [b.lat, b.lng!]).catch(
            () => null,
          )
          walks.set(
            key(a, b),
            walk && { mode: 'walk', min: walk.minutes, points: walk.points },
          )
          if (active) setVersion((v) => v + 1)
          await new Promise((done) => setTimeout(done))
        }
    }
    void load()
    return () => {
      active = false
    }
  }, [days])
  return version
}

export function segments(stops: Activity[]): Segment[] {
  const out: Segment[] = []
  stops.forEach((stop, i) => {
    const from = mins(stop.time)
    const prev = stops[i - 1]
    let clash = false
    if (prev) {
      const left = mins(prev.time) + prev.duration
      const travel = travelBetween(prev, stop)
      const gap = from - left
      clash = gap < 0
      if (gap >= 0) {
        const leave = Math.max(left, from - travel.min)
        if (leave > left)
          out.push({ type: 'free', from: left, to: leave, prev, next: stop })
        out.push({
          type: 'travel',
          from: leave,
          to: from,
          prev,
          next: stop,
          travel,
          short: Math.max(0, travel.min - gap),
        })
      }
    }
    out.push({ type: 'stop', from, to: from + stop.duration, stop, clash })
  })
  return out
}

export type Position = { point: Point | null; line: string; detail: string }
export function along(points: Point[], share: number): Point {
  const lengths = points
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
  let left = lengths.reduce((a, b) => a + b, 0) * share
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const k = left / lengths[i]
      return [
        points[i][0] + (points[i + 1][0] - points[i][0]) * k,
        points[i][1] + (points[i + 1][1] - points[i][1]) * k,
      ]
    }
    left -= lengths[i]
  }
  return points[points.length - 1]
}
const spot = (a: Place): Point | null =>
  a.lat === null || a.lng === null ? null : [a.lat, a.lng]

export function locate(list: Segment[], t: number): Position {
  if (!list.length)
    return {
      point: null,
      line: 'A free day',
      detail: 'Pick a first place to start the day.',
    }
  const stops = list.filter((s) => s.type === 'stop')
  const first = stops[0],
    last = stops[stops.length - 1]
  if (t < first.from)
    return {
      point: spot(first.stop),
      line: 'Slow start',
      detail: `${first.stop.title} is first, at ${hhmm(first.from)}.`,
    }
  const now =
    list
      .filter((s) => s.type === 'stop' && t >= s.from && t < s.to)
      .at(-1) ??
    list.find((s) => t >= s.from && t < s.to)
  if (!now)
    return {
      point: spot(last.stop),
      line: 'Done for the day',
      detail: `${last.stop.title} finishes at ${hhmm(last.to)}.`,
    }
  if (now.type === 'stop')
    return {
      point: spot(now.stop),
      line: now.stop.title,
      detail: `Here until ${hhmm(now.to)}, ${span(now.to - t)} to go.`,
    }
  if (now.type === 'free')
    return {
      point: spot(now.prev),
      line: `${span(now.to - t)} free`,
      detail: `Near ${now.prev.title}. Leave by ${hhmm(now.to)} for ${now.next.title}.`,
    }
  return {
    point: now.travel.points.length
      ? along(now.travel.points, (t - now.from) / (now.to - now.from))
      : spot(now.next),
    line: now.travel.mode === 'walk' ? 'Walking' : 'On the way',
    detail: now.short
      ? `To ${now.next.title}. You need about ${now.short} min more.`
      : `To ${now.next.title}, arriving ${hhmm(now.to)}.`,
  }
}

export function guide(trip: Trip): Place[] {
  const used = new Set(trip.activities.map((a) => a.title))
  const name = findCity(trip.destination)?.name
  const saved = trip.savedPlaces ?? []
  return [
    ...saved,
    ...places.filter(
      (p) => p.location === name && !saved.some((s) => samePlace(s, p)),
    ),
  ].filter((p) => !used.has(p.title))
}
export type Idea = { place: Place; reach: Travel; start: number; stay: number }
export function ideas(trip: Trip, gap: Segment & { type: 'free' }): Idea[] {
  const end = mins(gap.next.time)
  return guide(trip)
    .filter((p) => p.kind !== 'Transport' && p.kind !== 'Stay')
    .map((place) => {
      const reach = travelBetween(gap.prev, place)
      const start = Math.ceil((gap.from + reach.min) / 5) * 5
      const room = end - travelBetween(place, gap.next).min - start
      return {
        place,
        reach,
        start,
        stay: Math.min(place.duration, Math.floor(room / 5) * 5),
      }
    })
    .filter((i) => i.stay >= 30)
    .sort((a, b) => a.reach.min - b.reach.min)
    .slice(0, 5)
}
export function firstRoom(list: Segment[], place: Place) {
  for (const s of list) {
    if (s.type !== 'free') continue
    const start = Math.ceil((s.from + travelBetween(s.prev, place).min) / 5) * 5
    if (
      start + place.duration + travelBetween(place, s.next).min <=
      mins(s.next.time)
    )
      return start
  }
  const last = list.filter((s) => s.type === 'stop').at(-1)
  if (!last) return 10 * 60
  return Math.min(
    AXIS[1] - 30,
    Math.ceil((last.to + travelBetween(last.stop, place).min) / 5) * 5,
  )
}

export function useMedia(query: string) {
  const list = useRef(matchMedia(query))
  const [on, setOn] = useState(list.current.matches)
  useEffect(() => {
    const m = list.current
    const change = () => setOn(m.matches)
    m.addEventListener('change', change)
    return () => m.removeEventListener('change', change)
  }, [])
  return on
}

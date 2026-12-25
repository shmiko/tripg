import type { Activity, Place, Trip } from './types'

export const dates = (t: Trip) =>
  Array.from(
    { length: (Date.parse(t.end) - Date.parse(t.start)) / 86400000 + 1 },
    (_, i) =>
      new Date(Date.parse(t.start) + 86400000 * i).toISOString().slice(0, 10),
  )
export const formatDate = (
  date: string,
  options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short',
    weekday: 'short',
  },
) => new Date(date).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })
export function range(t: Trip) {
  const sameMonth = t.start.slice(0, 7) === t.end.slice(0, 7)
  const from = formatDate(t.start, {
    day: 'numeric',
    month: sameMonth ? undefined : 'short',
    year: t.start.slice(0, 4) === t.end.slice(0, 4) ? undefined : 'numeric',
  })
  return (
    (t.start === t.end ? '' : from + ' – ') +
    formatDate(t.end, { day: 'numeric', month: 'short', year: 'numeric' })
  )
}
export function clock(time: string) {
  const h = Number(time.slice(0, 2))
  return (h % 12 || 12) + time.slice(2) + (h >= 12 ? ' PM' : ' AM')
}
export function duration(n: number) {
  return [
    n >= 60 ? Math.floor(n / 60) + ' hr' : '',
    n % 60 ? (n % 60) + ' min' : '',
  ]
    .filter(Boolean)
    .join(' ')
}
export const photo = (id: string) =>
  './images/' + (/^[a-z]+$/.test(id) ? id : 'banner') + '.png'
export const directions = (a: Activity) =>
  'https://www.google.com/maps/dir/?api=1&destination=' +
  encodeURIComponent(
    a.lat === null
      ? [a.title, a.location].filter(Boolean).join(', ')
      : a.lat + ',' + a.lng,
  )
export const ordered = (items: Activity[]) =>
  [...items].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
export function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
export function asPlace(a: Activity): Place {
  const { date, time, ...place } = a
  return place
}
export function key(s: string) {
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

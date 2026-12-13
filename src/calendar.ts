import type { Activity, Trip } from './types'

// Offer suggestions for exact destinations only. A country spanning several
// zones (for example Australia) is deliberately not enough to choose a zone.
const zones = [
  ['Asia/Singapore', 'Singapore', 'Singapore, Singapore'],
  ['Australia/Sydney', 'Sydney', 'Canberra', 'Sydney, NSW', 'Canberra, ACT'],
  ['Australia/Melbourne', 'Melbourne', 'Melbourne, VIC'],
  ['Australia/Brisbane', 'Brisbane', 'Gold Coast', 'Cairns', 'Brisbane, QLD'],
  ['Australia/Perth', 'Perth', 'Perth, WA'],
  ['Australia/Adelaide', 'Adelaide', 'Adelaide, SA'],
  ['Australia/Darwin', 'Darwin', 'Darwin, NT'],
  ['Australia/Hobart', 'Hobart', 'Hobart, TAS'],
  ['Pacific/Auckland', 'Auckland', 'Queenstown', 'Wellington', 'New Zealand'],
  ['Asia/Tokyo', 'Tokyo', 'Kyoto', 'Osaka', 'Japan'],
  ['Asia/Bangkok', 'Bangkok', 'Phuket', 'Thailand'],
  ['Asia/Makassar', 'Bali', 'Denpasar'],
  ['Asia/Hong_Kong', 'Hong Kong'],
  ['Asia/Kuala_Lumpur', 'Kuala Lumpur'],
  ['Europe/Paris', 'Paris', 'Paris, France'],
  ['Europe/Rome', 'Rome', 'Florence', 'Venice', 'Italy'],
  ['Europe/London', 'London', 'London, UK', 'Edinburgh'],
  ['America/New_York', 'New York', 'New York City', 'NYC'],
  ['America/Los_Angeles', 'Los Angeles', 'San Francisco'],
]

export function suggestedTimeZone(destination: string): string {
  const name = destination.trim().toLowerCase().replace(/,\s*/g, ', ')
  return (
    zones.find(([zone, ...places]) =>
      places.some(
        (place) =>
          name === place.toLowerCase() ||
          (zone.startsWith('Australia/') &&
            name === place.toLowerCase() + ', australia'),
      ),
    )?.[0] ?? ''
  )
}

export const calendarZones = Array.from(
  new Set([
    'UTC',
    ...zones.map(([zone]) => zone),
    ...(Intl.supportedValuesOf?.('timeZone') ?? []),
  ]),
).sort()

// RFC 5545 TEXT values cannot contain raw line breaks or control characters.
function text(value: string): string {
  return value
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r\n?|\n/g, '\\n')
}

// The 75-octet limit includes the space at the beginning of continuation lines.
const encoder = new TextEncoder()
function fold(line: string): string {
  let output = ''
  let width = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (width + bytes > 75) {
      output += '\r\n '
      width = 1
    }
    width += bytes
    output += char
  }
  return output
}

function timestamp(date: Date): string {
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) {
    throw new Error('Calendar dates must fall between years 1 and 9999.')
  }
  return date.toISOString().slice(0, 19).replace(/[-:]/g, '')
}

// Resolve local wall-clock starts using IANA rules on the date of each stop.
// UTC instants need no VTIMEZONE block, and duration remains elapsed minutes
// when the clocks change mid-event. The floating option keeps the old behaviour.
function eventTimes(zone: string) {
  const clock =
    zone &&
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      timeZoneName: 'longOffset',
    })
  function offset(at: number) {
    if (!clock) return 0
    const label = clock
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value
    if (label === 'GMT') return 0
    const parts = label?.match(/^GMT([+-])(\d\d):(\d\d)(?::(\d\d))?$/)
    if (!parts)
      throw new Error('This browser cannot read the selected time zone.')
    return (
      (parts[1] === '+' ? 1 : -1) *
      (+parts[2] * 3600 + +parts[3] * 60 + Number(parts[4] || 0)) *
      1000
    )
  }
  return (stop: Activity) => {
    const wall = Date.parse(stop.date + 'T' + stop.time + ':00Z')
    let start = wall
    if (clock) {
      // Test the offsets on both sides of a possible DST transition. At a
      // repeated time choose its first occurrence, as specified by RFC 5545.
      const offsets = new Set([
        offset(wall - 86400000),
        offset(wall + 86400000),
      ])
      const candidates = Array.from(offsets, (value) => wall - value).filter(
        (at) => at + offset(at) === wall,
      )
      if (!candidates.length) {
        throw new Error(
          stop.title +
            ' starts at ' +
            stop.time +
            ' on ' +
            stop.date +
            ', a time that does not exist in ' +
            zone +
            '. Edit the stop or choose another time zone.',
        )
      }
      start = Math.min(...candidates)
    }
    const suffix = zone ? 'Z' : ''
    return [
      timestamp(new Date(start)) + suffix,
      timestamp(new Date(start + stop.duration * 60_000)) + suffix,
    ]
  }
}

export function googleCalendarUrl(stop: Activity, zone = ''): string {
  const url = new URL('https://calendar.google.com/calendar/render')
  url.searchParams.set('action', 'TEMPLATE')
  url.searchParams.set('text', stop.title)
  url.searchParams.set('dates', eventTimes(zone)(stop).join('/'))
  if (stop.location) url.searchParams.set('location', stop.location)
  if (zone) url.searchParams.set('ctz', zone)
  return url.href
}

export function makeICS(trip: Trip, zone = ''): string {
  const times = eventTimes(zone)
  const stamp = timestamp(new Date()) + 'Z'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CALMAPIT//Trip Planner//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + text(trip.title),
  ]
  if (zone) lines.push('X-WR-TIMEZONE:' + text(zone))
  for (const stop of trip.activities) {
    const [start, end] = times(stop)
    const uid = [trip.id, stop.id]
      .map((id) =>
        encodeURIComponent(id.replace(/[\uD800-\uDFFF]/gu, '\uFFFD')),
      )
      .join('/')
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + uid + '@calmapit',
      'DTSTAMP:' + stamp,
      'DTSTART:' + start,
      'DTEND:' + end,
      'SUMMARY:' + text(stop.title),
      'CLASS:PRIVATE',
    )
    if (stop.location) lines.push('LOCATION:' + text(stop.location))
    if (stop.notes) lines.push('DESCRIPTION:' + text(stop.notes))
    if (stop.lat != null && stop.lng != null)
      lines.push('GEO:' + stop.lat + ';' + stop.lng)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

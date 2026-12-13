import type { Trip } from './types'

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
  return date.toISOString().slice(0, 19).replace(/[-:]/g, '')
}

export function makeICS(trip: Trip): string {
  const stamp = timestamp(new Date()) + 'Z'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CALMAPIT//Trip Planner//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + text(trip.title),
  ]
  for (const stop of trip.activities) {
    // Use UTC arithmetic for midnight rollover. Omit Z on the event times so
    // the destination wall clock is preserved regardless of the exporting device.
    const start = new Date(stop.date + 'T' + stop.time + ':00Z')
    const end = new Date(start.getTime() + stop.duration * 60_000)
    const uid = [trip.id, stop.id]
      .map((id) =>
        encodeURIComponent(id.replace(/[\uD800-\uDFFF]/gu, '\uFFFD')),
      )
      .join('/')
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + uid + '@calmapit',
      'DTSTAMP:' + stamp,
      'DTSTART:' + timestamp(start),
      'DTEND:' + timestamp(end),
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

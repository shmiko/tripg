import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

// The server package uses CommonJS. Run this standalone browser module as ESM.
const source = await readFile(
  new URL('../src/calendar.ts', import.meta.url),
  'utf8',
)
const { makeICS, googleCalendarUrl, calendarZones, suggestedTimeZone } =
  await import(
    'data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source))
  )

const stop = {
  id: '23',
  date: '2028-02-28',
  time: '23:30',
  duration: 90,
  title: 'Night train',
  notes: '',
  location: 'Station',
  lat: 0,
  lng: -1.51,
}
const trip = { id: '1', title: 'Journey', activities: [stop] }

test('calendar preserves floating trip times across midnight, leap day and year end', () => {
  const ics = makeICS({
    ...trip,
    activities: [stop, { ...stop, id: '24', date: '2028-12-31' }],
  })
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/)
  assert.match(ics, /\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/)
  assert.match(ics, /\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/)
  assert.match(ics, /DTSTART:20280228T233000\r\nDTEND:20280229T010000\r\n/)
  assert.match(ics, /DTSTART:20281231T233000\r\nDTEND:20290101T010000\r\n/)
  assert.match(ics, /GEO:0;-1\.51\r\n/)
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2)
})

test('calendar folds UTF-8 by byte count without splitting code points or injecting fields', () => {
  const notes = '🗺️ 東京'.repeat(80) + '\r\nEND:VEVENT\nATTENDEE:test'
  const ics = makeICS({
    ...trip,
    title: 'Trip\rFAKE:value',
    activities: [
      {
        ...stop,
        title: 'Fly, sail; walk\\drive',
        notes,
        lat: null,
        lng: null,
      },
    ],
  })
  const lines = ics.split('\r\n')
  assert.ok(
    lines.every(
      (line) => Buffer.byteLength(line) <= 75 && !/[\r\n]/.test(line),
    ),
  )
  assert.equal(lines.filter((line) => line === 'END:VEVENT').length, 1)
  assert.ok(!lines.some((line) => /^(FAKE|ATTENDEE|GEO):/.test(line)))
  assert.ok(lines.includes('SUMMARY:Fly\\, sail\\; walk\\\\drive'))
  const unfolded = ics.replaceAll('\r\n ', '')
  assert.ok(unfolded.includes('DESCRIPTION:' + notes.replace(/\r?\n/g, '\\n')))
})

test('UID survives edits and is distinct for different trips or activities', () => {
  const uid = (data) => makeICS(data).match(/\r\nUID:([^\r]+)/)[1]
  assert.equal(
    uid(trip),
    uid({
      ...trip,
      activities: [{ ...stop, time: '09:15', title: 'Morning' }],
    }),
  )
  assert.notEqual(uid(trip), uid({ ...trip, id: '2' }))
  assert.notEqual(
    uid(trip),
    uid({ ...trip, activities: [{ ...stop, id: '24' }] }),
  )
  assert.notEqual(
    uid(trip),
    uid({ ...trip, id: '12', activities: [{ ...stop, id: '3' }] }),
  )
})

test('Google handoff carries one event and only the displayed schedule and place', () => {
  const selected = {
    ...stop,
    title: 'Dinner & show #1? 🍜',
    location: 'Pier + Market &add=invite',
    notes: 'Booking code 728',
    lat: 1.284,
    lng: 103.839,
  }
  const url = new URL(googleCalendarUrl(selected))
  assert.equal(
    url.origin + url.pathname,
    'https://calendar.google.com/calendar/render',
  )
  assert.deepEqual(
    [...url.searchParams],
    [
      ['action', 'TEMPLATE'],
      ['text', selected.title],
      ['dates', '20280228T233000/20280229T010000'],
      ['location', selected.location],
    ],
  )
  assert.equal(url.hash, '')
  assert.equal(
    new URL(googleCalendarUrl({ ...stop, location: '' })).searchParams.has(
      'location',
    ),
    false,
  )
})

test('Singapore time zone uses the same UTC instants for Google and ICS without changing the saved stop', () => {
  const zone = 'Asia/Singapore'
  const before = structuredClone(trip)
  const url = new URL(googleCalendarUrl(stop, zone))
  assert.equal(url.searchParams.get('ctz'), zone)
  assert.equal(
    url.searchParams.get('dates'),
    '20280228T153000Z/20280228T170000Z',
  )
  const ics = makeICS(trip, zone)
  assert.match(ics, /X-WR-TIMEZONE:Asia\/Singapore\r\n/)
  assert.match(ics, /DTSTART:20280228T153000Z\r\nDTEND:20280228T170000Z\r\n/)
  assert.deepEqual(trip, before)
  assert.ok(!makeICS(trip).includes('X-WR-TIMEZONE'))
})

test('zoned export accounts for DST transitions, repeated times and fractional offsets', () => {
  const times = (date, time, zone = 'Australia/Sydney') =>
    new URL(googleCalendarUrl({ ...stop, date, time }, zone)).searchParams.get(
      'dates',
    )
  assert.equal(
    times('2025-01-15', '12:00'),
    '20250115T010000Z/20250115T023000Z',
  )
  assert.equal(
    times('2025-07-15', '12:00'),
    '20250715T020000Z/20250715T033000Z',
  )
  assert.equal(
    times('2025-04-06', '02:30'),
    '20250405T153000Z/20250405T170000Z',
  )
  assert.equal(
    times('2025-10-05', '01:30'),
    '20251004T153000Z/20251004T170000Z',
  )
  assert.equal(
    times('2025-01-01', '00:20', 'Asia/Kathmandu'),
    '20241231T183500Z/20241231T200500Z',
  )
  assert.throws(
    () => times('2025-10-05', '02:30'),
    /Night train.*does not exist/,
  )
  assert.throws(() => makeICS(trip, 'Australia/Unknown'), RangeError)
})

test('time zone suggestions require a recognised destination and do not force a choice', () => {
  assert.equal(suggestedTimeZone('  singapore  '), 'Asia/Singapore')
  assert.equal(suggestedTimeZone('Sydney, NSW, Australia'), 'Australia/Sydney')
  assert.equal(suggestedTimeZone('Perth, Australia'), 'Australia/Perth')
  assert.equal(suggestedTimeZone('Canberra'), 'Australia/Sydney')
  for (const name of ['Paris, Texas', 'Australia', 'New town', '']) {
    assert.equal(suggestedTimeZone(name), '')
  }
  assert.ok(calendarZones.includes('UTC'))
  assert.ok(calendarZones.includes('Africa/Nairobi'))
  assert.equal(new Set(calendarZones).size, calendarZones.length)
})

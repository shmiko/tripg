import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

// The server package uses CommonJS. Run this standalone browser module as ESM.
const source = await readFile(new URL('../src/calendar.ts', import.meta.url), 'utf8')
const { makeICS } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)))

const stop = {
  id: '23', date: '2028-02-28', time: '23:30', duration: 90,
  title: 'Night train', notes: '', location: 'Station', lat: 0, lng: -1.51,
}
const trip = { id: '1', title: 'Journey', activities: [stop] }

test('calendar preserves floating trip times across midnight, leap day and year end', () => {
  const ics = makeICS({ ...trip, activities: [stop, { ...stop, id: '24', date: '2028-12-31' }] })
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
  const ics = makeICS({ ...trip, title: 'Trip\rFAKE:value', activities: [{
    ...stop, title: 'Fly, sail; walk\\drive', notes, lat: null, lng: null,
  }] })
  const lines = ics.split('\r\n')
  assert.ok(lines.every(line => Buffer.byteLength(line) <= 75 && !/[\r\n]/.test(line)))
  assert.equal(lines.filter(line => line === 'END:VEVENT').length, 1)
  assert.ok(!lines.some(line => /^(FAKE|ATTENDEE|GEO):/.test(line)))
  assert.ok(lines.includes('SUMMARY:Fly\\, sail\\; walk\\\\drive'))
  const unfolded = ics.replaceAll('\r\n ', '')
  assert.ok(unfolded.includes('DESCRIPTION:' + notes.replace(/\r?\n/g, '\\n')))
})

test('UID survives edits and is distinct for different trips or activities', () => {
  const uid = data => makeICS(data).match(/\r\nUID:([^\r]+)/)[1]
  assert.equal(uid(trip), uid({ ...trip, activities: [{ ...stop, time: '09:15', title: 'Morning' }] }))
  assert.notEqual(uid(trip), uid({ ...trip, id: '2' }))
  assert.notEqual(uid(trip), uid({ ...trip, activities: [{ ...stop, id: '24' }] }))
  assert.notEqual(uid(trip), uid({ ...trip, id: '12', activities: [{ ...stop, id: '3' }] }))
})

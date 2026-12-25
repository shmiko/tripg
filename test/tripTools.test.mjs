import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'

async function clientModule(name) {
  const source = await readFile(
    new URL('../src/' + name + '.ts', import.meta.url),
    'utf8',
  )
  return import(
    'data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source))
  )
}
const { duplicateTrip, importTrip } = await clientModule('tripTools')
const { singapore } = await clientModule('demo')
const stop = {
  id: 's',
  title: 'Sightseeing',
  date: '2028-02-29',
  time: '12:00',
  duration: 120,
  lat: 0,
  lng: 0,
  location: '',
  notes: '',
  kind: 'Sight',
  image: '',
}
const task = { id: 'a', title: 'Book tickets', done: true }
const trip = {
  id: 't',
  title: 'Weekend',
  destination: 'Singapore',
  travellers: 2,
  start: '2028-02-28',
  end: '2028-03-01',
  activities: [stop],
  archived: true,
  checklist: [task],
}

test('duplicate shifts calendar days, recreates IDs and resets progress without mutating the original', () => {
  const before = structuredClone(trip)
  const copy = duplicateTrip(trip, ' Next year ', '2029-12-31')
  assert.equal(copy.title, 'Next year')
  assert.equal(copy.start, '2029-12-31')
  assert.equal(copy.end, '2030-01-02')
  assert.equal(copy.archived, false)
  assert.notEqual(copy.id, trip.id)
  assert.notEqual(copy.activities[0].id, stop.id)
  assert.notEqual(copy.checklist[0].id, task.id)
  assert.deepEqual(copy.activities[0], {
    ...stop,
    date: '2030-01-01',
    id: copy.activities[0].id,
  })
  assert.deepEqual(copy.checklist[0], {
    ...task,
    done: false,
    id: copy.checklist[0].id,
  })
  assert.deepEqual(trip, before)
})

test('duplicate validates the name and both ends of its date range', () => {
  for (const title of [' ', 'x'.repeat(201)]) {
    assert.throws(() => duplicateTrip(trip, title, '2026-01-01'), /Trip name/)
  }
  for (const start of [
    '2025-02-29',
    '2025-4-11',
    '2025-12-03T08:00',
    '9999-12-30',
  ]) {
    assert.throws(() => duplicateTrip(trip, 'Test', start), /date/i)
  }
  assert.equal(duplicateTrip(trip, 'Test', '9999-12-29').end, '9999-12-31')
})

test('import strips unknown properties, unarchives and preserves checklist progress', () => {
  const saved = {
    ...trip,
    extra: 'unknown',
    activities: [{ ...stop, extra: 1 }],
    checklist: [{ ...task, extra: 1 }],
  }
  const copy = importTrip(JSON.parse(JSON.stringify(saved)))
  assert.equal(copy.archived, false)
  assert.notEqual(copy.id, trip.id)
  assert.notEqual(copy.activities[0].id, stop.id)
  assert.notEqual(copy.checklist[0].id, task.id)
  assert.deepEqual(copy.activities[0], { ...stop, id: copy.activities[0].id })
  assert.deepEqual(copy.checklist[0], { ...task, id: copy.checklist[0].id })
  assert.ok(!('extra' in copy))
  assert.notEqual(importTrip(saved).id, copy.id)
})

test('the original demo with all its places and no checklist can be restored', () => {
  const restored = importTrip(singapore)
  assert.equal(restored.activities.length, singapore.activities.length)
  assert.equal(restored.start, singapore.start)
  assert.equal(restored.end, singapore.end)
  assert.equal(
    new Set(restored.activities.map((item) => item.id)).size,
    restored.activities.length,
  )
})

test('import rejects malformed files, invalid dates, duplicate IDs and invalid checklist data', () => {
  for (const bad of [null, 'trip', [], {}, 123])
    assert.throws(() => importTrip(bad))
  for (const invalid of [
    { id: '' },
    { title: ' ' },
    { destination: null },
    { travellers: 0 },
    { travellers: 100 },
    { start: '2028-02-30' },
    { end: '2028-02-27' },
    { end: '2028-05-28' },
    { archived: 1 },
    { activities: null },
    { activities: [stop, stop] },
    { activities: Array(1001) },
    { checklist: [task, task] },
    { checklist: Array(101) },
    { checklist: [{ ...task, done: 1 }] },
    { checklist: [{ ...task, title: 'x'.repeat(151) }] },
  ]) {
    assert.throws(
      () => importTrip({ ...trip, ...invalid }),
      /trip|destination|travellers|date|archive|stop|checklist/i,
    )
  }
})

test('import rejects invalid times, coordinates, oversized fields and unsafe images', () => {
  for (const invalid of [
    { id: '' },
    { date: '2028-03-02' },
    { time: '08:60' },
    { time: '24:00' },
    { title: ' ' },
    { duration: 0 },
    { duration: 1.5 },
    { duration: 1441 },
    { lat: null },
    { lng: 181 },
    { lat: -91 },
    { lng: '90' },
    { lat: NaN },
    { location: 'a'.repeat(301) },
    { kind: null },
    { notes: 'a'.repeat(5001) },
    { image: '../logo' },
    { image: 'missing' },
  ]) {
    assert.throws(
      () => importTrip({ ...trip, activities: [{ ...stop, ...invalid }] }),
      /Stop 1/,
    )
  }
  const unmapped = { ...stop, lat: null, lng: null, duration: 1440 }
  assert.equal(
    importTrip({ ...trip, activities: [unmapped] }).activities[0].lng,
    null,
  )
})

test('import and duplicate preserve saved place IDs, order and independent records', () => {
  const { date, time, ...place } = stop
  const savedPlaces = [
    { ...place, id: 'catalogue-1', image: 'gardens' },
    { ...place, id: 'catalogue-2', lat: null, lng: null },
  ]
  const source = { ...trip, savedPlaces }
  for (const result of [importTrip(source), duplicateTrip(source, 'Again', '2030-01-01')]) {
    assert.deepEqual(result.savedPlaces, savedPlaces)
    assert.notEqual(result.savedPlaces, savedPlaces)
    assert.notEqual(result.savedPlaces[0], savedPlaces[0])
    assert.notEqual(result.id, trip.id)
  }
  assert.equal('savedPlaces' in importTrip(trip), false)
  assert.deepEqual(importTrip({ ...trip, savedPlaces: [] }).savedPlaces, [])
  assert.deepEqual(importTrip({ ...trip, savedPlaces: [stop] }).savedPlaces, [place])
})

test('saved place import validates content, unique IDs and 300-place limit', () => {
  const { date, time, ...place } = stop
  const full = Array.from({ length: 300 }, (_, i) => ({ ...place, id: String(i) }))
  assert.deepEqual(importTrip({ ...trip, savedPlaces: full }).savedPlaces, full)
  for (const savedPlaces of [
    null, [place, place], [...full, place],
    ...[{ id: '' }, { title: ' ' }, { location: null }, { duration: 0 }, { lat: null },
      { lng: -181 }, { image: '../logo' }, { notes: 42 }, { kind: null }]
      .map(fields => [{ ...place, ...fields }]),
  ]) {
    assert.throws(() => importTrip({ ...trip, savedPlaces }), /Saved place/)
  }
})

test('photos from Commons survive a file, and other addresses are refused', () => {
  const image = 'commons:b/bc/Two_%281%29.jpg'
  const source = { ...trip, image, activities: trip.activities.map((a) => ({ ...a, image })) }
  const copy = importTrip(source)
  assert.equal(copy.image, image)
  assert.equal(copy.activities[0].image, image)
  for (const bad of ['https://example.com/a.jpg', 'commons:../x.jpg', 'commons:a/ab/x.svg'])
    assert.throws(() => importTrip({ ...source, image: bad }))
})

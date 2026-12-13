import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

// Run the standalone client module as ESM and resolve its lazy JSON imports
// against the actual application source instead of the inline data URL.
const sourceURL = new URL('../src/places.ts', import.meta.url)
const source = stripTypeScriptTypes(await readFile(sourceURL, 'utf8'))
  .replace(/(['"])(\.\/\w+\.json)\1/g, (_, quote, path) => JSON.stringify(new URL(path, sourceURL)))
const { places, searchCities } = await import('data:text/javascript,' + encodeURIComponent(source))

test('catalogue entries have stable, distinct IDs and usable stop details', () => {
  assert.ok(places.length >= 80)
  assert.equal(new Set(places.map(place => place.id)).size, places.length)
  for (const p of places) {
    assert.ok(p.title && p.location && p.notes && /^poi-[a-z0-9-]+$/.test(p.id), p.title)
    assert.ok(Number.isFinite(p.lat) && Math.abs(p.lat) <= 90)
    assert.ok(Number.isFinite(p.lng) && Math.abs(p.lng) <= 180)
    assert.ok(Number.isInteger(p.duration) && p.duration > 0 && p.duration <= 1440)
    assert.ok(['Sight', 'Activity', 'Food', 'Stay', 'Transport'].includes(p.kind))
  }
  assert.equal(places.filter(place => place.location === 'Singapore').length, 10)
  assert.ok(places.some(p => p.title === 'Sydney Opera House' && p.location === 'Sydney, Australia'))
})

test('city search ignores short or empty input and bounds broad searches', async () => {
  for (const query of ['', '  a  ', '---', 'zzzznowhere']) {
    assert.deepEqual(await searchCities(query), [])
  }
  const hits = await searchCities('sa')
  assert.equal(hits.length, 15)
  assert.equal(new Set(hits.map(hit => hit.id)).size, hits.length)
})

test('search tolerates case, accents and punctuation and returns independent results', async () => {
  const a = await searchCities('  SAO  PAULO ')
  const b = await searchCities('São Paulo, Brazil')
  assert.equal(a[0].title, 'São Paulo')
  assert.equal(a[0].id, b[0].id)
  assert.equal(a[0].location, 'Brazil')
  a[0].title = 'My stop'
  assert.equal((await searchCities('sao paulo'))[0].title, 'São Paulo')
  assert.equal((await searchCities('osaka'))[0].location, 'Japan')
})

test('city centre pins distinguish shared names and respect region qualifiers', async () => {
  const hits = await searchCities('Sydney')
  const au = hits[0]
  const ca = (await searchCities('sydney canada'))[0]
  assert.match(au.location, /Australia/)
  assert.match(ca.location, /Canada/)
  assert.equal(au.title, ca.title)
  assert.notEqual(au.id, ca.id)
  assert.ok(au.lat < 0 && au.lng > 0)
  assert.ok(ca.lat > 0 && ca.lng < 0)
  assert.equal((await searchCities('London, UK'))[0].title, 'London')
  assert.match((await searchCities('Queenstown NZ'))[0].location, /New Zealand/)
  assert.match((await searchCities('Springfield Illinois'))[0].location, /Illinois/)
})

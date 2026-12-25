import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

const source = await readFile(new URL('../src/concept/search.ts', import.meta.url), 'utf8')
const { toPlaces } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)))

const tokyo = [35.68, 139.76]
let id = 0
const feature = (name, tag, lat, lng, more = {}) => {
  const [osm_key, osm_value] = tag.split('=')
  return {
    geometry: { coordinates: [lng, lat] },
    properties: { name, osm_key, osm_value, osm_type: 'N', osm_id: ++id, ...more },
  }
}

test('search results become places the planner can save', () => {
  const [hotel] = toPlaces([
    feature('Park Hyatt Tokyo', 'tourism=hotel', 35.6851358, 139.6909607,
      { street: 'Koshu-kaido', district: 'Shinjuku', city: 'Tokyo', country: 'Japan' }),
  ], tokyo)
  assert.deepEqual({ ...hotel, id: '' }, {
    id: '', title: 'Park Hyatt Tokyo', location: 'Koshu-kaido, Shinjuku, Tokyo', kind: 'Stay', duration: 30,
    lat: 35.68514, lng: 139.69096, notes: '', image: '',
  })
  assert.match(hotel.id, /^osm-N\d+$/)
})

test('kinds follow what the place is', () => {
  const kinds = toPlaces([
    feature('A', 'amenity=cafe', 35.6, 139.7), feature('B', 'railway=station', 35.6, 139.7),
    feature('C', 'leisure=park', 35.6, 139.7), feature('D', 'historic=castle', 35.6, 139.7),
    feature('E', 'shop=mall', 35.6, 139.7),
  ], tokyo).map(p => p.kind)
  assert.deepEqual(kinds, ['Food', 'Transport', 'Activity', 'Sight', 'Activity'])
})

test('clutter, repeats, unnamed and faraway results are left out', () => {
  const titles = toPlaces([
    feature('Gare', 'railway=station', 35.68, 139.76),
    feature('Gare', 'railway=stop', 35.68, 139.76),
    feature('gare', 'tourism=attraction', 35.681, 139.76),
    feature('Gare', 'amenity=restaurant', 35.7, 139.7),
    feature('Gare', 'highway=bus_stop', 35.71, 139.71),
    feature('Raffles', 'building=yes', 35.68, 139.76),
    feature(undefined, 'amenity=cafe', 35.68, 139.76),
    feature('Le Procope', 'amenity=restaurant', 48.853, 2.338),
  ], tokyo).map(p => p.title)
  assert.deepEqual(titles, ['Gare', 'Gare'])
  assert.equal(toPlaces([feature('Le Procope', 'amenity=restaurant', 48.853, 2.338)]).length, 1)
})

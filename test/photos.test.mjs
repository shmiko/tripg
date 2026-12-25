import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8')
const source = (await read('src/concept/photos.ts')).replace(/^import cities .*$/m, 'const cities = {}')
const { matchPhoto, nearbyPhoto, photoUrl } = await import(
  'data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source))
)

const page = (title, file, lat, lon, width = 4000, height = 2600) => ({
  title,
  thumbnail: { source: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${file}/500px-${file}` },
  original: { width, height },
  ...(lat !== undefined && { coordinates: [{ lat, lon }] }),
})
const stop = (title, lat = null, lng = null) => ({ title, lat, lng })

test('a stop gets the photo of the article about it', () => {
  const pages = [
    page('Fushimi-Inari Station', 'Station.jpg', 34.9687, 135.7694),
    page('Fushimi Inari-taisha', 'Torii.jpg', 34.9671, 135.7727),
    page('Inari shrine', 'Other.jpg'),
  ]
  assert.equal(matchPhoto(pages, stop('Fushimi Inari Taisha', 34.9671, 135.7727), 'Kyoto').path, 'a/ab/Torii.jpg')
})

test('a similar name somewhere else is not a match', () => {
  assert.equal(matchPhoto([page('Blue Bottle Coffee', 'Cafe.jpg', 37.8, -122.27)], stop('Blue Bottle Coffee', 35.01, 135.79), 'Kyoto'), null)
  assert.equal(matchPhoto([page('Hotel', 'Hotel.jpg'), page('Paris Hilton', 'P.jpg')], stop('Hotel check-in'), 'Paris'), null)
  // The city's own name says nothing about which place it is.
  assert.equal(matchPhoto([page('Singapore River', 'R.jpg', 1.287, 103.85)], stop('Singapore Flyer', 1.2893, 103.8631), 'Singapore'), null)
})

test('logos, maps and small pictures are never used', () => {
  const at = [1.36, 103.99]
  for (const p of [
    page('Jewel Changi Airport', 'Jewel_logo.jpg', ...at),
    page('Jewel Changi Airport', 'Jewel.svg', ...at),
    page('Jewel Changi Airport', 'Jewel.jpg', ...at, 640, 480),
  ])
    assert.equal(matchPhoto([p], stop('Jewel Changi Airport', ...at), 'Singapore'), null)
})

test('the nearest worthwhile sight stands in, and is named', () => {
  const pages = [
    page('Maxwell MRT station', 'Mrt.jpg', 1.2804, 103.8439),
    page('Sri Mariamman Temple', 'Temple.jpg', 1.2826, 103.8452),
    page('Merlion', 'Merlion.jpg', 1.2868, 103.8545),
  ]
  assert.deepEqual(nearbyPhoto(pages, stop('Dinner', 1.281, 103.845)), { path: 'a/ab/Temple.jpg', near: 'Sri Mariamman Temple' })
  assert.equal(nearbyPhoto(pages, stop('Dinner', 1.4, 103.7)), null)
})

test('every city in the guide has a credited photo', async () => {
  const photos = JSON.parse(await read('src/concept/cityPhotos.json'))
  for (const { name } of JSON.parse(await read('src/concept/destinations.json'))) {
    const p = photos[name.split(',')[0].toLowerCase()]
    assert.ok(p?.by && p.licence, name)
    assert.match(photoUrl(p.path, 1920), /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/\w\/\w\w\/[^/\s]+\/1920px-[^/\s]+\.jpe?g$/i)
  }
})

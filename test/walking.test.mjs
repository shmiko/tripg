import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

// Run the same standalone TypeScript as the browser. Resolve Vite's asset
// URL to the graph on disk without starting a server or fetching tiles.
const snapshot = new URL('../src/walking-graph.json', import.meta.url)
const source = await readFile(
  new URL('../src/walking.ts', import.meta.url),
  'utf8',
)
const graphUrl =
  'data:application/json;base64,' +
  (await readFile(snapshot)).toString('base64')
const moduleText = stripTypeScriptTypes(source).replace(
  /import graphUrl from ['"].+?['"]/,
  'const graphUrl = ' + JSON.stringify(graphUrl),
)
const { walkRoute } = await import(
  'data:text/javascript,' + encodeURIComponent(moduleText)
)

const merlion = [1.2868, 103.8545]
const flyer = [1.2893, 103.8631]
const gardens = [1.2816, 103.8636]
const sands = [1.2834, 103.8607]

test('Marina Bay routes follow mapped crossings and return planning estimates', async () => {
  const [first, second, third] = await Promise.all([
    walkRoute(merlion, flyer),
    walkRoute(flyer, gardens),
    walkRoute(gardens, sands),
  ])
  for (const leg of [first, second, third]) {
    assert.ok(leg)
    assert.ok(leg.points.length > 10)
    assert.equal(leg.minutes, Math.ceil(leg.metres / 80))
  }
  assert.ok(first.metres > 1100 && first.metres < 1700)
  assert.ok(first.points.some(([lat, lng]) => lat > 1.288 && lng < 103.855))
  assert.ok(second.metres > 1200 && second.metres < 2100)
  assert.ok(second.points.some(([lat, lng]) => lat < 1.287 && lng < 103.861))
  assert.ok(third.metres > 400 && third.metres < 1100)
  assert.deepEqual(first.points.at(-1), second.points[0])
  assert.deepEqual(second.points.at(-1), third.points[0])
  assert.equal((await walkRoute(flyer, merlion)).metres, first.metres)
})

test('other local walks use the Sentosa, Mandai and Changi networks', async () => {
  for (const [from, to] of [
    [
      [1.2518, 103.8228],
      [1.2489, 103.8238],
    ],
    [
      [1.4043, 103.793],
      [1.4054, 103.7914],
    ],
    [
      [1.3602, 103.9898],
      [1.3609, 103.99],
    ],
  ]) {
    assert.ok((await walkRoute(from, to))?.metres > 0)
  }
})

test('no route for unmapped, remote, identical or invalid stops', async () => {
  for (const other of [
    [1.3571, 103.9869],
    merlion,
    [0, 0],
    [NaN, 103.858],
    [1.243, 103.869],
  ]) {
    assert.equal(await walkRoute(merlion, other), null)
  }
})

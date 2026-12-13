const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createHandler } = require('../server');
const { TripStore } = require('../db');

// Never read or write the developer's own plans during tests.
const dir = mkdtempSync(join(tmpdir(), 'calmapit-'));
const dbPath = join(dir, 'trips.sqlite');
const dist = join(dir, 'dist');
const store = new TripStore(dbPath);
let server, base;
before(async () => {
  mkdirSync(join(dist, 'assets'), { recursive: true });
  mkdirSync(join(dist, 'images'));
  writeFileSync(join(dist, 'index.html'), '<title>CALMAPIT</title>');
  writeFileSync(join(dist, 'assets', 'index-123.js'), 'console.log(1)');
  writeFileSync(join(dist, 'images', 'trip.webp'), 'stub');
  writeFileSync(join(dist, 'server.js'), 'not a public file');
  server = createServer(createHandler(store, dist));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => {
  server.close();
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const activity = {
  id: 'stop-1', title: 'Gardens by the Bay', date: '2025-07-15', time: '09:00', duration: 120,
  location: 'Singapore', lat: 1.28, lng: 103.86, notes: '', image: 'gardens', kind: 'Sight'
};
const trip = {
  id: 'singapore', title: 'Singapore Adventure', destination: 'Singapore',
  start: '2025-07-12', end: '2025-07-19', travellers: 4, activities: [activity]
};
const get = (cookie = '') => fetch(base + '/api/trips', { headers: { cookie } });
const put = (cookie, trips, revision = 0) => fetch(base + '/api/trips', {
  method: 'PUT', headers: { cookie, 'content-type': 'application/json' },
  body: JSON.stringify({ trips, revision })
});
async function session() {
  const r = await get();
  assert.deepEqual(await r.json(), { trips: null, revision: 0 });
  const set = r.headers.get('set-cookie');
  assert.match(set, /HttpOnly; SameSite=Strict/);
  return set.split(';')[0];
}

test('health is uncached, supports HEAD and exposes no settings', async () => {
  const response = await fetch(base + '/health?test=1');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: 'ok' });
  const head = await fetch(base + '/health', { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), String('{"status":"ok"}'.length));
  assert.equal(await head.text(), '');
});

test('only app entry and known static assets are public', async () => {
  for (const [path, type] of [['/', 'text/html'], ['/assets/index-123.js', 'text/javascript'], ['/images/trip.webp', 'image/webp']]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type').split(';')[0], type);
    assert.ok((await response.text()).length);
  }
  for (const path of ['/.env', '/.git/config', '/server.js', '/package.json', '/data/trips.sqlite', '/missing']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found' });
  }
});

test('only the trip collection accepts writes', async () => {
  for (const path of ['/health', '/', '/api/trips']) {
    const response = await fetch(base + path, { method: 'POST' });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), path === '/api/trips' ? 'GET, HEAD, PUT' : 'GET, HEAD');
  }
});

test('saved trips survive opening a new connection and are scoped to a single cookie', async () => {
  const alice = await session();
  assert.deepEqual(await (await put(alice, [trip])).json(), { revision: 1 });
  const bob = await session();
  const state = { trips: [trip], revision: 1 };
  assert.deepEqual(await (await get(alice)).json(), state);
  assert.deepEqual(await (await get(bob)).json(), { trips: null, revision: 0 });
  const another = new TripStore(dbPath);
  try {
    assert.deepEqual(another.read(another.owner(alice.split('=')[1])), state);
  } finally {
    another.close();
  }
  // Removing all trips is distinct from a first visit.
  assert.equal((await put(alice, [], 1)).status, 200);
  assert.deepEqual(await (await get(alice)).json(), { trips: [], revision: 2 });
});

test('parallel tabs cannot overwrite a newer revision on first save or update', async () => {
  const cookie = await session();
  for (const revision of [0, 1]) {
    const choices = [[trip], []];
    const replies = await Promise.all(choices.map(value => put(cookie, value, revision)));
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    const saved = choices[replies.findIndex(r => r.ok)];
    assert.deepEqual(await (await get(cookie)).json(), { trips: saved, revision: revision + 1 });
  }
});

test('HTTPS uses a host-only secure cookie and invalid sessions cannot write', async () => {
  const response = await fetch(base + '/api/trips', { headers: { 'x-forwarded-proto': 'https' } });
  assert.match(response.headers.get('set-cookie'), /^__Host-calmapit=.*; Secure/);
  assert.equal((await put('', [trip])).status, 401);
  const cookie = await session();
  const invalid = cookie.slice(0, -1) + (cookie.endsWith('a') ? 'b' : 'a');
  assert.equal((await put(invalid, [trip])).status, 401);
  assert.equal((await put(cookie, [trip])).status, 200);
  assert.deepEqual(await (await get(invalid)).json(), { trips: null, revision: 0 });
});

test('rejects cross-site access and malformed requests before storage', async () => {
  const cookie = await session();
  async function send(headers, body = '{}') {
    return fetch(base + '/api/trips', { method: 'PUT', headers: { cookie, ...headers }, body });
  }
  const json = { 'content-type': 'application/json' };
  assert.equal((await send({ ...json, origin: 'https://other.example' })).status, 403);
  assert.equal((await send({ ...json, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await send({})).status, 415);
  assert.equal((await send(json, '{')).status, 400);
  assert.equal((await send(json, 'a'.repeat(2 * 1024 * 1024 + 1))).status, 413);
  assert.deepEqual(await (await get(cookie)).json(), { trips: null, revision: 0 });
});

test('validates dates, times, IDs, coordinates and limits without advancing revision', async () => {
  const cookie = await session();
  const bad = [
    [trip, trip], null, [{ ...trip, travellers: 100 }], [{ ...trip, title: '  ' }],
    [{ ...trip, start: '2025-06-31' }], [{ ...trip, start: '2025-01-01' }],
    [{ ...trip, activities: [activity, activity] }],
    ...[{ date: '2025-07-20' }, { duration: 0 }, { time: '24:00' }, { lat: null },
      { lng: -181 }, { notes: false }, { notes: 'n'.repeat(5001) }]
      .map(change => [{ ...trip, activities: [{ ...activity, ...change }] }])
  ];
  for (const value of bad) assert.equal((await put(cookie, value)).status, 400);
  assert.equal((await put(cookie, [trip], -1)).status, 400);
  const unplaced = { ...activity, location: '', lat: null, lng: null, image: '' };
  assert.equal((await put(cookie, [{ ...trip, activities: [unplaced] }])).status, 200);
});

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
  writeFileSync(join(dist, 'index.html'), '<title>CALMAPIT</title><script type="module" src="./assets/index-123.js"></script>');
  writeFileSync(join(dist, 'assets', 'index-000.js'), '/* Previous build */');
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
const scopes = new Map();
const put = (cookie, trips, revision = 0) => fetch(base + '/api/trips', {
  method: 'PUT', headers: { cookie, 'content-type': 'application/json' },
  body: JSON.stringify({ trips, revision, scope: scopes.get(cookie) })
});
async function session() {
  const r = await get();
  const { scope, ...data } = await r.json();
  assert.ok(scope);
  assert.deepEqual(data, { trips: null, revision: 0 });
  const set = r.headers.get('set-cookie');
  assert.match(set, /HttpOnly; SameSite=Strict/);
  const cookie = set.split(';')[0];
  scopes.set(cookie, scope);
  return cookie;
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

test('build check follows the homepage entry script even with older bundles present', async () => {
  const response = await fetch(base + '/health?build=1');
  assert.deepEqual(await response.json(), { status: 'ok', build: '123' });
  for (const path of ['/', '/index.html']) {
    const page = await fetch(base + path);
    assert.equal(page.headers.get('cache-control'), 'no-store');
  }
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

test('the classic planner is served beside the new design', async t => {
  const app = createServer(createHandler(store));
  t.after(() => app.close());
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const root = 'http://127.0.0.1:' + app.address().port;
  const page = await fetch(root + '/classic.html');
  assert.equal(page.status, 200);
  const refs = [...(await page.text()).matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(refs.length >= 2);
  for (const ref of [...refs, 'images/poster/city-day.webp', 'images/poster/wide-night.webp']) {
    assert.equal((await fetch(root + '/' + ref, { method: 'HEAD' })).status, 200, ref);
  }
  // Links to the preview address keep working.
  const old = await fetch(root + '/concept.html', { redirect: 'manual' });
  assert.equal(old.status, 302);
  assert.equal(new URL(old.headers.get('location'), old.url).pathname, '/');
  const { build } = await (await fetch(root + '/health?build=1')).json();
  assert.ok(build, 'The homepage build must be identifiable');
});

test('static files, health and trips reject POST requests', async () => {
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
  assert.deepEqual(await (await get(alice)).json(), { ...state, scope: scopes.get(alice) });
  assert.deepEqual(await (await get(bob)).json(), { scope: scopes.get(bob), trips: null, revision: 0 });
  const another = new TripStore(dbPath);
  try {
    assert.deepEqual(another.read(another.owner(alice.split('=')[1])), state);
  } finally {
    another.close();
  }
  // Removing all trips is distinct from a first visit.
  assert.equal((await put(alice, [], 1)).status, 200);
  assert.deepEqual(await (await get(alice)).json(), { scope: scopes.get(alice), trips: [], revision: 2 });
});

test('parallel tabs cannot overwrite a newer revision on first save or update', async () => {
  const cookie = await session();
  for (const revision of [0, 1]) {
    const choices = [[trip], []];
    const replies = await Promise.all(choices.map(value => put(cookie, value, revision)));
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    const saved = choices[replies.findIndex(r => r.ok)];
    assert.deepEqual(await (await get(cookie)).json(), { scope: scopes.get(cookie), trips: saved, revision: revision + 1 });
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
  const fresh = await (await get(invalid)).json();
  assert.deepEqual(fresh, { scope: fresh.scope, trips: null, revision: 0 });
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
  assert.deepEqual(await (await get(cookie)).json(), { scope: scopes.get(cookie), trips: null, revision: 0 });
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

test('archived trips and unique checklist entries round-trip, older trips remain valid', async () => {
  const cookie = await session();
  const item = { id: 'item', title: 'Pack bags', done: true };
  const archived = { ...trip, archived: true, checklist: [item] };
  const invalid = [
    { archived: 1 }, { checklist: null }, { checklist: [item, item] },
    { checklist: [{ ...item, title: ' ' }] }, { checklist: [{ ...item, done: 1 }] },
    { checklist: [{ ...item, title: 'a'.repeat(151) }] },
    { checklist: Array.from({ length: 101 }, (_, i) => ({ ...item, id: String(i) })) }
  ];
  for (const change of invalid) assert.equal((await put(cookie, [{ ...trip, ...change }])).status, 400);
  assert.equal((await put(cookie, [archived])).status, 200);
  assert.deepEqual((await (await get(cookie)).json()).trips, [archived]);
  assert.equal((await put(cookie, [trip], 1)).status, 200);
  assert.deepEqual((await (await get(cookie)).json()).trips, [trip]);
});

test('existing signed guest cookies and saved trips work after the account schema migration', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const { createHmac, randomBytes } = require('node:crypto');
  const file = join(dir, 'legacy.sqlite');
  const key = randomBytes(32);
  const owner = randomBytes(32).toString('base64url');
  const token = owner + '.' + createHmac('sha256', key).update(owner).digest('base64url');
  const legacy = new DatabaseSync(file);
  legacy.exec(`
    CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), cookie_key BLOB NOT NULL);
    CREATE TABLE collections (owner TEXT PRIMARY KEY, revision INTEGER NOT NULL,
      trips TEXT NOT NULL, updated_at INTEGER NOT NULL);
  `);
  legacy.prepare('INSERT INTO settings VALUES (1, ?)').run(key);
  legacy.prepare('INSERT INTO collections VALUES (?, 5, ?, unixepoch())').run(owner, JSON.stringify([trip]));
  legacy.close();
  const upgraded = new TripStore(file);
  try {
    assert.deepEqual(upgraded.read(upgraded.owner(token)), { trips: [trip], revision: 5 });
  } finally {
    upgraded.close();
  }
});

test('saved places round-trip with stable IDs per trip and may be removed or omitted', async () => {
  const cookie = await session();
  const { date, time, ...place } = activity;
  const savedPlaces = Array.from({ length: 300 }, (_, i) => ({ ...place, id: 'catalogue-' + i }));
  const collection = [
    { ...trip, savedPlaces },
    { ...trip, id: 'second', savedPlaces: [{ ...savedPlaces[0], lat: null, lng: null }] }
  ];
  assert.equal((await put(cookie, collection)).status, 200);
  assert.deepEqual((await (await get(cookie)).json()).trips, collection);
  const cleared = [{ ...trip, savedPlaces: [] }, { ...trip, id: 'second' }];
  assert.equal((await put(cookie, cleared, 1)).status, 200);
  assert.deepEqual((await (await get(cookie)).json()).trips, cleared);
});

test('saved places reject invalid fields, duplicate IDs, scheduled data and oversized lists', async () => {
  const cookie = await session();
  const { date, time, ...place } = activity;
  for (const savedPlaces of [
    null, [place, place], [activity], Array.from({ length: 301 }, (_, i) => ({ ...place, id: String(i) })),
    ...[{ id: ' ' }, { title: '' }, { lat: 91 }, { lng: null }, { kind: null }, { location: false },
      { notes: 'x'.repeat(5001) }, { image: false }, { duration: 1441 }]
      .map(fields => [{ ...place, ...fields }])
  ]) {
    assert.equal((await put(cookie, [{ ...trip, savedPlaces }])).status, 400);
  }
  assert.equal((await (await get(cookie)).json()).revision, 0);
});

test('a checkout serves the planner and its entry assets without a build step', async t => {
  const app = createServer(createHandler(store));
  t.after(() => app.close());
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const home = await fetch('http://127.0.0.1:' + app.address().port + '/');
  assert.equal(home.status, 200, 'Expected dist/index.html in the checkout');
  const html = await home.text();
  assert.match(html, /<title>CALMAPIT/);
  const assets = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), match => match[1]);
  for (const ext of ['.js', '.css']) {
    assert.ok(assets.some(asset => asset.endsWith(ext)), 'Missing entry asset ' + ext);
  }
  for (const asset of assets) {
    const url = new URL(asset, home.url);
    assert.equal(url.origin, new URL(home.url).origin);
    const response = await fetch(url, { method: 'HEAD' });
    assert.equal(response.status, 200, asset);
  }
});

test('trips from a signed-in account join the ones in this browser, once', async () => {
  const cookie = await session();
  const own = { ...trip, title: 'Edited here' };
  const other = { ...trip, id: 'other' };
  assert.equal((await put(cookie, [own, other])).status, 200);
  const token = 'a'.repeat(43);
  const digest = require('node:crypto').createHash('sha256').update(token).digest('hex');
  store.db.prepare('INSERT INTO accounts (owner, username, salt, password_hash) VALUES (?, ?, ?, ?)')
    .run('account:x', 'Someone', Buffer.alloc(16), Buffer.alloc(32));
  store.db.prepare('INSERT INTO sessions VALUES (?, ?, unixepoch() + 60)').run(digest, 'account:x');
  store.save('account:x', 0, [trip, other]);
  const signedIn = cookie + '; ' + cookie.split('=')[0] + '-auth=' + token;

  const response = await get(signedIn);
  const { trips } = await response.json();
  assert.ok(response.headers.getSetCookie().some(value => /-auth=;.*Max-Age=0$/.test(value)));
  assert.deepEqual(trips.map(t => t.title), [trip.title, trip.title, 'Edited here']);
  assert.equal(new Set(trips.map(t => t.id)).size, 3);
  assert.deepEqual((await (await get(cookie)).json()).trips, trips);
  assert.deepEqual(store.read('account:x').trips, [trip, other]);

  // A second browser receives them too. A made-up session brings nothing.
  const fresh = await (await get(signedIn.split('; ')[1])).json();
  assert.deepEqual(fresh.trips, [trip, other]);
  assert.equal((await (await get(cookie.split('=')[0] + '-auth=' + 'b'.repeat(43))).json()).trips, null);
  assert.equal((await fetch(base + '/api/auth/login', { method: 'POST' })).status, 404);
});

test('photos chosen by hand are stored, and may load from Wikimedia', async () => {
  const cookie = await session();
  const image = 'commons:a/ab/Rome.jpg';
  assert.equal((await put(cookie, [{ ...trip, image: 5 }])).status, 400);
  assert.equal((await put(cookie, [{ ...trip, image }])).status, 200);
  const saved = await get(cookie);
  assert.equal((await saved.json()).trips[0].image, image);
  assert.match(saved.headers.get('content-security-policy'), /img-src [^;]*https:\/\/upload\.wikimedia\.org/);
});

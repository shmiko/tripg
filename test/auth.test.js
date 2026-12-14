const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createHandler } = require('../server');
const { TripStore } = require('../db');

const store = new TripStore(':memory:');
const server = createServer(createHandler(store));
let base;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api/';
});
after(() => {
  server.close();
  store.close();
});

const sample = {
  id: 'a', title: 'Test trip', destination: 'Singapore', start: '2025-07-12',
  end: '2025-07-19', travellers: 4, activities: []
};
const password = 'test-only guest account';
const changed = 'another test-only password';
const credentials = username => ({ username, password });

// Tiny cookie jar for testing rotation, replay and multiple browsers.
class Browser {
  constructor(previous) {
    this.cookies = new Map(previous?.cookies);
    this.scope = previous?.scope;
  }

  async request(path, data, headers = {}) {
    const cookie = [...this.cookies].map(([k, v]) => k + '=' + v).join('; ');
    const response = await fetch(base + path, {
      method: data ? (path === 'trips' ? 'PUT' : 'POST') : 'GET',
      headers: { cookie, 'content-type': 'application/json', ...headers },
      body: data ? JSON.stringify({ scope: this.scope, ...data }) : undefined
    });
    for (const value of response.headers.getSetCookie()) {
      assert.match(value, /HttpOnly; SameSite=Strict/);
      const [name, token] = value.split(';')[0].split('=');
      if (token) this.cookies.set(name, token);
      else this.cookies.delete(name);
    }
    const body = await response.json();
    if (!response.ok) assert.equal(typeof body.error, 'string');
    return { status: response.status, body };
  }

  async read() {
    const { body } = await this.request('trips');
    assert.equal(typeof body.scope, 'string');
    assert.ok(!Array.from(this.cookies.values()).includes(body.scope));
    this.scope = body.scope;
    return body;
  }

  async auth(action, data = {}, expected = 200) {
    const response = await this.request('auth/' + action, data);
    assert.equal(response.status, expected, JSON.stringify(response.body));
    return response.body;
  }
}

test('registration claims an existing guest once, logout revokes the session and stale writes fail', async () => {
  const a = new Browser();
  const guest = await a.read();
  assert.equal((await a.request('trips', { trips: [sample], revision: 0 })).status, 200);
  const original = new Browser(a);
  await a.auth('register', credentials('Case_User'));
  const account = await a.read();
  assert.deepEqual(account.user, { username: 'Case_User' });
  assert.equal(account.revision, 1);
  assert.deepEqual(account.trips, [sample]);
  assert.notEqual(account.scope, guest.scope);
  assert.equal((await a.request('trips', { scope: guest.scope, trips: [], revision: 1 })).status, 409);
  assert.equal((await a.request('trips', { scope: undefined, trips: [], revision: 1 })).status, 409);
  await original.auth('register', credentials('Replay'), 409);
  assert.equal((await original.read()).trips, null);
  const old = new Browser(a);
  await a.auth('logout');
  assert.deepEqual((await a.read()).trips, null);
  assert.equal((await old.request('trips', { trips: [], revision: 1 })).status, 409);
  assert.equal((await old.read()).user, null);
  await a.auth('login', credentials('case_user'));
  assert.deepEqual((await a.read()).trips, [sample]);
});

test('failed registration and sign-in preserve guest plans, successful login never merges them', async () => {
  const a = new Browser();
  await a.read();
  await a.auth('register', credentials('Collector'));
  await a.read();
  await a.request('trips', { trips: [], revision: 0 });
  const b = new Browser();
  await b.read();
  await b.request('trips', { trips: [sample], revision: 0 });
  const before = await b.read();
  await b.auth('register', credentials('COLLECTOR'), 409);
  await b.auth('login', { username: 'Collector', password: changed }, 401);
  assert.deepEqual(await b.read(), before);
  await b.auth('login', credentials('Collector'));
  const current = await b.read();
  assert.deepEqual(current.trips, []);
  assert.deepEqual(current.user, { username: 'Collector' });
  await b.auth('logout', { scope: before.scope }, 409);
  await b.auth('logout');
  const guest = await b.read();
  assert.equal(guest.user, null);
  assert.notEqual(before.scope, guest.scope);
  assert.deepEqual(guest.trips, [sample]);
  assert.equal((await b.request('trips', { scope: current.scope, revision: 1, trips: [] })).status, 409);
});

test('password changes rotate current session, revoke all others and preserve other browser guest trips', async () => {
  const a = new Browser();
  await a.read();
  await a.auth('register', credentials('Rotate'));
  const first = await a.read();
  const old = new Browser(a);
  const b = new Browser();
  await b.read();
  await b.request('trips', { trips: [sample], revision: 0 });
  await b.auth('login', credentials('Rotate'));
  assert.equal((await b.read()).user.username, 'Rotate');
  await a.auth('password', { currentPassword: 'wrong password', password: changed }, 401);
  assert.deepEqual(await a.read(), first);
  await a.auth('password', { currentPassword: password, password: changed });
  const next = await a.read();
  assert.notEqual(first.scope, next.scope);
  assert.deepEqual(next.user, first.user);
  assert.equal((await old.read()).user, null);
  assert.equal((await b.request('trips', { trips: [], revision: 0 })).status, 409);
  const guest = await b.read();
  assert.equal(guest.user, null);
  assert.deepEqual(guest.trips, [sample]);
  await b.auth('login', credentials('Rotate'), 401);
  await b.auth('login', { username: 'rotate', password: changed });
  assert.equal((await b.read()).user.username, 'Rotate');
});

test('two requests cannot claim one guest collection under different usernames', async () => {
  const a = new Browser();
  await a.read();
  await a.request('trips', { trips: [sample], revision: 0 });
  const browsers = [a, new Browser(a)];
  const results = await Promise.all(browsers.map((b, i) => b.request('auth/register', credentials('Race' + i))));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const winner = results.findIndex(r => r.status === 200);
  assert.deepEqual((await browsers[winner].read()).trips, [sample]);
  assert.equal((await browsers[1 - winner].read()).trips, null);
  assert.equal(store.account('Race' + (1 - winner)), undefined);
});

test('expired sessions are rejected server-side without changing the guest collection', async () => {
  const a = new Browser();
  await a.read();
  await a.auth('register', credentials('Expired'));
  await a.read();
  store.db.prepare('UPDATE sessions SET expires = 1 WHERE owner = ?').run(store.account('expired').owner);
  assert.equal((await a.request('trips', { trips: [], revision: 0 })).status, 409);
  assert.equal((await a.read()).user, null);
});

test('authentication validates method, content type, origin, size and form inputs', async () => {
  const a = new Browser();
  await a.read();
  assert.equal((await a.request('auth/login')).status, 405);
  const data = credentials('SignupTest');
  assert.equal((await a.request('auth/login', data, { origin: 'https://another.example' })).status, 403);
  assert.equal((await a.request('auth/register', data, { 'sec-fetch-site': 'same-site' })).status, 403);
  assert.equal((await a.request('auth/register', data, { 'content-type': 'text/plain' })).status, 415);
  await a.auth('register', { ...data, password: 'x'.repeat(4096) }, 413);
  await a.auth('register', { ...data, scope: undefined }, 409);
  for (const username of ['a', 'üsername', 'name-123', 'x'.repeat(25), 123]) {
    await a.auth('register', { username, password }, 400);
  }
  for (const p of ['', 'x'.repeat(11), 'x'.repeat(129), []]) {
    await a.auth('register', { ...data, password: p }, 400);
  }
});

test('login throttling applies across browsers and username case variants', async () => {
  for (let i = 0; i < 8; i++) assert.ok(await store.allowAttempt('local', 'Throttle', false));
  const a = new Browser();
  await a.read();
  await a.auth('login', credentials('THROTTLE'), 429);
  store.db.exec('UPDATE auth_limits SET expires = 0');
  await a.auth('login', credentials('throttle'), 401);
});

// Opt in only on an empty disposable MySQL/MariaDB database ending in _test.
// Set CALMAPIT_DB_DRIVER=mysql and the normal connection variables, then run
// CALMAPIT_MYSQL_TEST=1 node --test qa/mysql.test.js
// The tests never drop tables. Use a fresh schema for each run.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createHash, randomBytes } = require('node:crypto');

async function checkDatabase() {
  const { CALMAPIT_DB_DRIVER, CALMAPIT_DB_NAME } = process.env;
  if (CALMAPIT_DB_DRIVER !== 'mysql' || !/^[a-zA-Z0-9_]+_test$/.test(CALMAPIT_DB_NAME || '')) {
    throw new Error('Set CALMAPIT_DB_DRIVER=mysql and choose a disposable database ending in _test.');
  }
  const { mysqlConfig } = require('../storage');
  const config = mysqlConfig();
  if (config.database !== CALMAPIT_DB_NAME) throw new Error('Unexpected database selection.');
  const connection = await require('mysql2/promise').createConnection(config);
  try {
    const [tables] = await connection.query('SHOW TABLES');
    if (tables.length) throw new Error('Refusing to run on a nonempty database.');
  } finally {
    await connection.end();
  }
}

// Each worker uses a separate pool and HTTP listener, just like Passenger instances.
async function worker(t) {
  const { openStore } = require('../storage');
  const { createHandler } = require('../server');
  const store = await openStore();
  const server = createServer(createHandler(store));
  let stopped = false;
  async function stop() {
    if (stopped) return;
    stopped = true;
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await store.close();
  }
  t.after(stop);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { store, stop, url: 'http://127.0.0.1:' + server.address().port };
}

class Client {
  constructor(other) {
    this.cookies = new Map(other?.cookies);
    this.scope = other?.scope;
  }

  async send(worker, path, data, expected) {
    const response = await fetch(worker.url + '/api/' + path, {
      method: !data ? 'GET' : path === 'trips' ? 'PUT' : 'POST',
      headers: {
        cookie: [...this.cookies].map(pair => pair.join('=')).join('; '),
        'content-type': 'application/json'
      },
      body: data && JSON.stringify({ scope: this.scope, ...data })
    });
    const body = await response.json();
    if (expected !== undefined) assert.equal(response.status, expected);
    for (const header of response.headers.getSetCookie()) {
      const [name, value] = header.split(';')[0].split('=');
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    if (!data && response.ok) {
      assert.ok(body.scope);
      this.scope = body.scope;
    }
    return { status: response.status, body };
  }

  async read(worker) {
    return (await this.send(worker, 'trips', undefined, 200)).body;
  }
}

const trip = {
  id: 't1', title: "Hawaiʻi 🌺 – O'ahu", destination: 'Honolulu',
  start: '2026-09-10', end: '2026-09-12', travellers: 2, activities: [],
  savedPlaces: [{
    id: 'p1', title: 'Waikīkī 🏄', location: '夏威夷', notes: '🌅', kind: 'Sight',
    image: '', duration: 45, lat: 21.28, lng: -157.83
  }]
};

test('MySQL/MariaDB planner integration', {
  skip: process.env.CALMAPIT_MYSQL_TEST !== '1' && 'Requires a dedicated empty test database'
}, async t => {
  await checkDatabase();
  const [a, b] = await Promise.all([worker(t), worker(t)]);

  await t.test('shared guest signing key, isolation, first save and update conflicts', async () => {
    const first = new Client();
    await first.read(a);
    const second = new Client(first);
    const clients = [first, second];
    const workers = [a, b];
    for (const revision of [0, 1]) {
      const choices = [[trip], [{ ...trip, title: '別の旅行' }]];
      const writes = await Promise.all(clients.map((client, i) =>
        client.send(workers[i], 'trips', { revision, trips: choices[i] })));
      assert.deepEqual(writes.map(x => x.status).sort(), [200, 409]);
      const winner = writes.findIndex(x => x.status === 200);
      const saved = await first.read(workers[1 - winner]);
      assert.equal(saved.revision, revision + 1);
      assert.deepEqual(saved.trips, choices[winner]);
      assert.equal((await new Client().read(a)).trips, null);
    }
  });

  await t.test('trips from a signed-in account reach each browser holding the session', async () => {
    const token = randomBytes(32).toString('base64url');
    const digest = createHash('sha256').update(token).digest('hex');
    await a.store.pool.execute('INSERT INTO calmapit_accounts (owner,username,salt,password_hash) VALUES (?,?,?,?)',
      ['account:x', 'Someone', randomBytes(16), randomBytes(32)]);
    await a.store.pool.execute('INSERT INTO calmapit_sessions VALUES (?,?,UNIX_TIMESTAMP()+60)', [digest, 'account:x']);
    await a.store.transaction(tx => tx.save('account:x', 0, [trip]));
    for (const worker of [a, b]) {
      const client = new Client();
      await client.read(worker);
      await client.send(worker, 'trips', { revision: 0, trips: [{ ...trip, title: 'Edited here' }] }, 200);
      client.cookies.set([...client.cookies.keys()][0] + '-auth', token);
      const { trips } = await client.read(worker);
      assert.deepEqual(trips.map(t => t.title), [trip.title, 'Edited here']);
      assert.notEqual(trips[0].id, trips[1].id);
      assert.equal(client.cookies.size, 1);
      assert.deepEqual((await client.read(worker)).trips, trips);
    }
  });

  await t.test('a failed transaction rolls back and releases the connection', async () => {
    const owner = randomBytes(32).toString('base64url');
    await assert.rejects(a.store.transaction(async tx => {
      assert.equal(await tx.save(owner, 0, [trip]), true);
      throw new Error('intentional rollback');
    }), /intentional rollback/);
    const empty = await b.store.transaction(tx => tx.read(owner));
    assert.deepEqual(empty, { trips: null, revision: 0 });
  });

  await t.test('sessions and collections larger than 64 KiB survive a complete restart', async () => {
    const client = new Client();
    await client.read(a);
    await client.read(b);
    const places = Array.from({ length: 12 }, (_, i) => ({
      ...trip.savedPlaces[0], id: 'p' + i, notes: '🌅'.repeat(2000)
    }));
    const trips = [{ ...trip, savedPlaces: places }];
    await client.send(b, 'trips', { revision: 0, trips }, 200);
    await Promise.all([a.stop(), b.stop()]);
    const restarted = await worker(t);
    const state = await client.read(restarted);
    assert.equal(state.revision, 1);
    assert.deepEqual(state.trips, trips);
  });
});

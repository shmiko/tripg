// Opt in only with CALMAPIT_IMPORT_TEST=1 and a NEW dedicated database ending
// in _test. This test writes synthetic records and never drops database tables.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

function run(...args) {
  return spawnSync(process.execPath, [join(__dirname, '../scripts/import-sqlite.js'), ...args], { encoding: 'utf8' });
}

test('SQLite import requires an explicit offline acknowledgement and file path', () => {
  const refused = run();
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--app-stopped/);
});

test('SQLite migration rolls back, restores accounts and guest cookies, refuses repeat import', {
  skip: process.env.CALMAPIT_IMPORT_TEST !== '1'
}, async t => {
  const { mysqlConfig } = require('../storage');
  const config = mysqlConfig();
  assert.ok(['mysql', 'mariadb'].includes(process.env.CALMAPIT_DB_DRIVER));
  assert.match(config.database, /_test$/);
  const pool = require('mysql2/promise').createPool(config);
  t.after(() => pool.end());
  const [existing] = await pool.query('SHOW TABLES');
  assert.equal(existing.length, 0, 'Use a new empty test database');
  await require('../mysql').initialize(pool);
  async function rows(table) {
    return (await pool.query('SELECT * FROM calmapit_' + table))[0];
  }
  const original = (await rows('settings'))[0].cookie_key;
  const dir = mkdtempSync(join(tmpdir(), 'calmapit-migrate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { TripStore } = require('../db');
  const filename = join(dir, 'sample.sqlite');
  const db = new TripStore(filename);
  const key = Buffer.from(db.key);
  const owner = 'account:' + randomBytes(32).toString('base64url');
  const guest = db.newSession();
  const guestId = guest.split('.')[0];
  const salt = randomBytes(16), hash = randomBytes(32);
  const digest = randomBytes(32).toString('hex');
  const trips = [{ title: '東京 🌻', savedPlaces: [] }];
  try {
    db.db.prepare('INSERT INTO accounts (owner, username, salt, password_hash) VALUES (?, ?, ?, ?)')
      .run(owner, 'MigrationTest', salt, hash);
    db.db.prepare('INSERT INTO sessions VALUES (?, ?, unixepoch() + 3600)').run(digest, owner);
    db.db.prepare('INSERT INTO retired_guests VALUES (?)').run(randomBytes(32).toString('base64url'));
    db.db.prepare('INSERT INTO auth_limits VALUES (?, 1, unixepoch() + 600)').run('a');
    db.db.prepare('INSERT INTO auth_limits VALUES (?, 1, unixepoch() + 600)').run('b');
    db.save(guestId, 0, trips);
    db.db.prepare('UPDATE collections SET trips = ?').run('malformed synthetic data');
  } finally {
    db.close();
  }
  const invalid = run('--app-stopped', filename);
  assert.equal(invalid.status, 1);
  assert.doesNotMatch(invalid.stderr, /malformed synthetic data/);
  assert.deepEqual((await rows('settings'))[0].cookie_key, original);
  assert.equal((await rows('accounts')).length, 0);
  const fixed = new TripStore(filename);
  try {
    fixed.save(guestId, 1, trips);
  } finally {
    fixed.close();
  }

  const before = readFileSync(filename);
  const success = run('--app-stopped', filename);
  assert.equal(success.status, 0, success.stderr);
  assert.deepEqual(readFileSync(filename), before);
  assert.deepEqual((await rows('settings'))[0].cookie_key, key);
  const [account] = await rows('accounts');
  assert.equal(account.owner, owner);
  assert.deepEqual(account.salt, salt);
  assert.deepEqual(account.password_hash, hash);
  assert.equal((await rows('sessions'))[0].digest, digest);
  assert.equal((await rows('retired_guests')).length, 1);
  assert.equal((await rows('auth_limits')).length, 2);
  const [collection] = await rows('collections');
  assert.equal(collection.owner, guestId);
  assert.equal(Number(collection.revision), 2);
  assert.deepEqual(JSON.parse(collection.trips), trips);
  const store = await require('../storage').openStore();
  try {
    await store.transaction(async tx => {
      assert.equal(await tx.owner(guest), guestId);
      assert.deepEqual(await tx.read(guestId), { trips, revision: 2 });
      assert.equal(await tx.session(digest), owner);
    }, false);
  } finally {
    await store.close();
  }
  const retry = run('--app-stopped', filename);
  assert.equal(retry.status, 1);
  assert.match(retry.stderr, /already contains data/);
  assert.deepEqual((await rows('settings'))[0].cookie_key, key);
});

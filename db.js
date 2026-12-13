const { DatabaseSync } = require('node:sqlite');
const { mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');

// Each browser has a private collection. Sign the opaque cookie so an arbitrary
// ID cannot select someone else's collection. A read-only visit creates no row.
class TripStore {
  constructor(filename = process.env.CALMAPIT_DB || join(__dirname, 'data', 'trips.sqlite')) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1), cookie_key BLOB NOT NULL
      );
      INSERT OR IGNORE INTO settings (id, cookie_key) VALUES (1, randomblob(32));
      CREATE TABLE IF NOT EXISTS collections (
        owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, trips TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    this.key = this.db.prepare('SELECT cookie_key FROM settings WHERE id = 1').get().cookie_key;
    this.lookup = this.db.prepare('SELECT revision, trips FROM collections WHERE owner = ?');
    this.insert = this.db.prepare(
      'INSERT OR IGNORE INTO collections (owner, trips, revision, updated_at) VALUES (?, ?, 1, unixepoch())'
    );
    this.update = this.db.prepare(`
      UPDATE collections SET trips = ?, revision = revision + 1, updated_at = unixepoch()
      WHERE owner = ? AND revision = ?
    `);
  }

  signature(id) {
    return createHmac('sha256', this.key).update(id).digest('base64url');
  }

  newSession() {
    const id = randomBytes(32).toString('base64url');
    return id + '.' + this.signature(id);
  }

  owner(token) {
    if (!token || !/^[\w-]{43}\.[\w-]{43}$/.test(token)) return null;
    const [id, mac] = token.split('.');
    return timingSafeEqual(Buffer.from(this.signature(id)), Buffer.from(mac)) ? id : null;
  }

  read(owner) {
    const row = this.lookup.get(owner);
    return row ? { trips: JSON.parse(row.trips), revision: row.revision } : { trips: null, revision: 0 };
  }

  save(owner, revision, trips) {
    // Compare and write in a single statement, even across Passenger workers.
    const json = JSON.stringify(trips);
    const result = revision === 0 ? this.insert.run(owner, json) : this.update.run(json, owner, revision);
    return result.changes === 1;
  }

  close() {
    this.db.close();
  }
}

module.exports = { TripStore };

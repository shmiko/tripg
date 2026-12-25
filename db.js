const { mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');

class SessionKeys {
  signature(id) {
    return createHmac('sha256', this.key).update(id).digest('base64url');
  }

  newSession() {
    const id = randomBytes(32).toString('base64url');
    return id + '.' + this.signature(id);
  }

  // Preserve the original signed guest cookie format and collection keys.
  verifyGuest(token) {
    if (!token || !/^[\w-]{43}\.[\w-]{43}$/.test(token)) return null;
    const [id, mac] = token.split('.');
    if (!timingSafeEqual(Buffer.from(this.signature(id)), Buffer.from(mac))) return null;
    return id;
  }
}

class TripStore extends SessionKeys {
  constructor(filename = process.env.CALMAPIT_DB || join(__dirname, 'data', 'trips.sqlite')) {
    super();
    const { DatabaseSync } = require('node:sqlite');
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1), cookie_key BLOB NOT NULL
      );
      INSERT OR IGNORE INTO settings (id, cookie_key) VALUES (1, randomblob(32));
      CREATE TABLE IF NOT EXISTS collections (
        owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, trips TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS accounts (
        owner TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE,
        salt BLOB NOT NULL, password_hash BLOB NOT NULL, version INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS sessions (
        digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(owner) ON DELETE CASCADE,
        expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
      CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
      CREATE TABLE IF NOT EXISTS retired_guests (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS auth_limits (
        bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS auth_limits_expiry ON auth_limits(expires);
      CREATE TABLE IF NOT EXISTS emails (
        owner TEXT PRIMARY KEY REFERENCES accounts(owner) ON DELETE CASCADE, email TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS emails_email ON emails(email);
      CREATE TABLE IF NOT EXISTS mail_links (
        digest TEXT PRIMARY KEY, kind TEXT NOT NULL,
        owner TEXT NOT NULL REFERENCES accounts(owner) ON DELETE CASCADE,
        version INTEGER NOT NULL, email TEXT NOT NULL, expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS mail_links_owner ON mail_links(owner);
      CREATE INDEX IF NOT EXISTS mail_links_expiry ON mail_links(expires);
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

  // Queue asynchronous operations on the single SQLite connection. Neither
  // backend holds a transaction open during scrypt or HTTP request reads.
  #tail = Promise.resolve();
  transaction(callback, write = true) {
    const result = this.#tail.then(async () => {
      this.db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
      try {
        const value = await callback(this);
        this.db.exec('COMMIT');
        return value;
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    });
    this.#tail = result.catch(() => {});
    return result;
  }

  health() {
    return this.transaction(() => this.db.prepare('SELECT id FROM settings WHERE id = 1').get().id, false);
  }

  owner(token) {
    const id = this.verifyGuest(token);
    if (!id) return null;
    if (this.db.prepare('SELECT 1 FROM retired_guests WHERE id = ?').get(id)) return null;
    return id;
  }

  identity(guest, digest) {
    if (digest) {
      const row = this.db.prepare(`
        SELECT owner, username FROM sessions JOIN accounts USING(owner)
        WHERE digest = ? AND expires > unixepoch()
      `).get(digest);
      if (row) {
        return { owner: row.owner, user: { username: row.username }, scope: this.signature('session:' + digest) };
      }
    }
    const owner = this.owner(guest);
    return owner ? { owner, user: null, scope: this.signature('guest:' + owner) } : null;
  }

  // Retire even an empty guest so two registrations can't claim it in parallel.
  moveGuest(guestOwner, destination) {
    this.db.prepare('INSERT INTO retired_guests (id) VALUES (?)').run(guestOwner);
    this.db.prepare('UPDATE collections SET owner = ? WHERE owner = ?').run(destination, guestOwner);
  }

  account(username) {
    return this.db.prepare('SELECT * FROM accounts WHERE username = ?').get(username);
  }

  register(owner, username, salt, hash) {
    return this.db.prepare(
      'INSERT OR IGNORE INTO accounts (owner, username, salt, password_hash) VALUES (?, ?, ?, ?)'
    ).run(owner, username, salt, hash).changes === 1;
  }

  changePassword(owner, salt, hash) {
    this.db.prepare(
      'UPDATE accounts SET salt = ?, password_hash = ?, version = version + 1 WHERE owner = ?'
    ).run(salt, hash, owner);
    this.db.prepare('DELETE FROM sessions WHERE owner = ?').run(owner);
  }

  issueSession(owner, digest, lifetime) {
    this.db.prepare('DELETE FROM sessions WHERE expires <= unixepoch()').run();
    this.db.prepare(
      'INSERT INTO sessions (digest, owner, expires) VALUES (?, ?, unixepoch() + ?)'
    ).run(digest, owner, lifetime);
  }

  revoke(digest) {
    this.db.prepare('DELETE FROM sessions WHERE digest = ?').run(digest);
  }

  // Confirmed addresses only. Pending ones live in the link that was sent.
  recovery(owner) {
    const email = this.db.prepare('SELECT email FROM emails WHERE owner = ?').get(owner)?.email ?? null;
    const pending = this.db.prepare(`
      SELECT mail_links.email FROM mail_links JOIN accounts USING(owner, version)
      WHERE owner = ? AND kind = 'email' AND expires > unixepoch()
    `).get(owner)?.email ?? null;
    return { email, pending };
  }

  accountsByEmail(email) {
    return this.db.prepare(
      'SELECT owner, username, version FROM emails JOIN accounts USING(owner) WHERE email = ? ORDER BY username LIMIT 10'
    ).all(email);
  }

  // Changing the address also ends links sent to the old one.
  setEmail(owner, email) {
    this.db.prepare('DELETE FROM mail_links WHERE owner = ?').run(owner);
    this.db.prepare('DELETE FROM emails WHERE owner = ?').run(owner);
    if (email) this.db.prepare('INSERT INTO emails (owner, email) VALUES (?, ?)').run(owner, email);
  }

  addLink(digest, kind, { owner, version }, email, lifetime) {
    this.db.prepare('DELETE FROM mail_links WHERE expires <= unixepoch()').run();
    // Only the latest address can be confirmed. Repeated reset emails all work.
    if (kind === 'email') this.db.prepare("DELETE FROM mail_links WHERE owner = ? AND kind = 'email'").run(owner);
    this.db.prepare(`
      INSERT INTO mail_links (digest, kind, owner, version, email, expires) VALUES (?, ?, ?, ?, ?, unixepoch() + ?)
    `).run(digest, kind, owner, version, email, lifetime);
  }

  link(digest, kind) {
    return this.db.prepare(`
      SELECT owner, email FROM mail_links JOIN accounts USING(owner, version)
      WHERE digest = ? AND kind = ? AND expires > unixepoch()
    `).get(digest, kind);
  }

  // Shared between Passenger processes. Do not persist raw IP addresses.
  allowAttempt(ip, username, registering, limit = 8) {
    return this.transaction(() => {
      this.db.prepare('DELETE FROM auth_limits WHERE expires <= unixepoch()').run();
      const count = this.db.prepare(`
        INSERT INTO auth_limits (bucket, attempts, expires) VALUES (?, 1, unixepoch() + 600)
        ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 RETURNING attempts
      `);
      const byAddress = this.signature('ip:' + ip);
      const byName = this.signature((registering ? 'register:' : 'verify:') + username.toLowerCase());
      return count.get(byAddress).attempts <= 60 && count.get(byName).attempts <= limit;
    });
  }

  read(owner) {
    const row = this.lookup.get(owner);
    return row ? { trips: JSON.parse(row.trips), revision: row.revision } : { trips: null, revision: 0 };
  }

  save(owner, revision, trips) {
    const json = JSON.stringify(trips);
    const result = revision === 0 ? this.insert.run(owner, json) : this.update.run(json, owner, revision);
    return result.changes === 1;
  }

  close() {
    this.db.close();
  }
}

module.exports = { TripStore, SessionKeys };

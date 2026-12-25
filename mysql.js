const { randomBytes } = require('node:crypto');
const mysql = require('mysql2/promise');
const { SessionKeys } = require('./db');

// Binary collation is required for case-sensitive opaque tokens. Only usernames
// are case-insensitive. LONGTEXT works on both servers, including older MariaDB.
const schema = [
  `CREATE TABLE IF NOT EXISTS calmapit_settings (
    id TINYINT UNSIGNED PRIMARY KEY, cookie_key BINARY(32) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS calmapit_collections (
    owner VARCHAR(64) PRIMARY KEY, revision BIGINT UNSIGNED NOT NULL,
    trips LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, updated_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS calmapit_accounts (
    owner VARCHAR(64) PRIMARY KEY, username VARCHAR(24) COLLATE ascii_general_ci NOT NULL UNIQUE,
    salt BINARY(16) NOT NULL, password_hash BINARY(32) NOT NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS calmapit_sessions (
    digest CHAR(64) PRIMARY KEY, owner VARCHAR(64) NOT NULL, expires BIGINT NOT NULL,
    INDEX (expires), FOREIGN KEY (owner) REFERENCES calmapit_accounts(owner) ON DELETE CASCADE
  )`,
  'CREATE TABLE IF NOT EXISTS calmapit_retired_guests (id CHAR(43) PRIMARY KEY)',
  `CREATE TABLE IF NOT EXISTS calmapit_auth_limits (
    bucket CHAR(43) PRIMARY KEY, attempts BIGINT UNSIGNED NOT NULL, expires BIGINT NOT NULL,
    INDEX (expires)
  )`,
  `CREATE TABLE IF NOT EXISTS calmapit_emails (
    owner VARCHAR(64) PRIMARY KEY, email VARCHAR(254) NOT NULL,
    INDEX (email), FOREIGN KEY (owner) REFERENCES calmapit_accounts(owner) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS calmapit_mail_links (
    digest CHAR(64) PRIMARY KEY, kind VARCHAR(8) NOT NULL, owner VARCHAR(64) NOT NULL,
    version BIGINT UNSIGNED NOT NULL, email VARCHAR(254) NOT NULL, expires BIGINT NOT NULL,
    INDEX (expires), FOREIGN KEY (owner) REFERENCES calmapit_accounts(owner) ON DELETE CASCADE
  )`
];

async function initialize(pool) {
  for (const sql of schema) {
    await pool.query(sql + ' ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin');
  }
  const [[engines]] = await pool.query(`SELECT COUNT(*) AS transactional
    FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND ENGINE='InnoDB'
    AND TABLE_NAME IN ('calmapit_settings','calmapit_collections','calmapit_accounts',
      'calmapit_sessions','calmapit_retired_guests','calmapit_auth_limits','calmapit_emails','calmapit_mail_links')`);
  if (Number(engines.transactional) !== schema.length) throw new Error('MySQL requires InnoDB for all CALMAPIT tables.');
  await pool.execute('INSERT INTO calmapit_settings (id, cookie_key) VALUES (1, ?) ON DUPLICATE KEY UPDATE id=1',
    [randomBytes(32)]);
  const [[row]] = await pool.query('SELECT cookie_key FROM calmapit_settings WHERE id=1');
  if (row?.cookie_key?.length !== 32) throw new Error('MySQL signing key is invalid.');
  return row.cookie_key;
}

class Transaction {
  constructor(connection, keys) {
    this.connection = connection;
    this.keys = keys;
  }
  async first(sql, args) {
    const [rows] = await this.connection.execute(sql, args);
    return rows[0];
  }
  async insert(sql, args) {
    try {
      await this.connection.execute(sql, args);
      return true;
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') return false;
      throw e;
    }
  }
  async owner(token) {
    const id = this.keys.verifyGuest(token);
    if (!id || await this.first('SELECT id FROM calmapit_retired_guests WHERE id=?', [id])) return null;
    return id;
  }
  async identity(guest, digest) {
    if (digest) {
      const row = await this.first(`SELECT owner, username FROM calmapit_sessions
        JOIN calmapit_accounts USING(owner) WHERE digest=? AND expires > UNIX_TIMESTAMP()`, [digest]);
      if (row) {
        return { owner: row.owner, user: { username: row.username }, scope: this.keys.signature('session:' + digest) };
      }
    }
    const owner = await this.owner(guest);
    return owner ? { owner, user: null, scope: this.keys.signature('guest:' + owner) } : null;
  }
  async moveGuest(guest, destination) {
    await this.connection.execute('INSERT INTO calmapit_retired_guests (id) VALUES (?)', [guest]);
    await this.connection.execute('UPDATE calmapit_collections SET owner=? WHERE owner=?', [destination, guest]);
  }
  account(username) {
    return this.first('SELECT * FROM calmapit_accounts WHERE username=?', [username]);
  }
  register(owner, username, salt, hash) {
    return this.insert('INSERT INTO calmapit_accounts (owner,username,salt,password_hash) VALUES (?,?,?,?)',
      [owner, username, salt, hash]);
  }
  async changePassword(owner, salt, hash) {
    await this.connection.execute(`UPDATE calmapit_accounts SET salt=?,password_hash=?,version=version+1
      WHERE owner=?`, [salt, hash, owner]);
    await this.connection.execute('DELETE FROM calmapit_sessions WHERE owner=?', [owner]);
  }
  async issueSession(owner, digest, lifetime) {
    await this.connection.query('DELETE FROM calmapit_sessions WHERE expires<=UNIX_TIMESTAMP()');
    await this.connection.execute(`INSERT INTO calmapit_sessions (digest,owner,expires)
      VALUES (?,?,UNIX_TIMESTAMP()+?)`, [digest, owner, lifetime]);
  }
  async revoke(digest) {
    await this.connection.execute('DELETE FROM calmapit_sessions WHERE digest=?', [digest]);
  }
  // Confirmed addresses only. Pending ones live in the link that was sent.
  async recovery(owner) {
    const saved = await this.first('SELECT email FROM calmapit_emails WHERE owner=?', [owner]);
    const sent = await this.first(`SELECT l.email FROM calmapit_mail_links l
      JOIN calmapit_accounts a ON a.owner=l.owner AND a.version=l.version
      WHERE l.owner=? AND l.kind='email' AND l.expires > UNIX_TIMESTAMP()`, [owner]);
    return { email: saved?.email ?? null, pending: sent?.email ?? null };
  }
  async accountsByEmail(email) {
    const [rows] = await this.connection.execute(`SELECT owner,username,version FROM calmapit_emails
      JOIN calmapit_accounts USING(owner) WHERE email=? ORDER BY username LIMIT 10`, [email]);
    return rows;
  }
  // Changing the address also ends links sent to the old one.
  async setEmail(owner, email) {
    await this.connection.execute('DELETE FROM calmapit_mail_links WHERE owner=?', [owner]);
    await this.connection.execute('DELETE FROM calmapit_emails WHERE owner=?', [owner]);
    if (email) await this.connection.execute('INSERT INTO calmapit_emails (owner,email) VALUES (?,?)', [owner, email]);
  }
  async addLink(digest, kind, { owner, version }, email, lifetime) {
    await this.connection.query('DELETE FROM calmapit_mail_links WHERE expires<=UNIX_TIMESTAMP()');
    // Only the latest address can be confirmed. Repeated reset emails all work.
    if (kind === 'email') {
      await this.connection.execute("DELETE FROM calmapit_mail_links WHERE owner=? AND kind='email'", [owner]);
    }
    await this.connection.execute(`INSERT INTO calmapit_mail_links (digest,kind,owner,version,email,expires)
      VALUES (?,?,?,?,?,UNIX_TIMESTAMP()+?)`, [digest, kind, owner, version, email, lifetime]);
  }
  link(digest, kind) {
    return this.first(`SELECT l.owner,l.email FROM calmapit_mail_links l
      JOIN calmapit_accounts a ON a.owner=l.owner AND a.version=l.version
      WHERE l.digest=? AND l.kind=? AND l.expires > UNIX_TIMESTAMP()`, [digest, kind]);
  }
  async count(bucket) {
    await this.connection.execute(`INSERT INTO calmapit_auth_limits (bucket,attempts,expires)
      VALUES (?,1,UNIX_TIMESTAMP()+600) ON DUPLICATE KEY UPDATE attempts=attempts+1`, [bucket]);
    return (await this.first('SELECT attempts FROM calmapit_auth_limits WHERE bucket=?', [bucket])).attempts;
  }
  async read(owner) {
    const row = await this.first('SELECT revision,trips FROM calmapit_collections WHERE owner=?', [owner]);
    return row ? { trips: JSON.parse(row.trips), revision: row.revision } : { trips: null, revision: 0 };
  }
  async save(owner, revision, trips) {
    const json = JSON.stringify(trips);
    if (revision === 0) {
      return this.insert(`INSERT INTO calmapit_collections (owner,revision,trips,updated_at)
        VALUES (?,1,?,UNIX_TIMESTAMP())`, [owner, json]);
    }
    const [result] = await this.connection.execute(`UPDATE calmapit_collections
      SET trips=?, revision=revision+1, updated_at=UNIX_TIMESTAMP() WHERE owner=? AND revision=?`,
      [json, owner, revision]);
    return result.affectedRows === 1;
  }
}

class MysqlStore extends SessionKeys {
  constructor(pool, key) {
    super();
    this.pool = pool;
    this.key = key;
  }
  async transaction(callback, write = true) {
    const db = await this.pool.getConnection();
    try {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await db.beginTransaction();
      if (write) {
        // Serialize short writes across Passenger processes, including the
        // claim of guests who don't yet have a collection row to lock.
        const [[row]] = await db.query('SELECT id FROM calmapit_settings WHERE id=1 FOR UPDATE');
        if (!row) throw new Error('MySQL settings unavailable.');
      }
      const value = await callback(new Transaction(db, this));
      await db.commit();
      return value;
    } catch (err) {
      try { await db.rollback(); } catch { db.destroy(); }
      throw err;
    } finally {
      db.release();
    }
  }
  allowAttempt(ip, username, registering, limit = 8) {
    return this.transaction(async tx => {
      await tx.connection.query('DELETE FROM calmapit_auth_limits WHERE expires<=UNIX_TIMESTAMP()');
      const address = this.signature('ip:' + ip);
      const name = this.signature((registering ? 'register:' : 'verify:') + username.toLowerCase());
      return await tx.count(address) <= 60 && await tx.count(name) <= limit;
    });
  }
  async health() {
    const [[row]] = await this.pool.query('SELECT id FROM calmapit_settings WHERE id=1');
    if (!row) throw new Error('MySQL settings unavailable.');
  }
  close() { return this.pool.end(); }
}

async function connect(config) {
  const pool = mysql.createPool({ ...config, connectionLimit: 3, maxIdle: 1, idleTimeout: 30000, queueLimit: 32 });
  try {
    return new MysqlStore(pool, await initialize(pool));
  } catch (error) {
    await pool.end();
    throw error;
  }
}
module.exports = { connect, initialize };

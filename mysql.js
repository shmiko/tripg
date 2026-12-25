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
  )`
];

async function initialize(pool) {
  for (const sql of schema) {
    await pool.query(sql + ' ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin');
  }
  const [[engines]] = await pool.query(`SELECT COUNT(*) AS transactional
    FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND ENGINE='InnoDB'
    AND TABLE_NAME IN ('calmapit_settings','calmapit_collections','calmapit_accounts',
      'calmapit_sessions','calmapit_retired_guests','calmapit_auth_limits')`);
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
  // Accounts are gone, but their trips are still collected from open sessions.
  async session(digest) {
    return (await this.first('SELECT owner FROM calmapit_sessions WHERE digest=? AND expires > UNIX_TIMESTAMP()',
      [digest]))?.owner;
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

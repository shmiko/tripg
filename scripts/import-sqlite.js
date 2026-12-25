// Offline, one-way import from a trusted CALMAPIT v0.3 SQLite snapshot.
// Stop all workers before snapshotting and keep them stopped until completion.
// Copying the signing key and sessions also preserves any access in the backup.
const { isAbsolute } = require('node:path');

const columns = {
  accounts: ['owner', 'username', 'salt', 'password_hash', 'version'],
  collections: ['owner', 'revision', 'trips', 'updated_at'],
  sessions: ['digest', 'owner', 'expires'],
  retired_guests: ['id'],
  auth_limits: ['bucket', 'attempts', 'expires'],
  emails: ['owner', 'email'],
  mail_links: ['digest', 'kind', 'owner', 'version', 'email', 'expires']
};
const tables = ['settings', ...Object.keys(columns)];
// Backups from before password reset don't have these.
const added = ['emails', 'mail_links'];
const expected = tables.map(name => 'calmapit_' + name);

class ImportError extends Error {}

function validateSource(db) {
  db.exec('PRAGMA trusted_schema = OFF; BEGIN');
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()) {
    throw new ImportError('SQLite integrity check failed.');
  }
  const present = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  const names = present.map(row => row.name);
  if (names.some(name => !tables.includes(name)) ||
      tables.some(name => !names.includes(name) && !added.includes(name))) {
    throw new ImportError('Expected a CALMAPIT SQLite backup.');
  }
  const key = db.prepare('SELECT cookie_key FROM settings WHERE id = 1').get()?.cookie_key;
  if (!(key instanceof Uint8Array) || key.length !== 32) {
    throw new ImportError('Invalid signing key in the SQLite backup.');
  }
  return { key: Buffer.from(key), names };
}

async function copyRows(db, connection, table, fields) {
  // All identifiers come solely from the fixed column list above.
  const names = fields.join(', ');
  const source = db.prepare('SELECT ' + names + ' FROM ' + table);
  const sql = 'INSERT INTO calmapit_' + table + ' (' + names + ') VALUES (' + fields.map(() => '?').join(', ') + ')';
  let total = 0;
  for (const row of source.iterate()) {
    if (table === 'collections' && !Array.isArray(JSON.parse(row.trips))) {
      throw new ImportError('Invalid trip collection in the SQLite backup.');
    }
    const values = fields.map(name => row[name] instanceof Uint8Array ? Buffer.from(row[name]) : row[name]);
    const [result] = await connection.execute(sql, values);
    if (result.affectedRows !== 1 || result.warningStatus) {
      throw new ImportError('A row could not be copied exactly. Check database settings and column sizes.');
    }
    total++;
  }
  return total;
}

async function transfer(db, { key, names }, pool) {
  const [existing] = await pool.query('SHOW TABLES');
  if (existing.some(row => !expected.includes(Object.values(row)[0]))) {
    throw new ImportError('Use a dedicated, empty database without unrelated tables.');
  }
  // DDL can commit implicitly in both engines. Only row changes belong in the transaction.
  await require('../mysql').initialize(pool);
  const connection = await pool.getConnection();
  try {
    const [engines] = await connection.query(
      'SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
    );
    if (engines.length !== tables.length ||
        engines.some(t => !expected.includes(t.name) || t.engine !== 'InnoDB')) {
      throw new ImportError('The destination must contain only the CALMAPIT InnoDB tables.');
    }
    await connection.beginTransaction();
    const [locked] = await connection.query('SELECT id FROM calmapit_settings WHERE id = 1 FOR UPDATE');
    if (locked.length !== 1) throw new ImportError('Missing CALMAPIT settings.');
    for (const table of Object.keys(columns)) {
      const [rows] = await connection.query('SELECT 1 FROM calmapit_' + table + ' LIMIT 1 FOR UPDATE');
      if (rows.length) throw new ImportError('Destination already contains data. Import requires an empty database.');
    }
    await connection.execute('UPDATE calmapit_settings SET cookie_key = ? WHERE id = 1', [key]);
    const counts = {};
    for (const [table, fields] of Object.entries(columns)) {
      if (names.includes(table)) counts[table] = await copyRows(db, connection, table, fields);
    }
    await connection.commit();
    return counts;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function main(args) {
  if (args.length !== 2 || args[0] !== '--app-stopped' || !isAbsolute(args[1])) {
    throw new ImportError('Stop the app and take a fresh backup. Then run node scripts/import-sqlite.js --app-stopped /absolute/path/to/trips.sqlite');
  }
  if (Number(process.versions.node.split('.')[0]) < 24) {
    throw new ImportError('Run the offline import on Node.js 24 with built-in SQLite.');
  }
  if (!['mysql', 'mariadb'].includes(process.env.CALMAPIT_DB_DRIVER)) {
    throw new ImportError('Set CALMAPIT_DB_DRIVER to mysql or mariadb and configure a dedicated empty database.');
  }
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(args[1], { readOnly: true });
  try {
    const source = validateSource(db);
    const config = require('../storage').mysqlConfig();
    const pool = require('mysql2/promise').createPool(config);
    try {
      const counts = await transfer(db, source, pool);
      console.log('Import committed. Copied ' + counts.accounts + ' accounts and ' + counts.collections + ' trip collections.');
    } finally {
      await pool.end();
    }
  } finally {
    db.close();
  }
}

main(process.argv.slice(2)).catch(error => {
  // Driver errors can include credentials, query parameters or personal data.
  const code = /^[A-Z_0-9]{1,64}$/.test(error.code) ? ' (' + error.code + ')' : '';
  console.error('Import failed' + code + '. ' + (error instanceof ImportError ? error.message :
    'Check the backup, database settings and destination state before retrying.'));
  process.exitCode = 1;
});

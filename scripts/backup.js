// Create a consistent snapshot alongside the database, including committed WAL writes.
const { realpathSync, mkdtempSync, rmSync } = require('node:fs');
const { dirname, join, resolve, sep } = require('node:path');

function snapshot(filename) {
  if (!filename) throw new Error('Set CALMAPIT_DB to your existing private SQLite file.');
  const source = realpathSync(filename);
  const parent = dirname(source);
  for (const name of ['dist', 'public']) {
    const web = resolve(__dirname, '..', name);
    if (parent === web || parent.startsWith(web + sep)) throw new Error('Use a private database directory.');
  }
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(source, {readOnly:true});
  let directory;
  try {
    db.exec('PRAGMA busy_timeout=5000');
    if (!db.prepare('SELECT id FROM settings WHERE id = 1').get()) throw new Error('Unexpected database.');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    directory = mkdtempSync(join(parent, 'backup-' + stamp + '-'));
    const target = join(directory, 'trips.sqlite');
    db.prepare('VACUUM INTO ?').run(target);
    const copy = new DatabaseSync(target, {readOnly:true});
    try {
      if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') {
        throw new Error('Backup integrity check failed.');
      }
    } finally {
      copy.close();
    }
    return target;
  } catch (error) {
    if (directory) rmSync(directory, {recursive:true,force:true});
    throw error;
  } finally {
    db.close();
  }
}

if (require.main === module) {
  try {
    if (require('../storage').driver() === 'mysql') {
      throw new Error('For MySQL/MariaDB, use cPanel Backup or phpMyAdmin Export for your dedicated database.');
    }
    console.log('Verified SQLite snapshot saved in ' + snapshot(process.env.CALMAPIT_DB));
  } catch (error) {
    console.error('Backup failed. ' + error.message);
    process.exitCode = 1;
  }
}
module.exports = { snapshot };

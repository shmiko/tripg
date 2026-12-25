// Run with the same Node binary and environment as the cPanel application.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function checkFile(name) {
  const file = path.join(root, name);
  const info = fs.statSync(file, { throwIfNoEntry: false });
  if (!info?.isFile() || !info.size) throw new Error('Missing or empty file ' + name);
  fs.accessSync(file, fs.constants.R_OK);
}

function checkPackage() {
  for (const name of ['package.json', 'app.js', 'server.js', 'auth.js', 'db.js', 'storage.js', 'mysql.js', 'staging.js', 'mail.js', 'recovery.js', 'errors.js', 'dist/index.html', 'dist/classic.html']) {
    checkFile(name);
  }
  const manifest = path.join(root, 'build-files.json');
  if (fs.existsSync(manifest)) {
    const { createHash } = require('node:crypto');
    for (const [name, sum] of Object.entries(JSON.parse(fs.readFileSync(manifest, 'utf8')))) {
      if (!name.startsWith('dist/') || name.split('/').includes('..')) throw new Error('Invalid asset path');
      checkFile(name);
      const actual = createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex');
      if (actual !== sum) throw new Error('Upload the original build file ' + name);
    }
    console.log('OK  All packaged frontend assets match their checksums');
  }
  for (const page of ['dist/index.html', 'dist/classic.html']) checkPage(page);
}

function checkPage(page) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const refs = Array.from(html.matchAll(/(?:src|href)=["'](?:\.\/|\/)?((?:assets|images)\/[\w./-]+)["']/g),
    match => match[1]);
  if (!refs.some(ref => ref.endsWith('.js')) || !refs.some(ref => ref.endsWith('.css'))) {
    throw new Error('The Vite entry script or stylesheet is missing. Upload the complete dist folder.');
  }
  for (const ref of refs) {
    if (ref.split('/').includes('..')) throw new Error('Invalid path in ' + page);
    checkFile('dist/' + ref);
  }
}

async function checkSQLite() {
  const filename = process.env.CALMAPIT_DB || path.join(root, 'data', 'trips.sqlite');
  if (filename === ':memory:' || filename.endsWith(path.sep)) {
    throw new Error('Set CALMAPIT_DB to a persistent SQLite file path.');
  }
  const dir = path.dirname(path.resolve(filename));
  for (const name of ['dist', 'public']) {
    const web = path.join(root, name);
    if (dir === web || dir.startsWith(web + path.sep)) {
      throw new Error('Choose a private database directory outside the web assets.');
    }
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = fs.mkdtempSync(path.join(dir, '.calmapit-check-'));
  try {
    // Never pass the live database path to application code, even on import.
    process.env.CALMAPIT_DB = path.join(temp, 'probe.sqlite');
    const { TripStore } = require('../db');
    const store = new TripStore(process.env.CALMAPIT_DB);
    try {
      const journal = store.db.prepare('PRAGMA journal_mode').get().journal_mode;
      if (journal !== 'wal') throw new Error('SQLite WAL mode is unavailable.');
      await store.transaction(() => store.save('probe', 0, []));
      if (store.read('probe').revision !== 1) throw new Error('SQLite write check failed.');
    } finally {
      store.close();
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

const { driver, openStore, diagnostic } = require('../storage');

async function checkMySQL() {
  const store = await openStore();
  const owner = 'probe:' + require('node:crypto').randomBytes(16).toString('hex');
  const rollback = new Error('Rollback');
  try {
    await store.health();
    try {
      await store.transaction(async tx => {
        if (!await tx.save(owner, 0, []) || !await tx.save(owner, 1, [{ name: '🌏' }])) {
          throw new Error('MySQL write check failed.');
        }
        const record = await tx.read(owner);
        if (record.revision !== 2 || record.trips[0]?.name !== '🌏') throw new Error('MySQL read check failed.');
        await tx.revoke('probe-' + owner);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    if ((await store.transaction(tx => tx.read(owner), false)).revision !== 0) {
      throw new Error('MySQL rollback failed. Verify that all tables use InnoDB.');
    }
    console.log('OK  MySQL/MariaDB tables, reads, writes, Unicode and rollback');
  } finally {
    await store.close();
  }
}

// Signs in to the mail server without sending anything.
async function checkMail() {
  const { mailConfig, openMail } = require('../mail');
  if (!mailConfig()) return console.log('Password reset is off. See CPANEL.md to turn it on.');
  const mail = openMail();
  if (!mail) throw new Error('Run NPM Install in the application root.');
  try { await mail.check(); }
  catch (error) {
    throw new Error('The mail server refused the connection (' + (error.code || error.name) +
      '). Check the CALMAPIT_SMTP_ settings.');
  }
  console.log('OK  Mail server sign-in for password reset');
}

async function main() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  const releaseOnly = process.argv[2] === '--release';
  const useMySQL = releaseOnly || driver() === 'mysql';
  if (!(useMySQL && major === 20 && minor >= 19) && !(major === 22 && minor >= 13) && major !== 24) {
    throw new Error('Select Node.js 24 or 22.13+ (22.x). Node 20.19+ (20.x) supports MySQL/MariaDB only.');
  }
  console.log('OK  Node.js ' + process.versions.node);
  if (major === 20) console.warn('Node 20 no longer gets security updates. See Upgrading Node in DEPLOY.md.');
  checkPackage();
  const { staging } = require('../staging');
  staging(require('../server').handler);
  if (releaseOnly) {
    // Cron doesn't inherit the Passenger database environment.
    require('../mysql');
    require('nodemailer');
    const { createServer } = require('node:http');
    const { once } = require('node:events');
    const server = createServer(require('../server').createHandler({}));
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/');
      if (response.status !== 200 || await response.text() !== fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8')) {
        throw new Error('Planner homepage is not being served.');
      }
      console.log('OK  Runtime, frontend assets and homepage. Database checked during activation.');
    } finally {
      server.close();
    }
    return;
  }
  if (!process.env.CALMAPIT_STAGE_PASSWORD) console.warn('Staging password is off. Restrict access during testing.');
  console.log('OK  Runtime files and frontend entry assets');
  if (useMySQL) {
    try { await checkMySQL(); }
    catch (error) { throw new Error(diagnostic(error)); }
  } else {
    await checkSQLite();
    console.log('OK  Temporary SQLite database supports read, write and WAL');
  }
  await checkMail();
  console.log('Preflight passed. Restart the app and verify /health over HTTPS.');
}

main().catch(error => {
  console.error('Preflight failed. ' + error.message);
  process.exitCode = 1;
});

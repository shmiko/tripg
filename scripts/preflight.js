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
  for (const name of ['package.json', 'app.js', 'server.js', 'auth.js', 'db.js', 'staging.js', 'dist/index.html']) {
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
  const html = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
  const refs = Array.from(html.matchAll(/(?:src|href)=["'](?:\.\/|\/)?((?:assets|images)\/[\w./-]+)["']/g),
    match => match[1]);
  if (!refs.some(ref => ref.endsWith('.js')) || !refs.some(ref => ref.endsWith('.css'))) {
    throw new Error('The Vite entry script or stylesheet is missing. Upload the complete dist folder.');
  }
  for (const ref of refs) {
    if (ref.split('/').includes('..')) throw new Error('Invalid path in dist/index.html');
    checkFile('dist/' + ref);
  }
}

function checkDatabase() {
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
    const { staging } = require('../staging');
    const { handler } = require('../server');
    // Validate the optional staging password without opening a listener.
    staging(handler);
    const store = new TripStore(process.env.CALMAPIT_DB);
    try {
      const journal = store.db.prepare('PRAGMA journal_mode').get().journal_mode;
      if (journal !== 'wal') throw new Error('SQLite WAL mode is unavailable.');
      store.transaction(() => store.save('probe', 0, []));
      if (store.read('probe').revision !== 1) throw new Error('SQLite write check failed.');
    } finally {
      store.close();
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

try {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (!(major === 22 && minor >= 13) && major !== 24) {
    throw new Error('Select Node.js 24 or Node.js 22.13+ from the 22.x series.');
  }
  require('node:sqlite');
  console.log('OK  Node.js ' + process.versions.node + ' with built-in SQLite');
  checkPackage();
  console.log('OK  Runtime files and frontend entry assets');
  checkDatabase();
  console.log('OK  Temporary SQLite database supports read, write and WAL');
  console.log('Preflight passed. Start the app and verify /health over HTTPS.');
} catch (error) {
  console.error('Preflight failed. ' + error.message);
  process.exitCode = 1;
}

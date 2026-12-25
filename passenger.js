// Stable cPanel startup file. The original app remains the fallback.
const fs = require('node:fs');
const { join } = require('node:path');
const state = join(__dirname, '.calmapit-deploy');
const pointer = join(state, 'current');
// cron can't see which Node version cPanel selected. Leave it a note.
if (fs.existsSync(state)) {
  try {
    const note = join(state, 'node.' + process.pid);
    fs.writeFileSync(note, process.versions.node + '\n', { mode: 0o600 });
    fs.renameSync(note, join(state, 'node'));
  } catch (error) {
    console.error('Could not record the Node version.', error.code);
  }
}
const current = fs.existsSync(pointer) ? fs.readFileSync(pointer, 'utf8').trim() : 'original';

if (current === 'original') {
  require('./app.js');
} else {
  const match = /^([0-9a-f]{40}) ([0-9a-f]{32})$/.exec(current);
  if (!match) throw new Error('Invalid deployment pointer.');
  const [, sha, attempt] = match;
  const release = join(state, 'releases', sha);
  const { driver, diagnostic } = require(join(release, 'storage.js'));
  if (driver() !== 'mysql') throw new Error('Automatic updates require MySQL or MariaDB.');
  const server = require(join(release, 'app.js'));
  const { ready } = require(join(release, 'server.js'));

  // Observe the real request without changing the response or bypassing Basic
  // auth. An old worker, a proxy or a 401 alone cannot confirm this release.
  const marker = join(state, 'ready-' + attempt);
  if (!fs.existsSync(marker)) {
    server.on('request', function probe(req, res) {
      if (req.url !== '/health?deploy=' + attempt) return;
      const expected = process.env.CALMAPIT_STAGE_PASSWORD ? 401 : 200;
      res.once('finish', async () => {
        if (res.statusCode !== expected) return;
        try {
          await ready();
          fs.writeFileSync(marker, sha, { mode: 0o600 });
          server.off('request', probe);
        } catch (error) {
          console.error('Deployment check failed.', diagnostic(error));
        }
      });
    });
  }
}

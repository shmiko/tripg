const { createReadStream, readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { openStore, diagnostic } = require('./storage');
const { ApiError, browser, readTrips, saveTrips, authenticate } = require('./auth');
const { openMail } = require('./mail');

const BODY_LIMIT = 2 * 1024 * 1024;
const MIME = new Map(Object.entries({
  json: 'application/json; charset=utf-8', html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif', woff2: 'font/woff2', woff: 'font/woff', ico: 'image/x-icon'
}));

// Index build output only. Request paths never become filesystem paths.
function staticFiles(dist) {
  const files = new Map();
  function visit(prefix) {
    for (const entry of readdirSync(join(dist, prefix), { withFileTypes: true })) {
      const name = entry.name;
      if (name.startsWith('.')) continue;
      if (!prefix && !['index.html', 'classic.html', 'favicon.svg', 'assets', 'images'].includes(name)) continue;
      const path = prefix + '/' + name;
      if (entry.isDirectory()) visit(path);
      const type = MIME.get(name.split('.').pop().toLowerCase());
      if (entry.isFile() && type) files.set(path, { path: join(dist, path), type });
    }
  }
  try {
    visit('');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error; // API-only during frontend development
  }
  if (files.has('/index.html')) files.set('/', files.get('/index.html'));
  return files;
}

// Resolve the script actually referenced by the homepage. A deployment
// directory can still contain assets from an earlier build.
function frontendBuild(files) {
  const index = files.get('/');
  if (!index) return null;
  const html = readFileSync(index.path, 'utf8');
  const id = html.match(/<script\b[^>]*\bsrc=["'](?:\.\/|\/)?assets\/index-([\w-]+)\.js["']/)?.[1];
  return id && files.has('/assets/index-' + id + '.js') ? id : null;
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
const text = (s, max) => typeof s === 'string' && s.length <= max;
const required = (s, max) => text(s, max) && s.trim().length > 0;
const integer = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
const record = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
function validList(list, max, check) {
  if (!Array.isArray(list) || list.length > max) return false;
  const ids = new Set();
  for (const item of list) {
    if (!record(item) || !required(item.id, 128) || ids.has(item.id) || !check(item)) return false;
    ids.add(item.id);
  }
  return true;
}

function validPlace(item) {
  return required(item.title, 200) && integer(item.duration, 1440) && text(item.location, 300) &&
    text(item.notes, 5000) && text(item.kind, 80) && text(item.image, 500) &&
    ((item.lat === null && item.lng === null) ||
     (Number.isFinite(item.lat) && Math.abs(item.lat) <= 90 &&
      Number.isFinite(item.lng) && Math.abs(item.lng) <= 180));
}

const TRIP_KEYS = new Set(['id', 'title', 'destination', 'start', 'end', 'travellers', 'activities',
  'archived', 'checklist', 'savedPlaces']);
function validTrip(trip) {
  return Object.keys(trip).every(key => TRIP_KEYS.has(key)) &&
    (trip.archived === undefined || typeof trip.archived === 'boolean') &&
    (trip.savedPlaces === undefined || validList(trip.savedPlaces, 300, item =>
      Object.keys(item).length === 9 && validPlace(item))) &&
    (trip.checklist === undefined || validList(trip.checklist, 100, item =>
      Object.keys(item).length === 3 && required(item.title, 150) && typeof item.done === 'boolean')) &&
    required(trip.title, 200) && required(trip.destination, 200) &&
    validDate(trip.start) && validDate(trip.end) && trip.start <= trip.end &&
    Date.parse(trip.end) - Date.parse(trip.start) < 90 * 86400000 && integer(trip.travellers, 99) &&
    validList(trip.activities, 1000, item =>
      Object.keys(item).length === 11 && validPlace(item) &&
      validDate(item.date) && item.date >= trip.start && item.date <= trip.end &&
      typeof item.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)
    );
}

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}
function fail(res, status, error) {
  json(res, status, { error });
}

function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin' || site === 'none';
  if (!req.headers.origin) return true;
  try {
    return new URL(req.headers.origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function api(req, res, store, action, mail) {
  if (!sameOrigin(req)) return fail(res, 403, 'Cross-origin requests are not allowed');
  const client = browser(req, res);
  if (req.method === 'GET' || req.method === 'HEAD') return json(res, 200, await readTrips(store, client, mail));
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(res, 415, 'Expected application/json');
  }
  const limit = action ? 4096 : BODY_LIMIT;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      return fail(res, 413, action ? 'Request exceeds 4 KiB' : 'Trip collection exceeds 2 MiB');
    }
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return fail(res, 400, 'Invalid JSON');
  }
  if (!record(data)) return fail(res, 400, 'Expected an object');
  if (action) {
    const result = await authenticate(store, client, action, data, req.socket.remoteAddress, mail);
    return json(res, 200, result);
  }
  if (!Number.isSafeInteger(data.revision) || data.revision < 0 || !validList(data.trips, 100, validTrip)) {
    return fail(res, 400, 'Invalid trip collection');
  }
  json(res, 200, await saveTrips(store, client, data));
}

function createHandler(store, dist = join(__dirname, 'dist'), mail = openMail()) {
  const files = staticFiles(dist);
  const build = frontendBuild(files);
  return function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Tile providers can identify this app without receiving private URL paths.
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.basemaps.cartocdn.com https://tile.openstreetmap.org"
    ].join('; '));
    const path = req.url.split('?', 1)[0];
    const action = /^\/api\/auth\/(login|register|logout|password|email|confirm|forgot|reset)$/.exec(path)?.[1];
    const collection = path === '/api/trips';
    const file = files.get(path);
    // The new design was previewed here. Browsers carry any #trip link along.
    if (path === '/concept.html' && ['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(302, { Location: './' });
      return res.end();
    }
    if (!file && !collection && !action && path !== '/health') return fail(res, 404, 'Not found');
    const allowed = action ? ['POST'] : collection ? ['GET', 'HEAD', 'PUT'] : ['GET', 'HEAD'];
    if (!allowed.includes(req.method)) {
      res.setHeader('Allow', allowed.join(', '));
      return fail(res, 405, 'Method not allowed');
    }
    if (path === '/health') {
      const includeBuild = new URLSearchParams(req.url.split('?')[1]).get('build') === '1';
      return store.health().then(() => json(res, 200, includeBuild ? { status: 'ok', build } : { status: 'ok' })).catch(error => {
        console.error('Database check failed.', diagnostic(error));
        fail(res, 503, 'Database unavailable');
      });
    }
    if (collection || action) {
      return api(req, res, store, action, mail).catch(error => {
        if (res.headersSent) return res.destroy();
        if (error instanceof ApiError) return fail(res, error.status, error.message);
        console.error('Planner API request failed', error.code);
        fail(res, 500, 'Could not access planner data');
      });
    }
    res.setHeader('Content-Type', file.type);
    createReadStream(file.path).on('error', () => {
      if (res.headersSent) return res.destroy();
      fail(res, 404, 'Not found');
    }).pipe(res);
  };
}

// Passenger needs listen() synchronously. Share one startup attempt among
// concurrent requests and allow a fresh attempt after a transient failure.
let pending;
function startup() {
  return pending ??= openStore().then(store => ({ store, serve: createHandler(store) }));
}
async function ready() {
  const { store } = await startup();
  await store.health();
}
function handler(req, res) {
  const attempt = startup();
  return attempt.then(({ serve }) => serve(req, res), error => {
    if (pending === attempt) {
      console.error('Planner startup failed.', diagnostic(error));
      pending = undefined;
    }
    res.setHeader('Cache-Control', 'no-store');
    fail(res, 503, 'Planner storage unavailable. Check the application log.');
  });
}

module.exports = { handler, createHandler, ready };

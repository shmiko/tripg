const { createReadStream, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { TripStore } = require('./db');

const BODY_LIMIT = 2 * 1024 * 1024;
const MIME = new Map(Object.entries({
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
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
      if (!prefix && !['index.html', 'favicon.svg', 'assets', 'images'].includes(name)) continue;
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

function validTrip(trip) {
  return Object.keys(trip).length === 7 && required(trip.title, 200) && required(trip.destination, 200) &&
    validDate(trip.start) && validDate(trip.end) && trip.start <= trip.end &&
    Date.parse(trip.end) - Date.parse(trip.start) < 90 * 86400000 && integer(trip.travellers, 99) &&
    validList(trip.activities, 1000, item =>
      Object.keys(item).length === 11 && required(item.title, 200) &&
      validDate(item.date) && item.date >= trip.start && item.date <= trip.end &&
      typeof item.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time) &&
      integer(item.duration, 1440) && text(item.location, 300) && text(item.notes, 5000) &&
      text(item.kind, 80) && text(item.image, 500) &&
      ((item.lat === null && item.lng === null) ||
       (Number.isFinite(item.lat) && Math.abs(item.lat) <= 90 &&
        Number.isFinite(item.lng) && Math.abs(item.lng) <= 180))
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

async function trips(req, res, store) {
  if (!sameOrigin(req)) return fail(res, 403, 'Cross-origin requests are not allowed');
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto']?.split(',')[0] === 'https' ||
    process.env.NODE_ENV === 'production';
  const name = secure ? '__Host-calmapit' : 'calmapit';
  const cookie = req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(name + '='));
  const owner = store.owner(cookie?.slice(name.length + 1));
  if (req.method !== 'PUT') {
    if (owner) return json(res, 200, store.read(owner));
    res.setHeader('Set-Cookie', name + '=' + store.newSession() +
      '; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000' + (secure ? '; Secure' : ''));
    return json(res, 200, { trips: null, revision: 0 });
  }
  if (!owner) return fail(res, 401, 'Reload the planner to start a session');
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(res, 415, 'Expected application/json');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      req.resume();
      return fail(res, 413, 'Trip collection exceeds 2 MiB');
    }
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return fail(res, 400, 'Invalid JSON');
  }
  if (!record(data) || !Number.isSafeInteger(data.revision) || data.revision < 0 ||
      !validList(data.trips, 100, validTrip)) {
    return fail(res, 400, 'Invalid trip collection');
  }
  if (!store.save(owner, data.revision, data.trips)) {
    return fail(res, 409, 'Trips changed elsewhere. Reload before editing.');
  }
  json(res, 200, { revision: data.revision + 1 });
}

function createHandler(store, dist = join(__dirname, 'dist')) {
  const files = staticFiles(dist);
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
    const api = path === '/api/trips';
    const file = files.get(path);
    if (!file && !api && path !== '/health') return fail(res, 404, 'Not found');
    if (!['GET', 'HEAD'].includes(req.method) && !(api && req.method === 'PUT')) {
      res.setHeader('Allow', api ? 'GET, HEAD, PUT' : 'GET, HEAD');
      return fail(res, 405, 'Method not allowed');
    }
    if (path === '/health') return json(res, 200, { status: 'ok' });
    if (api) {
      return trips(req, res, store).catch(error => {
        console.error('Trip storage request failed', error.code);
        if (!res.headersSent) fail(res, 500, 'Could not access trip storage');
      });
    }
    res.setHeader('Content-Type', file.type);
    createReadStream(file.path).on('error', () => {
      if (res.headersSent) return res.destroy();
      fail(res, 404, 'Not found');
    }).pipe(res);
  };
}

let serve;
function handler(req, res) {
  serve ??= createHandler(new TripStore());
  serve(req, res);
}

module.exports = { handler, createHandler };

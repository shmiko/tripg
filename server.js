const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Only these assets can be served. Never resolve a request against the project root.
const asset = name => readFileSync(join(__dirname, 'public', name));
const routes = new Map([
  ['/', ['text/html', asset('index.html')]],
  ['/status.css', ['text/css', asset('status.css')]],
  ['/status.js', ['text/javascript', asset('status.js')]],
  ['/health', ['application/json', JSON.stringify({ status: 'ok' })]]
]);

function handler(req, res) {
  const headers = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
  };
  function send(code, type, body) {
    res.writeHead(code, {
      ...headers,
      'Content-Type': type + '; charset=utf-8',
      'Content-Length': Buffer.byteLength(body)
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  }
  const route = routes.get(req.url.split('?', 1)[0]);
  if (!route) return send(404, 'application/json', '{"error":"Not found"}');
  if (!['GET', 'HEAD'].includes(req.method)) {
    headers.Allow = 'GET, HEAD';
    return send(405, 'application/json', '{"error":"Method not allowed"}');
  }
  send(200, ...route);
}

module.exports = { handler };

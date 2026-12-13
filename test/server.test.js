const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { handler } = require('../server');

const server = createServer(handler);
let base;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

test('health is live, uncached and discloses no configuration', async () => {
  const response = await fetch(base + '/health?test=1');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-type'), /^application\/json/);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('the deployment check and its assets load', async () => {
  for (const [path, type] of [['/', 'text/html'], ['/status.css', 'text/css'], ['/status.js', 'text/javascript']]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), type + '; charset=utf-8');
    assert.ok((await response.text()).length);
  }
});

test('HEAD returns the same content length without the body', async () => {
  const response = await fetch(base + '/health', { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-length'), String('{"status":"ok"}'.length));
  assert.equal(await response.text(), '');
});

test('unsupported methods return 405 and advertise allowed methods', async () => {
  const response = await fetch(base + '/health', { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
});

test('private files and unknown routes stay inaccessible', async () => {
  for (const path of ['/.env', '/.git/config', '/app.js', '/package.json', '/source.zip', '/missing']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found' });
  }
});

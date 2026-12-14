const { test } = require('node:test');
const assert = require('node:assert/strict');
const { driver, mysqlConfig, openStore, diagnostic } = require('../storage');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createHandler } = require('../server');

test('missing or ambiguous MySQL settings never create a fallback SQLite database', async () => {
  assert.equal(driver({ CALMAPIT_DB: ':memory:' }), 'sqlite');
  assert.equal(driver({ CALMAPIT_DB_DRIVER: 'MariaDB' }), 'mysql');
  assert.equal(driver({ CALMAPIT_DB_HOST: '127.0.0.1' }), 'mysql');
  assert.throws(() => driver({ CALMAPIT_DB_DRIVER: 'mylsq' }));
  assert.throws(() => driver({ CALMAPIT_DB_DRIVER: 'sqlite', CALMAPIT_DB_USER: 'foo' }));
  await assert.rejects(openStore({ CALMAPIT_DB_DRIVER: 'mysql' }), /CALMAPIT_DB_NAME/);
  assert.throws(() => mysqlConfig({ CALMAPIT_DB_PORT: '65536' }), /CALMAPIT_DB_PORT/);
  assert.throws(() => mysqlConfig({ CALMAPIT_DB_NAME: 'x', CALMAPIT_DB_USER: 'y' }), /CALMAPIT_DB_PASSWORD/);
});

test('database credentials are preserved and errors do not echo them', () => {
  const env = { CALMAPIT_DB_NAME: 'planner', CALMAPIT_DB_USER: 'owner', CALMAPIT_DB_PASSWORD: ' sample #% $ ',
    CALMAPIT_DB_TLS: '1', CALMAPIT_DB_PORT: '3307' };
  const config = mysqlConfig(env);
  assert.equal(config.password, env.CALMAPIT_DB_PASSWORD);
  assert.equal(config.port, 3307);
  assert.equal(config.multipleStatements, false);
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(config.ssl.verifyIdentity, true);
  assert.equal(config.charset, 'utf8mb4');
  assert.equal(diagnostic({ code: 'ER_ACCESS_DENIED_ERROR', message: env.CALMAPIT_DB_PASSWORD }),
    'Check your database username, password and host.');
});

test('a failed storage check returns 503 without credentials', async t => {
  const handler = createHandler({ async health() { throw new Error('sensitive details'); } });
  const server = createServer(handler).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/health');
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'Database unavailable' });
});

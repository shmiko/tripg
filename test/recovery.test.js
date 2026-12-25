const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { createHandler } = require('../server');
const { TripStore } = require('../db');
const { mailConfig, openMail } = require('../mail');

const store = new TripStore(':memory:');
const sent = [];
let broken = false;
const mail = {
  url: 'https://planner.example/',
  send: async (to, subject, text) => {
    if (broken) throw Object.assign(new Error('to ' + to), { code: 'ECONNECTION' });
    sent.push({ to, subject, text });
  }
};
const server = createServer(createHandler(store, undefined, mail));
const silent = createServer(createHandler(store, undefined, null));
let base;
before(async () => {
  for (const s of [server, silent]) {
    s.listen(0, '127.0.0.1');
    await once(s, 'listening');
  }
  base = 'http://127.0.0.1:' + server.address().port + '/api/';
});
after(() => {
  server.close();
  silent.close();
  store.close();
});

const password = 'test-only first password';
const next = 'test-only second password';

class Browser {
  cookies = new Map();
  async request(path, data, headers = {}) {
    const response = await fetch(base + path, {
      method: data ? 'POST' : 'GET',
      headers: {
        cookie: [...this.cookies].map(pair => pair.join('=')).join('; '),
        'content-type': 'application/json', ...headers
      },
      body: data && JSON.stringify({ scope: this.scope, ...data })
    });
    for (const value of response.headers.getSetCookie()) {
      const [name, token] = value.split(';')[0].split('=');
      if (token) this.cookies.set(name, token);
      else this.cookies.delete(name);
    }
    return { status: response.status, body: await response.json() };
  }
  async read() {
    const { body } = await this.request('trips');
    this.scope = body.scope;
    return body;
  }
  async auth(action, data = {}, expected = 200) {
    const { status, body } = await this.request('auth/' + action, data);
    assert.equal(status, expected, JSON.stringify(body));
    return body;
  }
}

async function visitor() {
  const b = new Browser();
  await b.read();
  return b;
}
// Some email leaves after the reply.
async function inbox(address, count = 1) {
  for (let i = 0; i < 100 && sent.filter(m => m.to === address).length < count; i++) await sleep(5);
  const messages = sent.filter(m => m.to === address);
  assert.equal(messages.length, count);
  return messages.at(-1);
}
const tokens = message => Array.from(message.text.matchAll(/#(?:confirm|reset)\/([\w-]{43})\b/g), m => m[1]);
async function member(username, email) {
  const b = await visitor();
  await b.auth('register', { username, password, email });
  await b.read();
  if (email) await b.auth('confirm', { token: tokens(await inbox(email))[0] });
  store.db.exec('DELETE FROM auth_limits');
  return b;
}

test('a confirmed email resets the password once and signs out every other device', async () => {
  const owner = await visitor();
  await owner.auth('register', { username: 'Traveller', password, email: ' Me@Example.com ' });
  let state = await owner.read();
  assert.deepEqual(state.recovery, { email: null, pending: 'me@example.com' });
  const confirmation = await inbox('me@example.com');
  assert.match(confirmation.text, /^https:\/\/planner\.example\/#confirm\/[\w-]{43}$/m);

  // Until it is confirmed, the address may belong to a stranger.
  const lost = await visitor();
  await lost.auth('forgot', { email: 'me@example.com' });
  await sleep(30);
  assert.equal(sent.length, 1);

  const [token] = tokens(confirmation);
  await lost.auth('reset', { token, password: next }, 410);
  await lost.auth('confirm', { token });
  await lost.auth('confirm', { token }, 410);
  state = await owner.read();
  assert.deepEqual(state.recovery, { email: 'me@example.com', pending: null });

  await lost.auth('forgot', { email: 'ME@example.com' });
  const [link] = tokens(await inbox('me@example.com', 2));
  assert.ok(!JSON.stringify(store.db.prepare('SELECT * FROM mail_links').all()).includes(link));
  await lost.auth('confirm', { token: link }, 410);
  await lost.auth('reset', { token: link, password: 'short' }, 400);
  await lost.auth('reset', { token: link, password: next });
  assert.equal((await lost.read()).user.username, 'Traveller');
  assert.equal((await owner.read()).user, null);

  const again = await visitor();
  await again.auth('reset', { token: link, password }, 410);
  await again.auth('login', { username: 'traveller', password }, 401);
  await again.auth('login', { username: 'traveller', password: next });
});

test('unknown, malformed and repeated addresses reveal nothing and send nothing', async () => {
  await member('Known', 'known@example.com');
  const b = await visitor();
  const before = sent.length;
  assert.deepEqual(await b.auth('forgot', { email: 'nobody@example.com' }), { ok: true });
  for (const email of ['', 'a', 'a@b', 'a@b.com, c@d.com', 'a@b.com\r\nBcc: c@d.com', 'é@example.com', 'x'.repeat(250) + '@b.com', 5, null]) {
    await b.auth('forgot', { email }, 400);
  }
  await sleep(30);
  assert.equal(sent.length, before);
  // Known and unknown addresses reach the same limit.
  for (const email of ['known@example.com', 'nobody2@example.com']) {
    for (let i = 0; i < 3; i++) await b.auth('forgot', { email });
    await b.auth('forgot', { email }, 429);
  }
  await inbox('known@example.com', 4);
  store.db.exec('DELETE FROM auth_limits');
});

test('links end when they expire, the password changes or the email changes', async () => {
  const b = await member('Links', 'links@example.com');
  const lost = await visitor();
  const ask = async count => {
    await lost.auth('forgot', { email: 'links@example.com' });
    return tokens(await inbox('links@example.com', count))[0];
  };
  let token = await ask(2);
  store.db.exec('UPDATE mail_links SET expires = 1');
  await lost.auth('reset', { token, password: next }, 410);

  token = await ask(3);
  await b.auth('password', { currentPassword: password, password: next });
  await b.read();
  await lost.auth('reset', { token, password }, 410);

  token = await ask(4);
  await b.auth('email', { email: '', currentPassword: next });
  assert.deepEqual((await b.read()).recovery, { email: null, pending: null });
  await lost.auth('reset', { token, password }, 410);
  for (const bad of [undefined, '', 'x'.repeat(43), {}]) await lost.auth('reset', { token: bad, password }, 410);
  store.db.exec('DELETE FROM auth_limits');
});

test('changing the email needs the password and keeps the old one until confirmed', async () => {
  const b = await member('Mover', 'old@example.com');
  await b.auth('email', { email: 'new@example.com', currentPassword: 'not the password' }, 401);
  await b.auth('email', { email: 'new@example.com' }, 400);
  await (await visitor()).auth('email', { email: 'new@example.com', currentPassword: password }, 409);
  await b.auth('email', { email: 'typo@example.com', currentPassword: password });
  await b.auth('email', { email: 'new@example.com', currentPassword: password });
  assert.deepEqual((await b.read()).recovery, { email: 'old@example.com', pending: 'new@example.com' });
  await b.auth('confirm', { token: tokens(await inbox('typo@example.com'))[0] }, 410);
  await b.auth('confirm', { token: tokens(await inbox('new@example.com'))[0] });
  assert.deepEqual((await b.read()).recovery, { email: 'new@example.com', pending: null });
  store.db.exec('DELETE FROM auth_limits');
});

test('one address can recover several accounts, each with its own link', async () => {
  await member('ShareA', 'share@example.com');
  const b = await visitor();
  await b.auth('register', { username: 'ShareB', password, email: 'share@example.com' });
  await b.read();
  await b.auth('confirm', { token: tokens(await inbox('share@example.com', 2))[0] });
  const lost = await visitor();
  await lost.auth('forgot', { email: 'share@example.com' });
  const message = await inbox('share@example.com', 3);
  assert.match(message.text, /for ShareA:[^]*for ShareB:/);
  await lost.auth('reset', { token: tokens(message)[1], password: next });
  assert.equal((await lost.read()).user.username, 'ShareB');
  // Using a link while signed in moves this browser to that account.
  await lost.auth('reset', { token: tokens(message)[0], password: next });
  assert.equal((await lost.read()).user.username, 'ShareA');
  store.db.exec('DELETE FROM auth_limits');
});

test('two requests cannot use one reset link', async () => {
  await member('Twice', 'twice@example.com');
  const people = [await visitor(), await visitor()];
  await people[0].auth('forgot', { email: 'twice@example.com' });
  const [token] = tokens(await inbox('twice@example.com', 2));
  const results = await Promise.all(people.map(p => p.request('auth/reset', { token, password: next })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 410]);
});

test('a mail failure is reported when adding an email, without losing a new account', async t => {
  const log = t.mock.method(console, 'error', () => {});
  broken = true;
  const b = await visitor();
  await b.auth('register', { username: 'NoMail', password, email: 'down@example.com' });
  assert.equal((await b.read()).user.username, 'NoMail');
  await b.auth('email', { email: 'down@example.com', currentPassword: password }, 502);
  broken = false;
  assert.ok(log.mock.callCount() >= 2);
  assert.ok(!JSON.stringify(log.mock.calls.map(c => c.arguments)).includes('down@'));
});

test('without mail settings recovery is hidden and unavailable', async () => {
  const url = 'http://127.0.0.1:' + silent.address().port + '/api/';
  const response = await fetch(url + 'trips');
  assert.equal('recovery' in await response.json(), false);
  const forgot = await fetch(url + 'auth/forgot', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"a@example.com"}'
  });
  assert.equal(forgot.status, 404);
});

test('mail settings are checked, and mistakes only turn the feature off', t => {
  const env = {
    CALMAPIT_URL: 'https://planner.example', CALMAPIT_SMTP_HOST: 'mail.example',
    CALMAPIT_SMTP_USER: 'no-reply@planner.example', CALMAPIT_SMTP_PASSWORD: 'secret'
  };
  assert.equal(mailConfig({}), null);
  const config = mailConfig(env);
  assert.equal(config.url, 'https://planner.example/');
  assert.equal(config.transport.secure, true);
  assert.equal(config.from.address, 'no-reply@planner.example');
  assert.equal(mailConfig({ ...env, CALMAPIT_SMTP_PORT: '587' }).transport.requireTLS, true);
  assert.throws(() => mailConfig({ ...env, CALMAPIT_URL: 'http://planner.example' }), /https/);
  assert.throws(() => mailConfig({ ...env, CALMAPIT_SMTP_PORT: 'x' }), /PORT/);
  const log = t.mock.method(console, 'error', () => {});
  assert.equal(openMail({ CALMAPIT_URL: 'https://planner.example', CALMAPIT_SMTP_PASSWORD: 'secret' }), null);
  assert.match(log.mock.calls[0].arguments[0], /CALMAPIT_SMTP_HOST, CALMAPIT_SMTP_USER/);
  assert.doesNotMatch(log.mock.calls[0].arguments[0], /secret/);
});

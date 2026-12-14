const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const SESSION_TTL = 30 * 86400;
const GUEST_TTL = 365 * 86400;
const derive = promisify(scrypt);
// 32 MiB per operation. Bound work in flight on shared hosting.
const SCRYPT = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const dummySalt = randomBytes(16);
let running = 0;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fingerprint = token => createHash('sha256').update(token).digest('hex');
function browser(req, res) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto']?.split(',')[0] === 'https' ||
    process.env.NODE_ENV === 'production';
  const name = secure ? '__Host-calmapit' : 'calmapit';
  const attrs = '; Path=/; HttpOnly; SameSite=Strict' + (secure ? '; Secure' : '');
  const cookies = req.headers.cookie?.split(/;\s*/) || [];
  const read = key => cookies.find(c => c.startsWith(key + '='))?.slice(key.length + 1);
  function set(key, value, seconds) {
    res.appendHeader('Set-Cookie', key + '=' + value + attrs + '; Max-Age=' + seconds);
  }
  const token = read(name + '-auth');
  return {
    guest: read(name),
    digest: token && /^[\w-]{43}$/.test(token) ? fingerprint(token) : null,
    setGuest: value => set(name, value, GUEST_TTL),
    setAccount: value => set(name + '-auth', value, value ? SESSION_TTL : 0)
  };
}

function readTrips(store, client) {
  return store.transaction(async tx => {
    let identity = await tx.identity(client.guest, client.digest);
    if (!identity) {
      const guest = store.newSession();
      identity = await tx.identity(guest, null);
      client.setGuest(guest);
    }
    const { owner, user, scope } = identity;
    return { ...await tx.read(owner), user, scope };
  }, false);
}

async function requireScope(tx, client, scope) {
  const identity = await tx.identity(client.guest, client.digest);
  if (!identity && !scope) throw new ApiError(401, 'Reload the planner to start a session.');
  if (!identity || scope !== identity.scope) {
    throw new ApiError(409, 'Your session changed. Reload before continuing.');
  }
  return identity;
}

function saveTrips(store, client, data) {
  return store.transaction(async tx => {
    const { owner } = await requireScope(tx, client, data.scope);
    if (!await tx.save(owner, data.revision, data.trips)) {
      throw new ApiError(409, 'Trips changed elsewhere. Reload before editing.');
    }
    return { revision: data.revision + 1 };
  });
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new ApiError(400, 'Use a password with 12–128 characters.');
  }
}

async function verifyAndHash(action, account, data) {
  if (running >= 2) throw new ApiError(429, 'The server is busy. Please try again shortly.');
  running++;
  try {
    if (action !== 'register') {
      const supplied = action === 'password' ? data.currentPassword : data.password;
      // Unknown users still incur the same password verification work.
      const actual = await derive(supplied, account?.salt || dummySalt, 32, SCRYPT);
      if (!account || !timingSafeEqual(actual, account.password_hash)) {
        throw new ApiError(401, action === 'password' ? 'Incorrect current password.' : 'Incorrect username or password.');
      }
    }
    if (action === 'login') return {};
    const salt = randomBytes(16);
    return { salt, hash: await derive(data.password, salt, 32, SCRYPT) };
  } finally {
    running--;
  }
}

async function authenticate(store, client, action, data, ip) {
  const current = await store.transaction(tx => requireScope(tx, client, data.scope), false);
  if (Boolean(current.user) !== (action === 'logout' || action === 'password')) {
    throw new ApiError(409, current.user ? 'Sign out before switching accounts.' : 'Sign in first.');
  }
  if (action === 'logout') {
    await store.transaction(async tx => {
      await requireScope(tx, client, data.scope);
      await tx.revoke(client.digest);
    });
    client.setAccount('');
    return { ok: true };
  }
  const username = current.user?.username ?? data.username;
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
    throw new ApiError(400, 'Use 3–24 letters, digits or underscores for your username.');
  }
  checkPassword(data.password);
  if (action === 'password') {
    checkPassword(data.currentPassword);
    if (data.password === data.currentPassword) throw new ApiError(400, 'Choose a different password.');
  }
  if (!await store.allowAttempt(ip, username, action === 'register')) {
    throw new ApiError(429, 'Too many attempts. Try again in 10 minutes.');
  }

  const account = await store.transaction(tx => tx.account(username), false);
  const { salt, hash } = await verifyAndHash(action, account, data);
  const newToken = randomBytes(32).toString('base64url');
  const newGuest = store.newSession();
  await store.transaction(async tx => {
    // The cookie may have been claimed or revoked during async scrypt.
    await requireScope(tx, client, data.scope);
    let owner;
    if (action === 'register') {
      owner = 'account:' + randomBytes(32).toString('base64url');
      if (!await tx.register(owner, username, salt, hash)) {
        throw new ApiError(409, 'That username is already in use.');
      }
      await tx.moveGuest(current.owner, owner);
    } else {
      if ((await tx.account(username))?.version !== account.version) {
        throw new ApiError(409, 'Your password changed. Sign in again.');
      }
      owner = account.owner;
      if (action === 'password') {
        await tx.changePassword(owner, salt, hash);
      } else {
        // Signing in rotates the guest cookie but keeps its plans separate.
        await tx.moveGuest(current.owner, await tx.owner(newGuest));
      }
    }
    await tx.issueSession(owner, fingerprint(newToken), SESSION_TTL);
  });
  client.setAccount(newToken);
  if (action !== 'password') client.setGuest(newGuest);
  return { ok: true };
}

module.exports = { ApiError, browser, readTrips, saveTrips, authenticate };

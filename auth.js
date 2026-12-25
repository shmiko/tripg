// There is no sign-in. Each browser holds a signed cookie for its own trips.
const { createHash, randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const GUEST_TTL = 365 * 86400;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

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
    // Left over from when the planner had accounts.
    session: token && /^[\w-]{43}$/.test(token) ? createHash('sha256').update(token).digest('hex') : null,
    setGuest: value => set(name, value, GUEST_TTL),
    clearSession: () => set(name + '-auth', '', 0)
  };
}

// Copy an account's trips in beside this browser's own. The account keeps its
// copy, so another signed-in browser gets them too.
async function bringTrips(tx, account, owner) {
  const { trips } = await tx.read(account);
  if (!trips?.length) return;
  const { trips: own, revision } = await tx.read(owner);
  const ids = new Set(trips.map(trip => trip.id));
  const extra = (own || []).filter(trip => !trips.some(other => isDeepStrictEqual(other, trip)))
    .map(trip => ids.has(trip.id) ? { ...trip, id: randomUUID() } : trip);
  await tx.save(owner, revision, [...trips, ...extra]);
}

function readTrips(store, client) {
  return store.transaction(async tx => {
    let token = client.guest;
    let owner = await tx.owner(token);
    if (!owner) {
      token = store.newSession();
      owner = await tx.owner(token);
    }
    if (client.session) {
      const account = await tx.session(client.session);
      if (account) await bringTrips(tx, account, owner);
      client.clearSession();
    }
    // Each visit renews the cookie, which is the only way back to these trips.
    client.setGuest(token);
    return { ...await tx.read(owner), scope: store.signature('guest:' + owner) };
  }, Boolean(client.session));
}

function saveTrips(store, client, data) {
  return store.transaction(async tx => {
    const owner = await tx.owner(client.guest);
    if (!owner && !data.scope) throw new ApiError(401, 'Reload the planner to start a session.');
    if (!owner || data.scope !== store.signature('guest:' + owner)) {
      throw new ApiError(409, 'Your session changed. Reload before continuing.');
    }
    if (!await tx.save(owner, data.revision, data.trips)) {
      throw new ApiError(409, 'Trips changed elsewhere. Reload before editing.');
    }
    return { revision: data.revision + 1 };
  });
}

module.exports = { ApiError, browser, readTrips, saveTrips };

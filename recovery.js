// Confirming a recovery email and resetting a forgotten password.
const { createHash, randomBytes } = require('node:crypto');
const { ApiError } = require('./errors');

const HOUR = 3600;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/;
const digest = token => createHash('sha256').update(token).digest('hex');

function checkEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) {
    throw new ApiError(400, 'Enter a full email address, like name@example.com.');
  }
  return email;
}

// Someone else's inbox is on the receiving end, so allow far fewer than sign-ins.
async function allowEmail(store, ip, email) {
  if (!await store.allowAttempt(ip, 'mail:' + email, false, 3)) {
    throw new ApiError(429, 'We’ve sent several emails there already. Try again in 10 minutes.');
  }
}

// Only a digest is stored. Links carry the account version, so changing the
// password by any route ends every link sent before it.
async function addLink(tx, kind, account, email) {
  const token = randomBytes(32).toString('base64url');
  await tx.addLink(digest(token), kind, account, email, kind === 'reset' ? HOUR : 48 * HOUR);
  return token;
}

async function findLink(tx, kind, token) {
  const link = typeof token === 'string' && /^[\w-]{43}$/.test(token) && await tx.link(digest(token), kind);
  if (!link) throw new ApiError(410, 'This link has expired or was already used. Ask for a new one.');
  return link;
}

// The token sits after the #, which browsers keep out of server logs.
function sendConfirmation(mail, username, email, token) {
  return mail.send(email, 'Confirm your email for CALMAPIT', [
    `Confirm this address so you can reset the password for ${username} if you ever forget it:`,
    `${mail.url}#confirm/${token}`,
    'The link works for 48 hours. If you didn’t ask for this, ignore this email and nothing will change.'
  ].join('\n\n'));
}

async function forgot(store, mail, email) {
  const links = await store.transaction(async tx => {
    const found = [];
    for (const account of await tx.accountsByEmail(email)) {
      found.push({ username: account.username, token: await addLink(tx, 'reset', account, email) });
    }
    return found;
  });
  if (!links.length) return;
  await mail.send(email, 'Reset your CALMAPIT password', [
    ...links.map(({ username, token }) => `Choose a new password for ${username}:\n${mail.url}#reset/${token}`),
    (links.length > 1 ? 'Each link works' : 'The link works') +
      ' once, for one hour. If you didn’t ask for this, ignore this email and your password stays the same.'
  ].join('\n\n'));
}

function logMailError(error) {
  // Mail errors can quote the recipient. Keep addresses out of the log.
  console.error('An email could not be sent.', error.code || error.name);
}

module.exports = { checkEmail, allowEmail, addLink, findLink, sendConfirmation, forgot, logMailError };

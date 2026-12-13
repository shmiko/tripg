// Optional second boundary for a private staging deployment. Use only behind HTTPS.
const { createHash, timingSafeEqual } = require('node:crypto');
const digest = value => createHash('sha256').update(value).digest();

function staging(handler, password = process.env.CALMAPIT_STAGE_PASSWORD) {
  if (password == null || password === '') return handler;
  if (password.trim().length < 16) throw new Error('Use at least 16 characters for CALMAPIT_STAGE_PASSWORD.');
  const expected = digest('calmapit:' + password);
  return function gated(req, res) {
    const basic = /^Basic (\S+)$/i.exec(req.headers.authorization || '');
    if (basic && timingSafeEqual(digest(Buffer.from(basic[1], 'base64')), expected)) {
      return handler(req, res);
    }
    res.writeHead(401, {
      'WWW-Authenticate': 'Basic realm="CALMAPIT staging", charset="UTF-8"',
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow'
    });
    res.end('Private staging site. Sign in to continue.');
  };
}
module.exports = { staging };

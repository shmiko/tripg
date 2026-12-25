// Email is optional. Without these settings the planner hides password reset.
function mailConfig(env = process.env) {
  const read = name => env['CALMAPIT_' + name]?.trim() || '';
  const required = ['URL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'];
  const missing = required.filter(name => !read(name));
  if (missing.length === required.length) return null;
  if (missing.length) throw new Error('Set ' + missing.map(name => 'CALMAPIT_' + name).join(', ') + '.');
  // Links must never be built from request headers, which a visitor can forge.
  const url = URL.canParse(read('URL')) ? new URL(read('URL')) : null;
  const local = host => ['localhost', '127.0.0.1'].includes(host);
  if (!url || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local(url.hostname)))) {
    throw new Error('Set CALMAPIT_URL to the full https:// address of the planner.');
  }
  const port = Number(read('SMTP_PORT') || 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid CALMAPIT_SMTP_PORT.');
  const secure = port === 465;
  const host = read('SMTP_HOST');
  return {
    url: url.origin + url.pathname.replace(/\/*$/, '/'),
    from: { name: 'CALMAPIT', address: read('MAIL_FROM') || read('SMTP_USER') },
    transport: {
      host, port, secure,
      // The password only travels encrypted, except within this machine.
      ...(!secure && (local(host) ? { ignoreTLS: true } : { requireTLS: true })),
      auth: { user: read('SMTP_USER'), pass: env.CALMAPIT_SMTP_PASSWORD },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
      disableFileAccess: true, disableUrlAccess: true
    }
  };
}

// A mail problem must not take the planner down with it.
function openMail(env = process.env) {
  try {
    const config = mailConfig(env);
    if (!config) return null;
    const transport = require('nodemailer').createTransport(config.transport);
    return {
      url: config.url,
      check: () => transport.verify(),
      send: (to, subject, text) => transport.sendMail({
        from: config.from, to: { name: '', address: to }, subject, text,
        headers: { 'Auto-Submitted': 'auto-generated' }
      })
    };
  } catch (error) {
    console.error('Password reset is off. ' + (error.code === 'MODULE_NOT_FOUND' ?
      'Run NPM Install in the application root.' : error.message));
    return null;
  }
}

module.exports = { mailConfig, openMail };

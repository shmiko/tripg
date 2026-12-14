// The cPanel distribution defaults to MySQL. Source checkouts on modern Node
// keep their existing SQLite database unless MySQL is explicitly configured.
function driver(env = process.env) {
  const mysqlFields = Object.keys(env).some(k => /^CALMAPIT_DB_(HOST|PORT|NAME|USER|PASSWORD|SOCKET|TLS)$/.test(k));
  const selected = (env.CALMAPIT_DB_DRIVER ?? (mysqlFields ? 'mysql' :
    env.CALMAPIT_DB ? 'sqlite' : require('./package.json').calmapitDefaultDriver || 'sqlite')).trim().toLowerCase();
  if (selected === 'mysql' || selected === 'mariadb') return 'mysql';
  if (selected !== 'sqlite') throw new Error('Set CALMAPIT_DB_DRIVER to mysql, mariadb or sqlite.');
  if (mysqlFields) throw new Error('Remove MySQL settings before selecting SQLite.');
  return 'sqlite';
}

function mysqlConfig(env = process.env) {
  function required(name) {
    const value = env['CALMAPIT_DB_' + name];
    if (!value?.trim()) throw new Error('Set CALMAPIT_DB_' + name + ' in your Node application environment.');
    return name === 'PASSWORD' ? value : value.trim();
  }
  const port = Number(env.CALMAPIT_DB_PORT || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid CALMAPIT_DB_PORT.');
  const host = env.CALMAPIT_DB_HOST?.trim() || '127.0.0.1';
  const socketPath = env.CALMAPIT_DB_SOCKET?.trim();
  const tls = env.CALMAPIT_DB_TLS;
  if (tls && !['0', '1'].includes(tls)) throw new Error('Set CALMAPIT_DB_TLS to 1 or 0.');
  return {
    host, port, ...(socketPath && { socketPath }),
    database: required('NAME'), user: required('USER'), password: required('PASSWORD'),
    charset: 'utf8mb4', connectTimeout: 8000, multipleStatements: false,
    ...(tls === '1' && { ssl: { rejectUnauthorized: true, verifyIdentity: true } })
  };
}

async function openStore(env = process.env) {
  if (driver(env) === 'mysql') {
    const config = mysqlConfig(env);
    return require('./mysql').connect(config);
  }
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) {
    throw new Error('Set CALMAPIT_DB_DRIVER=mysql and database credentials. SQLite needs Node 22.13+ or 24.');
  }
  return new (require('./db').TripStore)(env.CALMAPIT_DB);
}

function diagnostic(error) {
  const hints = {
    MODULE_NOT_FOUND: 'Run NPM Install in the application root to install mysql2.',
    ER_ACCESS_DENIED_ERROR: 'Check your database username, password and host.',
    ER_DBACCESS_DENIED_ERROR: 'Assign the database user to this database in cPanel.',
    ER_BAD_DB_ERROR: 'Create the database first and check the full name including its cPanel prefix.',
    ER_TABLEACCESS_DENIED_ERROR: 'Check CREATE, REFERENCES, SELECT, INSERT, UPDATE and DELETE privileges.',
    ECONNREFUSED: 'Check the MySQL host, port or socket.',
    ENOTFOUND: 'Check the MySQL hostname.',
    ETIMEDOUT: 'The database did not respond. Check the host and port.',
    ER_CON_COUNT_ERROR: 'The database connection limit has been reached.'
  };
  if (hints[error.code]) return hints[error.code];
  if (error.code && /^[A-Z0-9_]+$/.test(error.code)) return 'Database or runtime error ' + error.code;
  if (/^(Set CALMAPIT_|Invalid CALMAPIT_|Remove MySQL|MySQL |SQLite )/.test(error.message)) return error.message;
  return 'Check the database configuration and application files.';
}
module.exports = { driver, mysqlConfig, openStore, diagnostic };

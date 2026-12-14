// Passenger can load this startup file with require(), so always call listen().
const { createServer } = require('node:http');
const { handler } = require('./server');
const { staging } = require('./staging');

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a TCP port from 1 to 65535.');
}

const server = createServer(staging(handler));
server.listen(port);
module.exports = server;

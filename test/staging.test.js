const { test } = require('node:test');
const assert = require('node:assert/strict');
const { staging } = require('../staging');
const { createServer } = require('node:http');
const { once } = require('node:events');

test('staging gate covers all endpoints when configured', async t => {
  const handler = (req,res) => res.end('ready');
  assert.equal(staging(handler,''),handler);
  assert.throws(()=>staging(handler,'short'),/16 characters/);
  const key = require('node:crypto').randomBytes(25).toString('hex');
  const server = createServer(staging(handler,key)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base = 'http://127.0.0.1:'+server.address().port;
  for (const path of ['/','/api/trips','/health','/health?build=1','/assets/example.js']){
    const response=await fetch(base+path);
    assert.equal(response.status,401);
    assert.match(response.headers.get('www-authenticate'),/^Basic/);
    const auth='Basic '+Buffer.from('calmapit:'+key).toString('base64');
    assert.equal(await (await fetch(base+path,{headers:{authorization:auth}})).text(),'ready');
  }
});

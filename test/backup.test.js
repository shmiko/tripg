const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { TripStore } = require('../db');
const { snapshot } = require('../scripts/backup');

test('backup includes WAL writes, restores the signing key and stays independent', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'calmapit-recovery-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const file = join(dir, 'original.sqlite');
  assert.throws(() => snapshot(''), /CALMAPIT_DB/);
  assert.throws(() => snapshot(file));
  assert.equal(existsSync(file), false);
  const live = new TripStore(file);
  t.after(() => live.close());
  await live.transaction(() => live.save('demo', 0, [{id:'trip-1'}]));
  const target = snapshot(file);
  await live.transaction(() => live.save('demo', 1, []));
  const copy = new TripStore(target);
  t.after(() => copy.close());
  assert.deepEqual(copy.read('demo').trips, [{id:'trip-1'}]);
  assert.deepEqual(live.read('demo').trips, []);
  assert.deepEqual(copy.key, live.key);
  assert.notEqual(snapshot(file), target);
});

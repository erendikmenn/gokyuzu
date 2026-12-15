// Local asset gate. CI without the generated fleet still runs the protocol,
// room, motion, session, policy and UI contract tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { onlineFleet, auditReplica, useExterior } from '../tools/assets/lib/online-fleet.mjs';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { PLANES } from '../src/online/protocol.js';

for (const ac of AIRCRAFT) assert.ok(PLANES.includes(ac.id), 'relay id ' + ac.id);
assert.deepEqual(PLANES.filter(useExterior), ['kaan', 'f35']);
const root = fileURLToPath(new URL('../', import.meta.url));
assert.throws(() => onlineFleet(root, ['../other']), /Unknown online aircraft/);
if (fs.existsSync(new URL('../assets/online/f16.glb', import.meta.url))) {
  const ids = AIRCRAFT.map((a) => a.id);
  for (const id of PLANES.filter(useExterior)) {
    if (!ids.includes(id) && fs.existsSync(new URL('../assets/online/' + id + '.glb', import.meta.url))) ids.push(id);
  }
  const all = onlineFleet(root, ids);
  for (const job of all) {
    const { triangles, draws } = auditReplica(job);
    if (useExterior(job.id)) {
      assert.equal(path.basename(job.source), job.id + '.glb');
      assert.ok(draws >= 4 && triangles >= 12000 && triangles <= 27000);
    }
    assert.ok(triangles > 200 && draws <= 5, job.file);
    assert.throws(() => auditReplica({ ...job, hash: 'stale' }), /stale/);
  }
  console.log('PASS verified source hashes, mobile budget and embedded-texture limits on ' + all.length + ' online replicas');
} else console.log('SKIP baked replicas (node tools/assets/online.mjs generates them)');

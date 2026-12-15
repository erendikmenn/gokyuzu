// Local asset gate. CI without the generated fleet still runs the protocol,
// room, motion, session, policy and UI contract tests.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { onlineFleet, auditReplica } from '../tools/assets/lib/online-fleet.mjs';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { PLANES } from '../src/online/protocol.js';

for (const ac of AIRCRAFT) assert.ok(PLANES.includes(ac.id), 'relay id ' + ac.id);
if (fs.existsSync(new URL('../assets/online/f16.glb', import.meta.url))) {
  const all = onlineFleet(fileURLToPath(new URL('../', import.meta.url)));
  for (const job of all) {
    const { triangles, draws } = auditReplica(job);
    assert.ok(triangles > 200 && draws <= 5, job.file);
    assert.throws(() => auditReplica({ ...job, hash: 'stale' }), /stale/);
  }
  console.log('PASS verified source hashes, mobile budget and embedded-texture limits on ' + all.length + ' online replicas');
} else console.log('SKIP baked replicas (node tools/assets/online.mjs generates them)');

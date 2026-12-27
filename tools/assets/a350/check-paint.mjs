// Run after build.py. The local variant must trip the existing public pack
// trademark scan even though all paint is vertex data in the usual GLB paths.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { glbJson } from '../lib/glb-contacts.mjs';
import { scanFile } from '../lib/public-liveries.mjs';

const local = process.argv.includes('--thy');
for (const suffix of ['', '_lod']) {
  const path = 'assets/aircraft/a350/a350' + suffix + '.glb';
  const bytes = readFileSync(new URL('../../../' + path, import.meta.url));
  const glb = glbJson(bytes);
  assert.equal(glb.scenes[glb.scene].extras?.localLivery, local ? 'Turkish Airlines' : undefined);
  const hits = scanFile(path, bytes);
  if (local) assert.ok(hits.some((s) => s.includes('Turkish')), path + ' missing local mark');
  else assert.deepEqual(hits, []);
  assert.equal(glb.images?.length ?? 0, 0);
  const draws = glb.meshes.flatMap((mesh) => mesh.primitives);
  const tris = draws.reduce((total, p) => total + glb.accessors[p.indices].count / 3, 0);
  // Preserve the pre-redesign cost in both exterior passes.
  assert.ok(tris <= (suffix ? 23754 : 186912), path + ' triangles ' + tris);
  assert.ok(draws.length <= (suffix ? 1 : 96), path + ' draws ' + draws.length);
  console.log('PASS', path, local ? 'local paint detected' : 'house paint', tris, 'triangles');
}

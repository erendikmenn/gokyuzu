import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOCAL_GROUND, localGroundQuality, localGroundRegion, setupLocalGround } from '../src/world-sf/mapexp.js';
import { createTerrainMaterial } from '../src/world-sf/terrain-material.js';

assert.equal(localGroundRegion({x:4073, z:-1581}), 'core');
// the three airports' runways (data/ist/runways.json reference points) load their own ground
assert.equal(localGroundRegion({x:-21449, z:-25853}), 'ltfm');
assert.equal(localGroundRegion({x:25012, z:15239}), 'ltfj');
assert.equal(localGroundRegion({x:-13300, z:5400}), 'ltba');
assert.equal(localGroundRegion({x:5200, z:-9000}), 'levent');
assert.equal(localGroundRegion({x:7700, z:5200}), 'kadikoy');
assert.equal(localGroundRegion({x:60000, z:0}), '');
// hysteresis: between two regions the loaded one stays until the other is 2 km nearer; out of reach of all: none
assert.equal(localGroundRegion({x:-1400, z:1500}), 'core');
assert.equal(localGroundRegion({x:-2000, z:1500}, 'core'), 'core');
assert.equal(localGroundRegion({x:-2000, z:1500}, 'bati'), 'bati');
assert.equal(localGroundRegion({x:-3500, z:1500}, 'core'), 'bati');
assert.equal(localGroundRegion({x:40000, z:13312}, 'ltfj'), 'ltfj');
assert.equal(localGroundRegion({x:40000, z:13312}), '');
// the centres are those of the packed squares, and the release build ships every one of them
const regions = fs.readFileSync(new URL('../tools/mapexp/regions.py', import.meta.url), 'utf8');
const dist = fs.readFileSync(new URL('../tools/deploy/build_dist.mjs', import.meta.url), 'utf8');
const shipped = /const LOCAL_GROUND = \[([^\]]*)\]/.exec(dist)[1].match(/\w+/g);
assert.deepEqual([...shipped].sort(), Object.keys(LOCAL_GROUND).sort());
for (const [n, c] of Object.entries(LOCAL_GROUND)) {
  const f = new URL(`../assets/ist/daylight/${n}_rgb.json`, import.meta.url);
  assert.match(regions, new RegExp(`'${n}'`), `${n} in regions.py`);
  if (!fs.existsSync(f)) continue;   // (game files are not in git)
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.deepEqual([m.x0 + m.sizeX / 2, m.z0 + m.sizeZ / 2], c, `${n}: centre`);
}
assert.equal(localGroundQuality({id:'high', deviceClass:'desktop'}), true);
assert.equal(localGroundQuality({id:'medium', deviceClass:'desktop'}), false);
assert.equal(localGroundQuality({id:'ultra', deviceClass:'phone'}), false);
const shared = {};
const tick = setupLocalGround(shared, '/');
tick({x:0, z:0}, false);
assert.equal(shared.uExpOv0X.value.z, 0);
const m = createTerrainMaterial(shared, {}, {row:65});
assert.equal(m.defines.SF_LOCAL_GROUND, 1);
assert.equal(m.defines.MAPEXP, 2);
assert.equal(m.defines.SF_GEO_ROW, 65);
assert.equal(createTerrainMaterial({}, {}).defines.MAPEXP, undefined);

// The packed overlay is opaque: WebKit loses the colour under a near-zero alpha (the city read as sea in Safari).
for (const n of Object.keys(LOCAL_GROUND)) {
  const f = new URL(`../assets/ist/daylight/${n}_rgb.png`, import.meta.url);
  if (!fs.existsSync(f)) continue;   // (game files are not in git)
  assert.equal(fs.readFileSync(f)[25], 2, `${n}_rgb.png: PNG colour type 2 (RGB, no alpha)`);
}
const sh = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\nvoid main() {\n#include <map_fragment>\n}' };
m.onBeforeCompile(sh);
assert.match(sh.fragmentShader, /#ifdef SF_LOCAL_GROUND\s+float rcl = floor\(cls \/ 32\.0\)/, 'road class unpacked from R');
console.log('PASS streamed Istanbul detail zone, hysteresis, desktop gate and batched material');

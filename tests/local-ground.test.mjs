import assert from 'node:assert/strict';
import fs from 'node:fs';
import { localGroundQuality, localGroundRegion, setupLocalGround } from '../src/world-sf/mapexp.js';
import { createTerrainMaterial } from '../src/world-sf/terrain-material.js';

assert.equal(localGroundRegion({x:4073, z:-1581}), 'core');
assert.equal(localGroundRegion({x:-21449, z:-25853}), 'ltfm');
assert.equal(localGroundRegion({x:25012, z:15239}), '');
assert.equal(localGroundRegion({x:12900, z:0}), '');
assert.equal(localGroundRegion({x:12900, z:0}, 'core'), 'core');
assert.equal(localGroundRegion({x:15200, z:0}, 'core'), '');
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
for (const n of ['core', 'ltfm']) {
  const f = new URL(`../assets/ist/daylight/${n}_rgb.png`, import.meta.url);
  if (!fs.existsSync(f)) continue;   // (game files are not in git)
  assert.equal(fs.readFileSync(f)[25], 2, `${n}_rgb.png: PNG colour type 2 (RGB, no alpha)`);
}
const sh = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\nvoid main() {\n#include <map_fragment>\n}' };
m.onBeforeCompile(sh);
assert.match(sh.fragmentShader, /#ifdef SF_LOCAL_GROUND\s+float rcl = floor\(floor\(sfExpNear\.r \* 255\.0 \+ 0\.5\) \/ 32\.0\)/, 'road class unpacked from R');
assert.match(sh.fragmentShader, /#ifdef SF_LOCAL_GROUND\s+vec4 way = floor\(c \/ 32\.0\);\s+c -= 32\.0 \* way;/, 'the vote on the ground class leaves the road class out');
// where each part of the layer runs: no shortcut of the plain ground may enclose it (it was lost over all land for a while)
const inside = (part) => {
  const s = sh.fragmentShader.replace(/\/\/.*/g, ''), end = s.indexOf(part), open = [];
  assert.ok(end > 0, part);
  for (let i = s.indexOf('void main()'); i < end; i++) if (s[i] === '{') open.push(s.slice(Math.max(...[';', '{', '}'].map((c) => s.lastIndexOf(c, i - 1))) + 1, i).replace(/#.*/g, '').trim()); else if (s[i] === '}') open.pop();
  return open.filter((h) => h && h !== 'void main()');
};
assert.deepEqual(inside('sfExpSample(uExpOv0'), [], 'read for every pixel');
assert.deepEqual(inside('float onRoad ='), ['if (sfExpIn > 0.0)'], 'roads and parks');
assert.deepEqual(inside('float shoreW ='), ['if (sfLandA < 1.0 || uDebug > 0.5)', 'if (sfExpIn > 0.0)'], 'the shore, over all water');
console.log('PASS streamed Istanbul detail zone, hysteresis, desktop gate and batched material');

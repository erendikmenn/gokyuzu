import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOCAL_GROUND, localGroundQuality, localGroundRegion, localGroundTarget, setupLocalGround } from '../src/world-sf/mapexp.js';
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
// in flight the region is chosen 3 km ahead: from Atatürk the old town is there well before Hagia Sophia is reached
const fly = (at, seconds, dt = 0.1) => {   // -> the changes of region on the way: [second, region]
  const s = { x: NaN, z: NaN, dx: 0, dz: 0 }, out = []; let now = '';
  for (let t = 0; t < seconds; t += dt) { const r = localGroundRegion(localGroundTarget(s, at(t), dt), now); if (r !== now) out.push([t, now = r]); }
  return out;
};
{
  const A = [-13300, 5400], B = [470, 1870], d = Math.hypot(B[0]-A[0], B[1]-A[1]), v = 100;
  const way = fly((t) => ({ x: A[0]+(B[0]-A[0])*t*v/d, z: A[1]+(B[1]-A[1])*t*v/d }), d / v);
  assert.deepEqual(way.map((q) => q[1]), ['ltba', 'bati', 'core']);
  assert.ok(d - way[2][0] * v > 3000, `core ${Math.round(d - way[2][0] * v)} m before Hagia Sophia`);
  // a circle of 3 km over the border of two regions: at most one change per half turn
  const w = 100 / 3000, turn = 2 * Math.PI / w, ring = fly((t) => ({ x: -1536 + 3000*Math.cos(w*t), z: 1500 + 3000*Math.sin(w*t) }), 5 * turn);
  assert.ok(ring.length <= 11 && ring.every((q, i) => i < 2 || q[0] - ring[i-1][0] > turn / 4), `${ring.length} changes in five turns`);
  // standing still, stopping for a pause and jumping to another place
  const s = { x: NaN, z: NaN, dx: 0, dz: 0 };
  assert.deepEqual(localGroundTarget(s, { x: 5, z: 6 }, 0.1), { x: 5, z: 6 });
  for (let i = 1; i < 100; i++) localGroundTarget(s, { x: 5 + i * 10, z: 6 }, 0.1);
  const ahead = localGroundTarget(s, { x: 995, z: 6 }, 0);
  assert.ok(ahead.x > 3900 && Math.abs(ahead.z - 6) < 1, 'a paused flight keeps looking ahead');
  assert.deepEqual(localGroundTarget(s, { x: 20000, z: 6 }, 0.1), { x: 20000, z: 6 });
}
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
// the picture is on the card before it is drawn (64 MB: not in the frame that draws it first), and one that comes too late is let go
{
  const real = [globalThis.fetch, globalThis.createImageBitmap], pictures = [], uploads = [], settle = async (n = 0) => { for (let i = 0; i < 300 && (i < 3 || uploads.length < n); i++) await new Promise((r) => setTimeout(r, 10)); };
  globalThis.fetch = async (u) => new Response(String(u).includes('.json') ? JSON.stringify({ x0: 0, z0: 0, sizeX: 8192, sizeZ: 8192 }) : new Blob(['x']));
  globalThis.createImageBitmap = async () => { const p = { width: 4096, height: 4096, closed: false, close() { p.closed = true; } }; pictures.push(p); return p; };
  try {
    const shared = {}, go = setupLocalGround(shared, 'http://localhost/daylight/', (picture, like) => new Promise((done) => uploads.push({ picture, like, done, t: { gone: false, dispose() { this.gone = true; } } })));
    const empty = shared.uExpOv0.value;
    go({ x: 2048, z: 0 }, true); await settle(1);
    assert.equal(uploads.length, 1); assert.equal(uploads[0].picture, pictures[0]); assert.equal(uploads[0].like.anisotropy, 4);
    assert.equal(shared.uExpOv0.value, empty, 'drawn before it is on the card');
    go({ x: -21504, z: -24832 }, true); await settle(2);   // (a jump: another region while the first is on its way)
    uploads[0].done(uploads[0].t); await settle();
    assert.equal(uploads[0].t.gone, true, 'the late one stays on the card'); assert.equal(shared.uExpOv0.value, empty);
    uploads[1].done(uploads[1].t); await settle();
    assert.equal(shared.uExpOv0.value, uploads[1].t); assert.equal(shared.uExpOv0X.value.z, 1 / 8192);
    go({ x: 60000, z: 60000 }, true); await settle();
    assert.equal(uploads[1].t.gone, true); assert.equal(shared.uExpOv0.value, empty);
  } finally { [globalThis.fetch, globalThis.createImageBitmap] = real; }
}
console.log('PASS streamed Istanbul detail zone, hysteresis, desktop gate and batched material');

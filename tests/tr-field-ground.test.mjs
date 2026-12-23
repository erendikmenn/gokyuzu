import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loadRegionalTerrain } from './tr-data.mjs';
import { sampleNode } from '../src/world-sf/terrain-sampler.js';
import { terrainKey, fieldSink } from '../src/world-sf/terrain-address.js';
import { levelSignature, levelsSeen, nextToDrape } from '../src/world-sf/airports_drape.js';

// Whatever level of the ground is drawn at an airfield, it stays below the pavement, which lies on the finest one.
if (!existsSync('assets/tr/terrain/index.bin')) console.log('SKIP the ground below the pavement: no terrain');
else {
  const { fly, mirror, nodes, tree } = loadRegionalTerrain(), { rootMinX: X, rootMinZ: Z, rootSize: SIZE } = tree.header;
  const index = new Map([...nodes.keys()].map((k, i) => [k, i]));
  let points = 0, worst = -Infinity, unsunk = 0;
  for (const { icao } of JSON.parse(readFileSync('data/tr/runways.json')).airports) {
    const base = 'assets/tr/airports/'+icao.toLowerCase();
    if (!existsSync(base+'.json')) continue;
    const m = JSON.parse(readFileSync(base+'.json')), b = readFileSync(base+'.bin'), buffer = b.buffer.slice(b.byteOffset, b.byteOffset+b.length);
    for (const name of ['runway', 'runway2', 'taxiway', 'apron', 'road']) {
      const a = m.arrays[`surf.${name}.p`];
      if (!a) continue;
      const p = new Float32Array(buffer, a[0], a[1]), step = 2*Math.ceil(p.length/2/300);
      for (let k = 0; k < p.length; k += step) {
        const x = p[k]+m.origin[0], z = p[k+1]+m.origin[1], y = fly(x, z)+.03;
        for (let n = mirror.root; n?.heights; n = n.children?.find(c => x >= c.x0 && x < c.x0+c.size && z >= c.z0 && z < c.z0+c.size)) {
          if (n.size >= 5000 || !n.children) continue;
          const at = index.get(terrainKey(n.L, n.i, n.j)), over = sampleNode(n, x, z)-y;
          worst = Math.max(worst, over-fieldSink({ err: tree.err[at], children: n.children }, () => true));
          unsunk = Math.max(unsunk, over); points++;
          assert.ok(worst < .02, `${icao}: the ground of level ${n.L} stands ${worst.toFixed(2)} m above the ${name}`);
        }
      }
    }
  }
  assert.ok(unsunk > .3, 'without fieldSink the coarse ground would cover pavement');
  assert.equal(nodes.get(terrainKey(0, 0, 0)).L, 0); assert.ok(SIZE > 1e6 && X < 0 && Z < 0);
  console.log(`PASS the ground below the pavement: ${points} places, ground at most ${worst.toFixed(3)} m above pavement (${unsunk.toFixed(1)} m if it were not lowered)`);
}

// draping starts again when a tile's own heights replace the rounded ones of a pack, wherever it lies in the field
const tile = 512, r = 3000, seen = levelsSeen(r), fresh = new Set();
const terrain = { exactLevelAt: (x, z) => 16+(fresh.has(Math.floor(x/tile)+','+Math.floor(z/tile)) ? 1 : 0) };
let before = levelSignature(terrain, 100, 200, r, seen);
for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) {
  fresh.add(i+','+j);
  const now = levelSignature(terrain, 100, 200, r, seen);
  assert.notEqual(now, before, `tile ${i}, ${j} came unseen`);
  before = now;
}
// two fields side by side (Gaziemir and Adnan Menderes): the nearer one, once quiet, passes its turn on
const field = (x) => ({ meta: { origin: [x, 0], radius: 3000 }, drapeDue: 0, draper: { busy: false } }), close = field(0), other = field(3000), far = field(20000);
const settled = (apt) => { apt.drapeSig = apt.drapeSigNext; apt.drapeDue = 1; };
assert.equal(nextToDrape([other, far, close], 10, 0, .02, terrain), close); settled(close);
assert.equal(nextToDrape([other, far, close], 10, 0, .02, terrain), other);
other.draper.busy = true;
assert.equal(nextToDrape([other, far, close], 10, 0, .02, terrain), other, 'a pass that runs goes on');
close.drapeDue = 0; close.drapeMoved = true;
assert.equal(nextToDrape([other, far, close], 10, 0, .02, terrain), close, 'the nearest first');
close.drapeMoved = false; settled(close); other.draper.busy = false; settled(other);
assert.equal(nextToDrape([other, far, close], 10, 0, .02, terrain), null, 'nothing to do, and the far field is out of range');
console.log('PASS tr-field-ground: draping starts again when it has to, the nearest field first');

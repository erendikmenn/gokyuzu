// Ships and wakes (src/world-sf/ships.js): on the water all the way, right hulls, no jumps, draws bounded.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three';
import { createShips, fleet, shipAt } from '../src/world-sf/ships.js';

/** The R (depth) and G (distance to the shore) of a map's 8 bit RGB chart. */
function chart(map) {
  const dir = new URL(`../assets/${map}/terrain/`, import.meta.url), f = new URL('water_depth.png', dir);
  if (!fs.existsSync(f)) return null;
  const b = fs.readFileSync(f), idat = []; let w = 0, h = 0;
  for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i), t = b.toString('latin1', i + 4, i + 8); if (t === 'IHDR') { w = b.readUInt32BE(i + 8); h = b.readUInt32BE(i + 12); } if (t === 'IDAT') idat.push(b.subarray(i + 8, i + 8 + n)); i += n + 12; }
  const raw = inflateSync(Buffer.concat(idat)), S = w * 3, px = new Uint8Array(S * h);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (S + 1)], o = y * (S + 1) + 1, d = y * S, u = d - S;
    for (let x = 0; x < S; x++) {
      const A = x > 2 ? px[d + x - 3] : 0, B = y ? px[u + x] : 0, Q = x > 2 && y ? px[u + x - 3] : 0;
      let p = 0;
      if (ft === 1) p = A; else if (ft === 2) p = B; else if (ft === 3) p = (A + B) >> 1;
      else if (ft === 4) { const e = A + B - Q, pa = Math.abs(e - A), pb = Math.abs(e - B), pc = Math.abs(e - Q); p = pa <= pb && pa <= pc ? A : pb <= pc ? B : Q; }
      px[d + x] = raw[o + x] + p;
    }
  }
  // (the chart lies over the whole root, or over the box of its own that `depthBase` names; `depthInset(s)` are finer pieces of it)
  const ix = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8')), all = { box: [ix.rootMinX, ix.rootMinZ, ix.rootSize, ix.rootSize], uv: [0, 0, w, h] };
  const parts = [...(ix.depthInsets || (ix.depthInset ? [ix.depthInset] : [])), ix.depthBase || all];
  const inside = ({ box: [bx, bz, bw, bh] }, x, z) => x >= bx && z >= bz && x < bx + bw && z < bz + bh;
  return (x, z) => { const { box, uv } = parts.find((p) => inside(p, x, z)), i = (Math.floor(uv[1] + (z - box[1]) / box[3] * uv[3]) * w + Math.floor(uv[0] + (x - box[0]) / box[2] * uv[2])) * 3; return { depth: (px[i] / 255) ** 2 * 60, shore: (px[i + 1] / 255) ** 2 * 2000 }; };
}

const LEN = { box: 210, tank: 180, ferry: 72 };
const [ist, tr, sf] = ['ist', 'tr', 'sf'].map(chart), at = {}, next = {}, other = {}; let onWater = 0;
for (const map of ['ist', 'tr', 'sf']) {
  const ships = fleet(map); assert.ok(ships.length > 20 && ships.length < 100, `${map}: ${ships.length}`);
  for (const s of ships) {
    for (let t = 0; t < 40000; t += s.kind === 'ferry' ? 37 : 211) {
      shipAt(s, t, at); shipAt(s, t + 1, next);
      assert.ok(Math.abs(Math.hypot(at.dx, at.dz) - 1) < 1e-6 && Math.hypot(next.x - at.x, next.z - at.z) < 14 && next.dx * at.dx + next.dz * at.dz > 0.98, `${map} ${s.kind}: smooth at ${t}`);
      // (İstanbul's routes on the Türkiye map are checked on the finer İstanbul chart)
      const c = map === 'tr' && Math.hypot(at.x, at.z) > 60000 ? tr : map === 'sf' ? sf : ist;
      if (c) onWater++;
      if (c) for (const e of [-0.5, 0, 0.5]) { const q = c(at.x + at.dx * LEN[s.kind] * e, at.z + at.dz * LEN[s.kind] * e); assert.ok(q.shore > 0 && q.depth > 0.4, `${map} ${s.kind} on land at ${Math.round(at.x)}, ${Math.round(at.z)} (t ${t})`); }
    }
  }
}
if (!ist || !tr || !sf) console.log('SKIP ships on the water: no depth charts in assets/ (they are not in git)'); else assert.ok(onWater > 20000, `${onWater} positions checked`);
// two ships of one lane never run into each other, also after days
for (const map of ['ist', 'tr', 'sf']) {
  const ships = fleet(map);
  for (let i = 0; i < ships.length; i++) for (let k = i + 1; k < ships.length && ships[k].route === ships[i].route && ships[i].route; k++)
    for (const day of [0, 86400, 9 * 86400]) for (let t = 0; t < 9000; t += 61) {
      shipAt(ships[i], day + t, at); shipAt(ships[k], day + t, other);
      if (at.way === 1 && other.way === 1 && at.dx * other.dx + at.dz * other.dz > 0.9) assert.ok(Math.hypot(at.x - other.x, at.z - other.z) > (LEN[ships[i].kind] + LEN[ships[k].kind]) / 2, `${map}: ${i} and ${k} overlap at ${day + t}`);
    }
}
// and no two lanes share a berth: two ferries lay inside each other at Eminönü for minutes, always at the same time of a flight
for (const map of ['ist', 'tr', 'sf']) {
  const lanes = [...new Map(fleet(map).filter((s) => s.route && s.kind === 'ferry').map((s) => [s.route, s])).values()], ends = lanes.flatMap((s, i) => [0, s.route.length].map((d) => { const o = {}; s.route.sample(d, s.side, false, o); return [i, o.x, o.z]; }));
  for (const [i, x, z] of ends) for (const [k, u, v] of ends) if (k > i) assert.ok(Math.hypot(x - u, z - v) > 100, `${map}: the ferries of lanes ${i} and ${k} lie ${Math.hypot(x - u, z - v).toFixed(0)} m apart at ${x.toFixed(0)}, ${z.toFixed(0)}`);
}
assert.deepEqual(fleet('nowhere'), []);

const cam = { position: new THREE.Vector3(2000, 500, 1500) }, S = createShips({ map: { id: 'ist' }, quality: { water: 'high' }, nightK: 1 });
S.update(0.016, cam);
const shown = () => S.object.children.filter((o) => o.visible); const n = shown().reduce((a, o) => a + (o.count ?? 0), 0);
assert.ok(shown().length <= 5 && n > 20, 'five draws at most');
for (const o of S.object.children) if (/^sf-ship-(box|tank|ferry)$/.test(o.name)) {   // faces look outward: sides away from the middle, decks up
  const p = o.geometry.attributes.position, m = o.geometry.attributes.normal; assert.ok(p.count / 3 < 900, `${o.name}: ${p.count / 3} triangles`);
  let up = 0, down = 0; for (let i = 0; i < p.count; i++) { if (m.getY(i) > 0.9) up++; if (m.getY(i) < -0.9) down++; } assert.ok(up > 0 && down === 0, o.name);
  for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3; if (y < 3 && Math.abs(x) > 2) assert.ok(m.getX(i) * x > -1e-6, `${o.name}: hull side faces out`); }
}
S.setQuality({ water: 'simple' }); S.update(0.016, cam); assert.ok(shown().reduce((a, o) => a + (o.count ?? 0), 0) < n * 0.6, 'fewer on low quality');
S.update(0.016, { position: new THREE.Vector3(2000, 60000, 1500) }); assert.equal(shown().length, 0, 'nothing drawn out of range');
console.log('PASS ships ' + (onWater ? 'stay on the water, ' : '') + 'keep apart, turn without a jump, few draws');

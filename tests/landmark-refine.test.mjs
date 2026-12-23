// Landmarks on finer terrain (src/world-sf/landmarks.js refine): the collision primitives keep their cells and get the new
// heights in place, a few per frame. Same answers as a grid built from nothing on that terrain, on the page and in the sim
// worker's mirror (which gets the moved heights only).
//   node tests/landmark-refine.test.mjs
import * as THREE from 'three';
import { shiftAnchors } from '../src/world-sf/landmarks.js';
import { applyHeights, createCollision, exportHeights, exportPrims } from '../src/world-sf/landmark-collision.js';

let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `: ${info}` : ''}`); };
let seed = 7;
const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

const coarse = (x, z) => 20 + 10 * Math.sin(x / 700), fine = (x, z) => coarse(x, z) + (x > 0 ? 6 * Math.sin(z / 90) : 0);   // (finer only in the east)
let ground = coarse;
const defs = [];
for (let k = 0; k < 400; k++) defs.push({ box: k % 3 !== 0, x: -3000 + r() * 6000, z: -3000 + r() * 6000, up: r() * 40, h: [2 + r() * 40, 2 + r() * 20, 2 + r() * 40], yaw: r() * 6, grade: k % 7 ? 0 : 0.04, solid: k % 5 === 0, dx: r() * 200, dz: r() * 200 });
const height = (d) => ground(d.x, d.z) + d.up;
const build = () => {
  const c = createCollision((x, z) => ground(x, z));
  for (const [k, d] of defs.entries()) {
    const y = height(d);
    if (d.box) c.addBox(d.x, y, d.z, ...d.h, d.yaw, `kutu ${k}`, d.grade); else c.addCapsule(d.x, y, d.z, d.x + d.dx, y + 12, d.z + d.dz, 2, `halat ${k}`, d.solid);
  }
  return c;
};
const differences = (a, b) => {
  let n = 0;
  for (let k = 0; k < 20000; k++) {
    const d = defs[k % defs.length], x = d.x + (r() - 0.5) * 120, z = d.z + (r() - 0.5) * 120, y = ground(x, z) + r() * 70, rad = r() * 10;
    const p = a.spanAt(x, z), q = b.spanAt(x, z);
    if (a.heightAt(x, z) !== b.heightAt(x, z) || p.top !== q.top || p.bottom !== q.bottom || a.hitTest(x, y, z, rad) !== b.hitTest(x, y, z, rad)) n++;
  }
  return n;
};

const page = build(), mirror = createCollision((x, z) => ground(x, z));
for (const p of structuredClone(exportPrims(page)).prims) mirror.insertRaw(p);
const old = build();
check('mirror answers as the page', differences(page, mirror) === 0);

ground = fine;
const moved = new Set();
defs.forEach((d, k) => {
  const p = page.prims[k], y = height(d);
  if (d.box ? page.setBoxY(p, y) : page.setCapsuleY(p, y, y + 12, d.solid)) moved.add(k);
});
const fresh = build();
check('finer terrain changed the answers (the check below means something)', differences(old, fresh) > 500);
check('new heights in place answer as a grid built from nothing', differences(page, fresh) === 0);
check('only what moved is told: nothing in the west', moved.size > 100 && [...moved].every((k) => defs[k].x > -300), `${moved.size} of ${defs.length}`);
applyHeights(mirror, structuredClone(exportHeights(page, moved)));
check('the mirror follows', differences(mirror, fresh) === 0);
check('a second pass over the same terrain moves nothing', !defs.some((d, k) => { const p = page.prims[k], y = height(d); return d.box ? page.setBoxY(p, y) : page.setCapsuleY(p, y, y + 12, d.solid); }));
// anchored buildings (a pier's sheds in one mesh): each stands on its own ground, only the ones that move are written
{
  const N = 60, V = 24, geo = new THREE.BufferGeometry(), P = new Float32Array(N * V * 3), A = new Float32Array(N * V * 3);
  for (let i = 0; i < N * V; i++) { const b = Math.floor(i / V); P.set([b * 30 + r() * 9, r() * 12, r() * 9], i * 3); A.set([b * 30, b === 5 ? -100 : 2, 4], i * 3); }
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('_anchor', new THREE.BufferAttribute(A, 3));
  const design = P.slice();
  let asked = 0, level = (x) => x * 0.01;
  const shift = (x, g) => { asked++; return g <= -99 ? 0 : level(x) - g; };
  const right = () => { for (let i = 0; i < N * V; i++) { const b = Math.floor(i / V); if (P[i * 3 + 1] !== Math.fround(design[i * 3 + 1] + (b === 5 ? 0 : level(b * 30) - 2))) return false; } return true; };
  check('anchored buildings: on their ground, asked once each', shiftAnchors(geo, shift) && right() && asked === N, `${asked} soru, ${N * V} köşe`);
  const v = geo.attributes.position.version;
  check('same ground: nothing written, nothing to upload', !shiftAnchors(geo, shift) && geo.attributes.position.version === v);
  level = (x) => x * 0.01 + (x > 900 ? 1.5 : 0);
  check('finer ground under some: these move', shiftAnchors(geo, shift) && right() && geo.attributes.position.version === v + 1);
  check('the bounds follow', geo.boundingBox.max.y === new THREE.Box3().setFromBufferAttribute(geo.attributes.position).max.y);
  const twin = geo.clone(); twin.attributes.position.array.set(design);
  check('a copy of the geometry is shifted on its own', shiftAnchors(twin, shift) && twin.attributes.position.array.every((y, i) => y === P[i]));
}
process.exit(failed ? 1 : 0);

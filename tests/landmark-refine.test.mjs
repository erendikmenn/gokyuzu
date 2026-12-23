// Landmarks on finer terrain (src/world-sf/landmarks.js refine): the collision primitives keep their cells and get the new
// heights in place, a few per frame. Same answers as a grid built from nothing on that terrain, on the page and in the sim
// worker's mirror (which gets the moved heights only).
//   node tests/landmark-refine.test.mjs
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
process.exit(failed ? 1 : 0);

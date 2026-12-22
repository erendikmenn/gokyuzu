// Dynamic resolution (src/app/adaptive-resolution.js) with the real frame pacer on synthetic GPU-bound devices.
// Run: node tests/adaptive-resolution.test.mjs
import assert from 'node:assert/strict';
import { createAdaptiveResolution } from '../src/app/adaptive-resolution.js';
import { createFramePacer } from '../src/app/frame-pacing.js';

/** GPU ms of a frame = fixed + perPx × pr²; quantised: the next frame waits for the next refresh. */
function fly({ cls = 'integrated', max = 1, min = Math.max(0.6, max * 0.6), fixed, perPx, cpu = 5, secs = 300, quantised = true, scale = () => 1 }) {
  const vs = 1000 / 60, pacer = createFramePacer({ deviceClass: cls });
  let changes = 0;
  const res = createAdaptiveResolution({ limits: () => ({ min, max }), apply: () => { changes++; } });
  let t = 1, last = 0, sim = 0, acc = 0, frames = 0; const bySec = [];
  while (t < secs * 1000) {
    pacer.raf(t);
    const { draw } = pacer.decide(t, 'flight', {});
    sim += (t - last) / 1000; last = t;
    let next = vs;
    if (draw) {
      const g = (fixed + perPx * res.pixelRatio ** 2) * scale(t / 1000, res);
      next = Math.max(vs, quantised ? Math.ceil(g / vs - 0.02) * vs : g);
      pacer.drawn(t, 'flight', t > 8000);
      acc += Math.min(sim, 0.1); sim = 0; frames++;
      if (acc >= 1) {
        const cap = pacer.cap(t);
        res.step({ fps: frames / acc, span: acc, cpuMs: cpu, target: cap > 0 ? Math.min(cap, 60) : 60, hitch: t < 6000, locked: pacer.stats.locked30 });
        bySec.push({ t: t / 1000, fps: frames / acc, pr: res.pixelRatio, locked: pacer.stats.locked30 });
        acc = 0; frames = 0;
      }
    }
    t += next;
  }
  const tail = bySec.slice(-120), mean = (k) => tail.reduce((s, r) => s + r[k], 0) / tail.length;
  return { changes, bySec, fps: mean('fps'), pr: mean('pr'), debug: res.debug };
}

export { fly };
// a fast device never changes anything
{ const r = fly({ fixed: 3, perPx: 6 }); assert.equal(r.changes, 0); assert.equal(r.pr, 1); }
// CPU-bound: fewer pixels would not help
{ const r = fly({ cls: 'desktop', fixed: 25, perPx: 5, cpu: 22 }); assert.equal(r.changes, 0); }
// GPU-bound by its pixels: resolution goes down and the rate comes up
{ const r = fly({ cls: 'desktop', max: 1.5, fixed: 4, perPx: 9.4 }); assert.ok(r.pr < 1.4 && r.fps > 50, JSON.stringify([r.pr, r.fps])); }
// not limited by its pixels: the drops are undone, once and for good
{ const r = fly({ cls: 'phone', fixed: 48, perPx: 2 }); assert.equal(r.debug.dropsOff, true); assert.equal(r.pr, 1); }
console.log('PASS adaptive resolution');

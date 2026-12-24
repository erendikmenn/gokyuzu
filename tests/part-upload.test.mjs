// What a mission writes into its smoke while nothing is drawn (the big map is open: the game goes on, only the map is drawn) must be
// on the card once it is drawn again. three's own WebGLAttributes over a card that only remembers: what it was sent has to equal the arrays.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { createTrail } from '../src/missions/systems/show/trail.js';
import { createPuffs, createSheet } from '../src/missions/systems/rescue/fx.js';

function card(geometry) {
  const mem = new Map(); let bound = null, id = 0, sent = 0;
  const gl = {
    FLOAT: 1, createBuffer: () => ++id, bindBuffer(t, b) { bound = b; }, deleteBuffer() {},
    bufferData(t, a) { mem.set(bound, new Float32Array(a)); },
    bufferSubData(t, off, a, start = 0, n = a.length) { mem.get(bound).set(a.subarray(start, start + n), off / 4); sent += n; },
  };
  const attrs = new WebGLAttributes(gl), all = Object.entries(geometry.attributes).filter(([, a]) => a.usage === THREE.DynamicDrawUsage);
  return {
    draw() { for (const [, a] of all) attrs.update(a, 34962); },
    /** How many values differ from the arrays, attribute by attribute. */
    wrong: () => Object.fromEntries(all.map(([name, a]) => [name, a.array.reduce((n, v, i) => n + (v !== mem.get(attrs.get(a).buffer)[i]), 0)])),
    get sent() { return sent; }, set sent(v) { sent = v; }, names: all.map(([name]) => name),
  };
}
const none = (c) => Object.fromEntries(c.names.map((k) => [k, 0])), dt = 1 / 60;
let n = 0;

// The heart's line at 240 kt, the map open for a while.
for (const [from, to] of [[0, 0], [40, 50], [40, 75], [0, 12]]) {
  const tr = createTrail(new THREE.Scene()), c = card(tr.mesh.geometry), V = 240 * 0.514444; tr.at(0, 1100, 0); c.draw();
  for (let t = 0; t < 100; t += dt) { const a = t * V / 3000; tr.add(3000 * Math.cos(a), 1100, 3000 * Math.sin(a), t, [1, 1, 1]); if (t < from || t >= to) c.draw(); }
  assert.ok(tr.count > 300); assert.deepEqual(c.wrong(), none(c), `trail, map open ${from}-${to} s`); n++;
  // (and still only what changed: far less than the whole line at every frame)
  c.sent = 0; for (let t = 100, i = 0; i < 60; i++, t += dt) { const a = t * V / 3000; tr.add(3000 * Math.cos(a), 1100, 3000 * Math.sin(a), t, [1, 1, 1]); c.draw(); }
  assert.ok(c.sent < 60 * 4000, `trail: ${c.sent} values sent in 60 frames`);
}

// A fire's column, and the bucket's water let go while the map is open; then a retry before the next draw.
for (const gap of [0, 3, 20]) {
  const p = createPuffs({ n: 60, life: 12, rise: 90, s0: 4, s1: 30, from: [0.1, 0.1, 0.1], to: [0.4, 0.4, 0.4] }, (i, out) => out.set(Math.sin(i * 7 + p.uniforms.uTime.value), 0, i, 1)), c = card(p.mesh.geometry);
  p.reset(); c.draw(); for (let t = 0; t < 30; t += dt) { p.update(dt); if (t < 4 || t >= 4 + gap) c.draw(); }
  assert.deepEqual(c.wrong(), none(c), `smoke column, map open ${gap} s`); n++;

  const s = createSheet(80), w = card(s.mesh.geometry); w.draw();
  for (let t = 0, i = 0; t < 30; t += dt, i++) { if (t > 3 && t < 9 && i % 6 === 0) s.emit(t, 50, -t, 10, 5, 40, 3); s.update(dt); if (t < 4 || t >= 4 + gap) w.draw(); }
  assert.deepEqual(w.wrong(), none(w), `falling water, map open ${gap} s`); n++;
  s.reset(); s.emit(1, 50, 1, 0, 0, 40, 3); s.update(dt); w.draw();
  assert.deepEqual(w.wrong(), none(w), `falling water let go right after a retry`); n++;
}
console.log(`PASS what a mission's smoke and water wrote while nothing was drawn is on the card afterwards (${n} cases)`);

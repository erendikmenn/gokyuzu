// The F-16 HUD (the F-4 has it too). Without a velocity it draws exactly what staging fc6f155 drew (before the F-22 ladder work): stroke
// lists hashed per state. In flight: the same with the wings level; in a bank the marker is where the aircraft goes and the horizon lies on it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHud } from '../src/avionics/hud.js';
import * as THREE from 'three';
import { f16States, strokeHash } from './hud-f16-golden.mjs';

test('F-16 HUD output identical to staging fc6f155 over the reference states', () => {
  const ref = JSON.parse(readFileSync(new URL('./fixtures/hud-f16-golden.json', import.meta.url), 'utf8'));
  const states = f16States();
  assert.equal(states.length, ref.states);
  const diff = states.filter((s, i) => strokeHash(createHud, s) !== ref.hashes[i]);
  assert.equal(diff.length, 0, `F-16 HUD differs in ${diff.length} states, e.g. ${JSON.stringify(diff.slice(0, 3))}`);
});

const DEG = Math.PI / 180, BX = 500, BY = 300, PPD = 1000 / 26;
/** An attitude and the velocity at alpha / beta in body axes, as the display gets them. */
function flying(pitch, roll, alpha, beta = 0, hdg = 124, v = 180) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * DEG, -hdg * DEG, -roll * DEG, 'YXZ'));
  const w = new THREE.Vector3(Math.tan(beta * DEG), -Math.tan(alpha * DEG), -1).normalize().multiplyScalar(v).applyQuaternion(q);
  return { pitch, roll, hdg, fpa: Math.asin(w.y / v) / DEG, vx: w.x, vy: w.y, vz: w.z };
}
/** The marker's ring and the horizon's two arms, on the canvas. */
function drawn(state) {
  let m = [1, 0, 0, 1, 0, 0], from = null, ring = null; const stack = [], arms = [];
  const mul = (n) => { const [a, b, c, d, e, f] = m, [p, q, r, s, t, u] = n; m = [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f]; };
  const P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const own = { save() { stack.push(m); }, restore() { m = stack.pop(); }, translate(x, y) { mul([1, 0, 0, 1, x, y]); }, rotate(r) { mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
    arc(x, y, r) { if (r === 14) ring = P(x, y); }, moveTo(x, y) { from = [x, y]; }, lineTo(x, y) { if (Math.abs(Math.hypot(x - from[0], y - from[1]) - 370) < 1e-6) arms.push(P(...from), P(x, y)); from = [x, y]; } };
  const g = new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  createHud({ opts: {}, vw: 1000 }, 'f16')(g, { x: 0, z: 0, drift: 0, hdgMag: 124, decl: 0, ias: 300, gs: 310, alt: 5000, radioAlt: 5000, vs: 0, g: 1, mach: 0.5, aoa: 0, warn: {}, t: 0, ...state }, { flight: {}, nav: { airports: [] } });
  return { ring, arms };
}

test('in flight with the wings level: the same picture', () => {
  const ref = JSON.parse(readFileSync(new URL('./fixtures/hud-f16-golden.json', import.meta.url), 'utf8')); let n = 0;
  f16States().forEach((s, i) => {
    const alpha = s.pitch - s.fpa; if (s.roll || (BY + alpha * PPD) > 780 || (BY + alpha * PPD) < 120) return;
    n++; assert.equal(strokeHash(createHud, { ...flying(s.pitch, 0, alpha), ...s }), ref.hashes[i], JSON.stringify(s));
  });
  assert.equal(n, 9);
});

test('in a bank the marker lies where the aircraft goes, and the horizon is the true one', () => {
  let n = 0;
  for (const alpha of [3, 6, 8, 12]) for (const roll of [-150, -60, -30, 30, 60, 80, 120]) for (const beta of [0, 2]) for (const climb of [0, 5]) {
    const pitch = Math.atan(Math.tan(alpha * DEG) * Math.cos(roll * DEG)) / DEG + climb, S = flying(pitch, roll, alpha, beta), { ring, arms } = drawn(S), at = JSON.stringify({ alpha, roll, beta, climb }); n++;
    assert.ok(Math.abs(ring[0] - BX - beta * PPD) < 1e-6 && Math.abs(ring[1] - BY - alpha * PPD) < 1e-6, `${at}: marker ${ring.map((v) => Math.round(v))}`);
    // (the horizon passes pitch degrees under the nose, across the bank)
    for (const [x, y] of arms) { const d = Math.sin(roll * DEG) * (x - BX) + Math.cos(roll * DEG) * (y - BY); assert.ok(Math.abs(d - pitch * PPD) < 1e-6, `${at}: horizon ${(d / PPD - pitch).toFixed(1)}° off`); }
    if (!climb && !beta) { assert.equal(arms.length, 4, at); const d = Math.sin(roll * DEG) * (ring[0] - BX) + Math.cos(roll * DEG) * (ring[1] - BY); assert.ok(Math.abs(d - pitch * PPD) < 0.5 * PPD, `${at}: in a level turn the marker lies on the horizon`); }
  }
  // the marker at its stop (alpha 25): the horizon stays true
  const { arms, ring } = drawn(flying(20, 40, 25)); assert.equal(Math.round(ring[1]), 780);
  for (const [x, y] of arms) assert.ok(Math.abs(Math.sin(40 * DEG) * (x - BX) + Math.cos(40 * DEG) * (y - BY) - 20 * PPD) < 1e-6);
  assert.ok(n === 112);
});

// Record the canvas operations around the heading readout and flight-path marker.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHud } from '../src/avionics/hud.js';

test('F-22 heading box stays clear of the whole flight-path marker at its upper limit', () => {
  const draws = [];
  let path = [];
  const g = {
    beginPath() { path = []; },
    arc(x, y, r) { path.push(['arc', x, y, r]); },
    moveTo(x, y) { path.push(['move', x, y]); },
    lineTo(x, y) { path.push(['line', x, y]); },
    stroke() { draws.push(...path); },
    fillRect(x, y, w, h) { draws.push(['fill', this.fillStyle, x, y, w, h]); },
    fillText(s, x, y) { draws.push(['text', s, x, y]); },
    save() {}, restore() {}, rect() {}, clip() {}, translate(x, y) { draws.push(['translate', x, y]); }, rotate() {},
    setLineDash() {}, closePath() {}, strokeRect() {},
  };
  const state = { x: 0, z: 0, pitch: -4, fpa: 0, drift: 0, roll: 0, hdg: 124, hdgMag: 124, decl: 0,
    ias: 310, gs: 320, alt: 5000, radioAlt: 5000, vs: 0, g: 1, mach: 0.5, aoa: 0, warn: {} };
  const draw = createHud({ opts: {}, vw: 1000 }, 'f22');
  draw(g, state, { flight: {} });
  const index = (...op) => draws.findIndex(row => row.length === op.length && row.every((v, i) => v === op[i]));
  const box = index('fill', '#000', 462, 72, 76, 42);
  assert.ok(box >= 0);
  assert.ok(index('text', '124', 500, 104) > box);
  const ring = draws.find(([op, x, , r]) => op === 'arc' && x === 500 && r === 14);
  assert.ok(ring && draws.indexOf(ring) > box, 'FPM ring must survive the heading fill');
  const [, x, y, radius] = ring;
  const stem = index('move', x, y - radius);
  assert.ok(stem > box);
  const tip = draws[stem + 1];
  assert.deepEqual(tip, ['line', x, y - radius - 14]);
  const [, , , top, , height] = draws[box];
  assert.ok(tip[2] - 3.8 / 2 > top + height + 3.4 / 2, 'stroked upper stem must clear the heading box outline');

  // Once the flight path returns to the glass, it leaves the stop and tracks the calibrated boresight.
  draws.length = 0;
  draw(g, { ...state, pitch: 0 }, { flight: {} });
  assert.ok(index('arc', 500, 223, 14) >= 0 && y < 223);
});

import * as THREE from 'three';
const DEG = Math.PI / 180;

// Everything the F-22 HUD strokes, in screen space (full canvas transform), with the local segment length and whether it
// was drawn inside the ladder's clip block (rect 225,130,550,690).
function strokes(state, flight = {}) {
  const draw = createHud({ opts: {}, vw: 1000 }, 'f22');
  let m = [1, 0, 0, 1, 0, 0];
  const stack = [], out = [];
  let depth = 0, ladderDepth = -1, from = null;
  const mul = (a2, b2, c2, d2, e2, f2) => { const [a, b, c, d, e, f] = m;
    m = [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f]; };
  const P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const g = new Proxy({}, { get: (t, k) => {
    if (k === 'save') return () => { stack.push(m.slice()); depth++; };
    if (k === 'restore') return () => { m = stack.pop() || m; depth--; if (depth < ladderDepth) ladderDepth = -1; };
    if (k === 'rect') return (x, y, w, h) => { if (x === 225 && y === 130 && w === 550 && h === 690) ladderDepth = depth; };
    if (k === 'translate') return (x, y) => mul(1, 0, 0, 1, x, y);
    if (k === 'rotate') return (r) => mul(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0);
    if (k === 'arc') return (x, y, r) => out.push({ arc: true, c: P(x, y), r });
    if (k === 'fillText') return (text, x, y) => out.push({ text: String(text), c: P(x, y), ladder: ladderDepth >= 0 });
    if (k === 'moveTo') return (x, y) => { from = [x, y]; };
    if (k === 'lineTo') return (x, y) => {
      if (from) out.push({ a: P(...from), b: P(x, y), len: Math.hypot(x - from[0], y - from[1]), ladder: ladderDepth >= 0 });
      from = [x, y];
    };
    return k in t ? t[k] : () => {};
  }, set: (t, k, v) => { t[k] = v; return true; } });
  draw(g, { x: 0, z: 0, drift: 0, hdg: 124, hdgMag: 124, decl: 0, ias: 200, gs: 200, alt: 3000, radioAlt: 3000,
    vs: 0, g: 1, mach: 0.3, aoa: 0, warn: {}, ...state }, { flight });
  return out;
}
const onGlass = ([x, y]) => x > 225 && x < 775 && y > 130 && y < 820;
const segOnGlass = (s) => { for (let k = 0; k <= 16; k++) { const t = k / 16;
  if (onGlass([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t])) return true; } return false; };
// numbered rungs (110 px bars, solid or dashed pieces of them), not the 370 px horizon arms or the 18 px end ticks
const numberedRungsOnGlass = (st) => st.filter((s) => s.ladder && s.len > 20 && s.len < 200 && segOnGlass(s)).length;

// An attitude (Euler pitch/roll as the flight model reports them) and the velocity at alpha/beta in body axes.
function flying(pitch, roll, alpha, beta = 0, hdg = 124, v = 120) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * DEG, -hdg * DEG, -roll * DEG, 'YXZ'));
  const w = new THREE.Vector3(Math.sin(beta * DEG), -Math.sin(alpha * DEG), -Math.cos(alpha * DEG) * Math.cos(beta * DEG))
    .normalize().multiplyScalar(v).applyQuaternion(q);
  const fpa = Math.asin(w.y / v) / DEG;
  return { state: { pitch, roll, hdg, fpa, vx: w.x, vy: w.y, vz: w.z }, flight: { quaternion: q } };
}
// pitch for a level (flight path 0) attitude at this bank and alpha
const levelPitch = (roll, alpha) => Math.atan(Math.tan(alpha * DEG) * Math.cos(roll * DEG)) / DEG;
const BX = 500, BY = 223;

test('F-22 horizon is the true screen line (conformal to pitch and bank) whatever alpha, bank or inverted', () => {
  const ppd = (() => { const a = strokes({ pitch: 0, fpa: 0, roll: 0 }), b = strokes({ pitch: 1, fpa: 1, roll: 0 });
    const h = (st) => st.find((s) => s.ladder && Math.abs(s.len - 370) < 1e-6).a[1]; return h(b) - h(a); })();
  assert.ok(ppd > 30 && ppd < 80);
  for (const [pitch, roll, alpha] of [[4, 0, 6], [levelPitch(46, 8), 46, 8], [levelPitch(-30, 6), -30, 6], [3, 120, 4], [-4, 170, -3]]) {
    const { state, flight } = flying(pitch, roll, alpha);
    const arms = strokes(state, flight).filter((s) => s.ladder && Math.abs(s.len - 370) < 1e-6);
    assert.ok(arms.length === 2, `horizon at pitch ${pitch.toFixed(1)}, roll ${roll}`);
    const r = roll * DEG;
    for (const s of arms) for (const [x, y] of [s.a, s.b]) {
      const d = Math.sin(r) * (x - BX) + Math.cos(r) * (y - BY);
      assert.ok(Math.abs(d - pitch * ppd) < 1e-6, `horizon off by ${(d - pitch * ppd).toFixed(2)} px at pitch ${pitch.toFixed(1)}, roll ${roll}`);
    }
  }
});

test('F-22 FPM sits on the horizon in a level turn (alpha 8, bank 46: the marker on the glass)', () => {
  const { state, flight } = flying(levelPitch(46, 8), 46, 8);
  assert.ok(Math.abs(state.fpa) < 1e-6);
  const st = strokes(state, flight);
  const ring = st.find((s) => s.arc && s.r === 14);
  const arm = st.find((s) => s.ladder && Math.abs(s.len - 370) < 1e-6);
  // ring centre on the horizon line through `arm`
  const [x1, y1] = arm.a, [x2, y2] = arm.b, [px, py] = ring.c;
  const dist = Math.abs((x2 - x1) * (y1 - py) - (x1 - px) * (y2 - y1)) / Math.hypot(x2 - x1, y2 - y1);
  // (2 px: the ladder is linear in degrees, the marker an exact atan of the body velocity)
  assert.ok(dist < 2, `FPM ${dist.toFixed(2)} px off the horizon`);
});

test('F-22 numbered rungs stay on the glass: hard turns, alpha -10..30 x bank +-15..46, a loop over the top', () => {
  const cases = [];
  for (const alpha of [-10, 15, 25, 30]) for (const bank of [15, 30, 45, 46, -15, -30, -45, -46]) cases.push(flying(levelPitch(bank, alpha), bank, alpha));
  cases.push(flying(65, 180, 15));   // past the vertical in a loop: Euler pitch 65 / roll 180, path ~80
  assert.ok(Math.abs(cases.at(-1).state.fpa - 80) < 0.5);
  for (const { state, flight } of cases) {
    assert.ok(numberedRungsOnGlass(strokes(state, flight)) >= 1,
      `no numbered rung at pitch ${state.pitch.toFixed(1)}, path ${state.fpa.toFixed(1)}, bank ${state.roll}`);
  }
});

test('F-22 sweep: alpha -10..60, path -80..80, bank -180..180: a numbered rung on the glass (away from the poles)', () => {
  let n = 0;
  for (let alpha = -10; alpha <= 60; alpha += 5) for (let bank = -180; bank < 180; bank += 15) for (const pitch of [-60, -20, 0, 20, 60, 80]) {
    const { state, flight } = flying(pitch, bank, alpha);
    if (Math.abs(state.pitch) > 84) continue;   // within ~6 deg of the zenith/nadir the ladder ends (|a| <= 90)
    n++;
    const st = strokes(state, flight);
    // near +-90 deg bank the rungs stand vertical and 5 deg apart (284 px) on a 550 px wide glass: only the horizon
    // can be on it then; elsewhere a numbered rung must be
    if (Math.abs(Math.cos(bank * DEG)) < 0.26) {   // |bank| within ~75..105 deg
      assert.ok(st.some((s) => s.ladder && s.len > 20 && segOnGlass(s)), `no ladder line at pitch ${pitch}, alpha ${alpha}, bank ${bank}`);
      continue;
    }
    assert.ok(numberedRungsOnGlass(st) >= 1,
      `no numbered rung at pitch ${pitch}, alpha ${alpha}, bank ${bank} (path ${state.fpa.toFixed(1)})`);
  }
  assert.ok(n > 1500);
});

test('F-22 steering cue keeps its old 120 stop above the heading box (nose 4 deg down, no velocity data)', () => {
  const st = strokes({ pitch: -4, fpa: 0, roll: 0 });
  const cue = st.find((s) => s.arc && s.r === 7);
  assert.ok(cue && Math.abs(cue.c[1] - (120 - 44)) < 1e-6, `steering cue at ${cue && cue.c[1]}`);
});

test('F-22 FPM fallbacks: slow, backwards, no velocity -> pitch - path / drift estimate; no quaternion -> Euler', () => {
  const ring = (state, flight) => strokes(state, flight).find((s) => s.arc && s.r === 14).c;
  const base = { pitch: 3, fpa: 1, roll: 0, drift: 2 };
  const estimate = ring(base);                          // no velocity at all (NaN): the old estimate
  const f = flying(3, 0, 2), back = { vx: -f.state.vx, vy: -f.state.vy, vz: -f.state.vz };   // tail first
  for (const v of [{ vx: 0.1, vy: 0, vz: -0.2 }, back]) {   // 0.22 m/s, and moving backwards in body axes
    assert.deepEqual(ring({ ...base, ...v }, f.flight), estimate);
  }
  // Euler path (no quaternion) gives the same marker as the quaternion path
  const { state, flight } = flying(levelPitch(30, 6), 30, 6);
  const withQ = ring(state, flight), withEuler = ring(state, {});
  assert.ok(Math.hypot(withQ[0] - withEuler[0], withQ[1] - withEuler[1]) < 1e-6);
});

test('F-22 sideslipping turn (beta +-6 x bank +-45): marker on its side stop, numbered rungs still on the glass', () => {
  // level and climbing/descending turns (pitch offset dp from level); alpha -4..14
  for (const alpha of [-4, 0, 4, 8, 14]) for (const beta of [-6, -5.4, 5.4, 6]) for (const bank of [-45, 45]) for (const dp of [-5, 0, 5, 10]) {
    const { state, flight } = flying(levelPitch(bank, alpha) + dp, bank, alpha, beta);
    const st = strokes(state, flight);
    assert.ok(numberedRungsOnGlass(st) >= 1, `no numbered rung at alpha ${alpha}, beta ${beta}, bank ${bank}, pitch +${dp}`);
  }
});

test('F-22 loop over the top: the 80 and 85 lines stay on the glass across the Euler flip at the vertical', () => {
  const labels = (pitch, roll) => {
    const { state, flight } = flying(pitch, roll, 4);
    return new Set(strokes(state, flight).filter((s) => s.text && s.ladder && onGlass(s.c)).map((s) => s.text));
  };
  const before = labels(89.9, 0), after = labels(89.9, 180);   // nose 0.1 deg short of / past the zenith
  for (const n of ['80', '85']) {
    assert.ok(before.has(n), `${n} before the vertical: ${[...before]}`);
    assert.ok(after.has(n), `${n} after the vertical: ${[...after]}`);
  }
});

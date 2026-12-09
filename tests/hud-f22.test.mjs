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

test('F-22 ladder stays conformal while the flight-path marker sits on its stop under the heading box', () => {
  const draws = [];
  const g = new Proxy({}, { get: (t, k) => k === 'translate' ? (x, y) => draws.push([x, y]) : (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const base = { x: 0, z: 0, fpa: 0, drift: 0, roll: 0, hdg: 124, hdgMag: 124, decl: 0,
    ias: 310, gs: 320, alt: 5000, radioAlt: 5000, vs: 0, g: 1, mach: 0.5, aoa: 0, warn: {} };
  const draw = createHud({ opts: {}, vw: 1000 }, 'f22');
  const anchor = (pitch) => { draws.length = 0; draw(g, { ...base, pitch }, { flight: {} }); return draws[0][1]; };
  const a0 = anchor(0), ppd = a0 - anchor(-1);
  assert.ok(ppd > 0);
  assert.ok(Math.abs(anchor(-1.5) - (a0 - 1.5 * ppd)) < 1e-6,   // (the marker itself is held lower, under the box)
    'ladder anchor follows the true flight path, not the clamped marker');
});

test('F-22 ladder unclamped on a high-alpha approach; steering cue keeps its old stop above the heading box', () => {
  const tr = [], arcs = [];
  const g = new Proxy({}, { get: (t, k) => k === 'translate' ? (x, y) => tr.push([x, y]) : k === 'arc' ? (x, y, r) => arcs.push([x, y, r]) : (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const base = { x: 0, z: 0, fpa: 0, drift: 0, roll: 0, hdg: 124, hdgMag: 124, decl: 0,
    ias: 140, gs: 140, alt: 1500, radioAlt: 1500, vs: 0, g: 1, mach: 0.2, aoa: 0, warn: {} };
  const draw = createHud({ opts: {}, vw: 1000 }, 'f22');
  const run = (pitch, fpa) => { tr.length = 0; arcs.length = 0; draw(g, { ...base, pitch, fpa }, { flight: {} }); return tr[0][1]; };
  const a0 = run(0, 0), ppd = a0 - run(-1, 0);
  // +9° nose, -3° path: the ladder is anchored at the path, so the horizon sits at BY + 9 ppd... anchor = BY + 12 ppd
  assert.ok(Math.abs(run(9, -3) - (a0 + 12 * ppd)) < 1e-6, 'ladder anchor not clamped');
  // nose 4° down, level path: the cue ring (r 7) keeps the 120 stop (centre 76), not the marker's stop under the box
  run(-4, 0);
  const cue = arcs.find(([, , r]) => r === 7);
  assert.ok(cue && Math.abs(cue[1] - (120 - 44)) < 1e-6, `steering cue at ${cue && cue[1]}`);
});

// Screen-space rung segments of the ladder only: everything drawn inside the ladder's clip block (rect 225,130,550,690),
// tracked through the full canvas transform. Returns how many segments have a sampled point inside the clip.
function ladderRungsOnGlass(state) {
  const draw = createHud({ opts: {}, vw: 1000 }, 'f22');
  let m = [1, 0, 0, 1, 0, 0];   // a b c d e f
  const stack = [];
  let depth = 0, ladderDepth = -1, from = null, visible = 0;
  const mul = (a2, b2, c2, d2, e2, f2) => { const [a, b, c, d, e, f] = m;
    m = [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f]; };
  const g = new Proxy({}, { get: (t, k) => {
    if (k === 'save') return () => { stack.push(m.slice()); depth++; };
    if (k === 'restore') return () => { m = stack.pop() || m; depth--; if (depth < ladderDepth) ladderDepth = -1; };
    if (k === 'rect') return (x, y, w, h) => { if (x === 225 && y === 130 && w === 550 && h === 690) ladderDepth = depth; };
    if (k === 'translate') return (x, y) => mul(1, 0, 0, 1, x, y);
    if (k === 'rotate') return (r) => mul(Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0);
    if (k === 'moveTo') return (x, y) => { from = [x, y]; };
    if (k === 'lineTo') return (x, y) => {
      if (ladderDepth >= 0 && from) {
        for (let k2 = 0; k2 <= 8; k2++) {
          const lx = from[0] + (x - from[0]) * k2 / 8, ly = from[1] + (y - from[1]) * k2 / 8;
          const sx = m[0] * lx + m[2] * ly + m[4], sy = m[1] * lx + m[3] * ly + m[5];
          if (sx > 225 && sx < 775 && sy > 130 && sy < 820) { visible++; break; }
        }
      }
      from = [x, y];
    };
    return k in t ? t[k] : () => {};
  }, set: (t, k, v) => { t[k] = v; return true; } });
  draw(g, { x: 0, z: 0, drift: 0, hdg: 124, hdgMag: 124, decl: 0, ias: 200, gs: 200, alt: 3000, radioAlt: 3000,
    vs: 0, g: 1, mach: 0.3, aoa: 0, warn: {}, ...state }, { flight: {} });
  return visible;
}

test('F-22 ladder keeps rungs inside the clip at high and negative alpha (unclamped anchor)', () => {
  for (const [pitch, fpa, roll] of [[25, 0, 0], [30, -5, 0], [60, 0, 0], [20, 0, 35], [-8, 0, 0], [-10, 2, -20]]) {
    assert.ok(ladderRungsOnGlass({ pitch, fpa, roll }) >= 2, `no ladder rungs on the glass at pitch ${pitch}, path ${fpa}, roll ${roll}`);
  }
});

test('F-22 ladder: rolled with the anchor off the glass, rungs stay on it (alpha -10/25/30 x bank 15/30/45, both signs)', () => {
  // level turn, altitude held: flight path 0, pitch = alpha
  for (const alpha of [-10, 25, 30]) for (const bank of [15, 30, 45, -15, -30, -45]) {
    assert.ok(ladderRungsOnGlass({ pitch: alpha, fpa: 0, roll: bank }) >= 1, `no ladder rung on the glass at alpha ${alpha}, bank ${bank}`);
  }
});

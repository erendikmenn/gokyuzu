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
    save() {}, restore() {}, rect() {}, clip() {}, translate() {}, rotate() {},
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

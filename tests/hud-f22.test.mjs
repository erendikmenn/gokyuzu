// Record the canvas operations that overlap where the upper flight-path marker crosses the heading readout.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHud } from '../src/avionics/hud.js';

test('F-22 heading readout leaves the flight-path marker visible at negative pitch', () => {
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
  createHud({ opts: {}, vw: 1000 }, 'f22')(g, state, { flight: {} });
  const index = (...op) => draws.findIndex(row => row.length === op.length && row.every((v, i) => v === op[i]));
  const box = index('fill', '#000', 462, 72, 76, 42);
  assert.ok(box >= 0);
  assert.ok(index('text', '124', 500, 104) > box);
  assert.ok(index('arc', 500, 120, 14) > box, 'FPM ring must survive the heading fill');
  assert.ok(index('line', 500, 92) > box, 'upper stem must survive the heading fill');
});

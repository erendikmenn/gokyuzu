import assert from 'node:assert/strict';
import { BOEING } from '../src/avionics/boeing.js';
import { setNavData } from '../src/avionics/nav.js';

// Draw the actual CDU pages. A draw exception is normally caught and painted as a red cross.
const lines = [];
const pen = {
  measureText: () => ({ width: 300 }), fillRect() {}, save() {}, translate() {}, scale() {}, restore() {},
  fillText(s) { lines.push(s); }
};
const draw = BOEING['b737.cdu'].create({ w: 512 });
const flight = { x: 0, z: 0, gs: 0, onGround: true, fuel: 5000, ias: 120, alt: 800, mach: 0.2, ap: {}, warn: {} };
const ctx = { nav: { airports: [{ x: 2000, z: -6000, icao: 'LTFJ' }] } };
setNavData({ origin: 'LTFM' });
draw(pen, flight, ctx);
assert.ok(lines.includes('POS REF'));
lines.length = 0;
draw(pen, { ...flight, gs: 132, onGround: false, track: 3 }, ctx);
for (const label of ['PROGRESS', 'LTFM', 'LTFJ']) assert.ok(lines.includes(label), label);
console.log('PASS Boeing CDU at the gate and in flight');

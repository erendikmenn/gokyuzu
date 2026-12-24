// Small things two displays of one cockpit told differently, or one told wrong:
// the UH-60's pages have one set of limits (108 % torque was red on one and yellow on the other); the 737's altitude tape has its minus under the sea,
// also between 0 and 1,000 ft; the F-22's standby altitude stays in its box; the KAAN's bank pointer goes all the way round; and the threat ring
// shows the radars of the map flown, not San Francisco's over İstanbul.
//   node tests/display-limits.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { createFlightState, readFlight, DEG } from '../src/avionics/core.js';
import { setNavData, setContacts } from '../src/avionics/nav.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../data/${p}/runways.json`, import.meta.url), 'utf8'));
let said = [], turned = [], filled = [];
const g = new Proxy({ font: '', fillStyle: '', measureText: (t) => ({ width: String(t).length * 20 }), fillText: (v, x, y) => said.push({ text: String(v), x, y, color: g.fillStyle, size: +(/([\d.]+)px/.exec(g.font)?.[1] ?? 0) }),
  rotate: (a) => turned.push(a), fillRect: (...r) => filled.push([...r, g.fillStyle]) },
{ get: (o, k) => (k in o ? o[k] : /^create/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return g; } };
globalThis.document = { createElement: () => new OffscreenCanvas(8, 8) };
const SPEC = {}; for (const id of ['uh60', 'b737', 'f22', 'kaan', 'f16']) SPEC[id] = (await import(`../src/aircraft/${id}/spec.js`)).default;

/** What the display draws of this flight, the needles come to rest. */
function show(type, id, flight, world = { runways: { airports: [] } }) {
  const def = DISPLAY_SPECS[type], S = createFlightState(), env = { w: def.size, vw: def.vw, vh: def.vh, opts: {}, layer: (f) => { f(g); return { blit() {}, canvas: {} }; } }, draw = def.create(env);
  const f = { heading: 40, ias: 100, altitude: 300, agl: 250, pitch: 2, roll: 0, gear: 0, fuel: 900, spec: SPEC[id], position: { x: 0, y: 300, z: 0 }, velocity: { x: 0, y: 0, z: -50 }, warnings: {},
    engines: Array.from({ length: SPEC[id].engine?.count ?? 2 }, () => ({ n1: 0.9, running: true, torque: flight.torque })), ...flight };
  for (let k = 0; k < 60; k++) { said = []; turned = []; filled = []; readFlight(S, f, world, 0.5); draw(g, S, { nav: { airports: [], waypoints: [], traffic: [] }, flight: null, world }); }
  return said;
}
let n = 0;

// 1. torque and rotor speed: red, yellow or neither, the same on the flight page and the engine page
const RED = '#ff3434', YELLOW = '#ffe23a', kind = (c) => (c === RED ? 'red' : c === YELLOW ? 'yellow' : 'calm');
for (const [torque, rotorRPM, tq, nr] of [[0.8, 1, 'calm', 'calm'], [0.95, 1, 'calm', 'calm'], [1.05, 1, 'yellow', 'calm'], [1.08, 1, 'yellow', 'calm'], [1.15, 1, 'red', 'calm'], [0.8, 0.93, 'calm', 'yellow'], [0.8, 1.06, 'calm', 'yellow'], [0.8, 0.88, 'calm', 'red'], [0.8, 1.09, 'calm', 'red']]) {
  const f = { torque, rotorRPM, collective: 0.6 }, at = `torque ${torque}, rotor ${rotorRPM}`;
  const pfd = show('uh60.mfd.pfd', 'uh60', f), eng = show('uh60.mfd.eng', 'uh60', f), T = String(Math.round(torque * 100)), R = String(Math.round(rotorRPM * 100));
  const one = (list, v, near) => { const all = list.filter((q) => q.text === v && near(q)); assert.ok(all.length, `${at}: ${v} is not there`); return kind(all[0].color); };
  assert.deepEqual([one(pfd, T, (q) => q.x < 60), one(eng, T, (q) => q.x < 200)], [tq, tq], `${at}: torque on the flight page and on the engine page`);
  assert.deepEqual([one(pfd, R, (q) => q.y > 480), one(eng, R, (q) => q.x > 780 && q.x < 860)], [nr, nr], `${at}: rotor on the flight page and on the engine page`); n += 2;
  const warned = (type) => show(type, 'uh60', { ...f, warnings: { lowRotor: rotorRPM < 0.96, highRotor: rotorRPM > 1.07 } });   // (the LOW ROTOR RPM line comes on at 96 %)
  assert.deepEqual([one(warned('uh60.mfd.pfd'), R, (q) => q.y > 480), one(warned('uh60.mfd.eng'), R, (q) => q.x > 780 && q.x < 860)], [nr, nr], `${at}: the same with the warning on`); n++;
}
// 2. the 737's tape at -60 ft (San Francisco Bay): under the zero line everything has its minus
{
  const tape = show('b737.pfd', 'b737', { altitude: -18.3, agl: 0, position: { x: 0, y: -18.3, z: 0 } }).filter((q) => /^-?\d00$/.test(q.text) && q.size === 22), zero = tape.find((q) => q.text === '000');
  assert.ok(zero && tape.some((q) => q.y > zero.y) && tape.every((q) => q.text === '000' || q.text.startsWith('-') === q.y > zero.y), tape.map((q) => q.text).join(' ')); n++;
}
// 3. the F-22's standby altitude: 112 wide
for (const ft of [900, 9500, 12000, 41000, 58000]) {
  const v = show('f22.ufd.icaws', 'f22', { altitude: ft * 0.3048 }).filter((q) => q.text === String(ft) && q.x > 300 && q.x < 400 && q.y > 900).at(-1);
  assert.ok(v && v.text.length * v.size * 0.65 <= 112 - 8, `${ft} ft: ${v && v.text.length * v.size * 0.65} wide`); n++;
}
// 4. the KAAN's bank pointer (the horizon and the pointer both turn by the bank)
for (const roll of [-170, -90, -30, 0, 45, 75, 120]) { show('airshow.wide', 'kaan', { roll }); assert.ok(turned.filter((a) => Math.abs(a + roll * DEG) < 1e-9).length >= 2, `bank ${roll}: ${turned.map((a) => Math.round(a / DEG))}`); n++; }
// 5. the ring: San Francisco its own table; elsewhere the big airports within 60 NM, and nobody else on the ground
{
  setContacts(null); const ring = (m, x, z) => show('f16.rwr', 'f16', { position: { x, y: 3000, z } }, { runways: json(m) }).map((q) => q.text).filter((t) => /^[SUA]$/.test(t)).join('');
  assert.equal(ring('sf', 0, -8000), 'SSUA');
  setNavData({ origin: 'LTFM' });
  assert.equal(ring('ist', 0, -8000), 'SSS', 'İstanbul: its three airports'); assert.match(ring('tr', 345254, 84680), /^S{2,9}$/, 'over Ankara'); assert.equal(ring('tr', 0, 2e6), '', 'far from every airport'); n += 4;
}
console.log(`PASS one set of limits, the minus under the sea, the standby altitude, the bank pointer and the map's own radars (${n} cases)`);

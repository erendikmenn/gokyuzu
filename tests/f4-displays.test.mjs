// F-4E 2020 cockpit displays: one colour, every dial follows its value, and the atlas the model cuts its dials from.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISPLAY_SPECS } from '../src/avionics/index.js';
import { aoaUnits, engineReadings } from '../src/avionics/f4.js';
import { createFlightState } from '../src/avionics/core.js';
import { navData } from '../src/avionics/nav.js';
import { atlas, cells, dialQuads, gutter } from '../src/aircraft/f4/instruments.js';

// records the drawing commands; numbers must be finite and save / restore balanced
function draw(type, changes = {}, { night = 0, flight = null } = {}) {
  const def = DISPLAY_SPECS[type], ops = [], style = {};
  let depth = 0;
  const g = new Proxy(style, {
    get: (t, k) => k in t ? t[k] : k === 'measureText' ? (s) => ({ width: s.length * 18 }) : (...args) => {
      if (k === 'save') depth++;
      if (k === 'restore') assert.ok(--depth >= 0);
      assert.ok(args.every((v) => typeof v !== 'number' || Number.isFinite(v)), k);
      ops.push([k, ...args]);
    },
    set: (t, k, v) => { t[k] = v; ops.push(['set', k, v]); return true; },
  });
  const world = { environment: { night } };
  def.create({ ...def, w: def.size, h: def.size, opts: {}, layer: (paint) => ({ blit: () => paint(g) }) })(g, Object.assign(createFlightState(), changes), { world, flight, nav: navData(world) });
  assert.equal(depth, 0);
  return ops;
}

test('HUD, map page and threat ring are drawn in green only', () => {
  const air = { onGround: false, gearHandleDown: true, alt: 3000, ias: 150, aoa: 11, pitch: 8, fpa: -3, roll: 5 };
  for (const type of ['f4.hud', 'f4.mfd', 'f4.rwr']) {
    const colors = new Set(draw(type, air).filter(([op, k]) => op === 'set' && /Style$/.test(k)).map(([, , v]) => v));
    colors.delete('#000');
    assert.ok(colors.size);
    for (const c of colors) {
      const [r, gr, b] = c.match(/\w\w/g).map((h) => parseInt(h, 16));
      assert.ok(gr > 1.4 * r && gr > 1.4 * b, `${type} ${c}`);
    }
  }
  // the F-16's own key legends do not appear on the F-4
  const words = ['f4.mfd', 'f4.rwr'].flatMap((t) => draw(t, air).filter(([op]) => op === 'fillText').map(([, s]) => s));
  for (const s of ['HSD', 'FCR', 'DCPL', 'PRI', 'SEARCH']) assert.ok(!words.includes(s), s);
});

test('the AoA bracket and the dial meet the marker at the published approach angle, 19.2 units', () => {
  assert.ok(Math.abs(aoaUnits(11.7) - 19) < 1e-9 && Math.abs(aoaUnits(11.89) - 19.2) < 1e-9);
  // on speed the bracket's middle is level with the flight path marker
  const ops = draw('f4.hud', { onGround: false, gearHandleDown: true, aoa: 11.89, pitch: 8.89, fpa: -3, alt: 1000 });
  const marker = ops.find(([op, , , r]) => op === 'arc' && r === 14);
  assert.ok(ops.some(([op, x, y]) => op === 'moveTo' && x === marker[1] - 60 && Math.abs(y - marker[2]) < 1e-6));
});

test('every dial answers its own value, and only the attitude and engine dials come in pairs', () => {
  const engine = { n1: 65, ff: 400, ab: 0, running: true, present: true }, S = { engines: [{ ...engine }, { ...engine }] };
  const base = draw('f4.instruments', S);
  const starts = (ops) => Object.entries(cells).map(([kind, [x, y, size]]) => [ops.findIndex(([op, a, b]) => op === 'translate' && a === x + size / 2 && b === y + size / 2), kind]).sort((a, b) => a[0] - b[0]);
  const faces = (ops) => Object.fromEntries(starts(ops).map(([i, kind], k, all) => { assert.ok(i >= 0, kind); return [kind, JSON.stringify(ops.slice(i, all[k + 1]?.[0]))]; }));
  const before = faces(base);
  const changed = (changes, flight) => { const now = faces(draw('f4.instruments', { ...S, ...changes }, { flight })); return Object.keys(cells).filter((k) => now[k] !== before[k]); };
  assert.deepEqual(changed({ ias: 300 }), ['asi']);
  assert.deepEqual(changed({ alt: 12345 }), ['alt']);
  assert.deepEqual(changed({ vs: -1500 }), ['vvi']);
  assert.deepEqual(changed({ aoa: 12 }), ['aoa']);
  assert.deepEqual(changed({ g: 5 }), ['g']);
  assert.deepEqual(changed({ hdgMag: 211 }), ['hsi']);
  assert.deepEqual(changed({ pitch: 12, roll: 40 }), ['adi', 'standby']);
  assert.deepEqual(changed({ engines: [{ ...engine, n1: 100, ff: 4000 }, engine] }), ['flow_L', 'rpm_L', 'egt_L']);
  assert.deepEqual(changed({}, { engines: [{ nozzle: 0 }, { nozzle: 0.7 }] }), ['nozzle_R']);
  assert.notDeepEqual(draw('f4.instruments', S, { night: 1 }), base);
});

test('engine gauges stay inside the published figures', () => {
  const at = (n1, ab, ff) => engineReadings({ n1, ab, ff, running: true, present: true });
  const idle = at(65, 0, 577), mil = at(100, 0, 4341), max = at(100, 1, 14400);
  assert.ok(idle.egt >= 220 && idle.egt <= 420 && mil.egt > idle.egt && Math.abs(max.egt - 678) < 1e-9);   // [K18]
  assert.ok(idle.flow > 0.8 && idle.flow < 1.5);                                                          // 800–1,500 lb/h [K16]
  assert.ok(max.flow > 0.6 * mil.flow && max.flow < 12);   // the afterburner's fuel is not on the gauge [K16]
  assert.deepEqual(engineReadings(undefined), { flow: 0, rpm: 0, egt: 0, nozzle: 0 });
});

test('dial cells stay in the atlas without overlap, and the quads show whole faces', () => {
  const list = Object.values(cells);
  for (const [x, y, s] of list) assert.ok(x >= 0 && y >= 0 && x + s <= atlas && y + s <= atlas);
  for (const [i, [x, y, s]] of list.entries()) for (const [u, v, t] of list.slice(i + 1)) assert.ok(x + s <= u || u + t <= x || y + s <= v || v + t <= y);
  const q = dialQuads({ adi: [0, 0.1, 0.06], rpm_R: [0.3, -0.1, 0.022] });
  assert.equal(q.position.length, 24); assert.equal(q.index.length, 12);
  assert.ok(Math.abs(q.position[3] - 0.06 * 192 / (192 - 2 * gutter)) < 1e-9);                     // face radius = r
  assert.deepEqual(q.uv.slice(0, 8), [0, 1, 192 / atlas, 1, 0, 1 - 192 / atlas, 192 / atlas, 1 - 192 / atlas]);
  // anticlockwise seen from the pilot (+z)
  const [a, b, c] = q.index.slice(0, 3).map((i) => q.position.slice(3 * i, 3 * i + 2));
  assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0);
});

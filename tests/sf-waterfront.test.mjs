// San Francisco's moored ships, marinas and piers (blender/landmarks/waterfront.py): they float, stand clear of the
// Oakland cranes and get simpler with distance.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { waterMask } from '../tools/geo/airport_refine.mjs';

const root = new URL('../', import.meta.url).pathname, dir = `${root}assets/sf/landmarks/`;
const all = fs.existsSync(`${dir}index.json`) ? JSON.parse(fs.readFileSync(`${dir}index.json`, 'utf8')).landmarks : [], byId = new Map(all.map((d) => [d.id, d]));
const skip = !byId.has('sf_piers') && 'no waterfront models here', wet = skip ? null : waterMask(`${root}assets/sf/terrain`), FLEETS = ['sf_ships', 'oakland_ships', 'alameda_ships'];
/** Corners and centre line of a collision box in map metres. */
const plan = (def, b, inst = [0, 0, 0, 0]) => {
  const at = (x, z, yaw) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
  const c = at(b.c[0], b.c[2], inst[3]), yaw = (b.yaw || 0) + inst[3] - (def.heading || 0), o = def.origin;
  const p = (u, v) => { const q = at(b.h[0] * u, b.h[2] * v, yaw); return [o.x + inst[0] + c[0] + q[0], o.z + inst[2] + c[1] + q[1]]; };
  return { p, y0: (inst[1] || 0) + b.c[1] - b.h[1], y1: (inst[1] || 0) + b.c[1] + b.h[1] };
};
const inside = (box, [x, z]) => {
  const [a, b, d] = [box.p(-1, -1), box.p(1, -1), box.p(-1, 1)], f = (q) => ((x - a[0]) * (q[0] - a[0]) + (z - a[1]) * (q[1] - a[1])) / ((q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2);
  return f(b) >= 0 && f(b) <= 1 && f(d) >= 0 && f(d) <= 1;
};
const grid = (box, n = 12) => { const r = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) r.push(box.p(i / n * 2 - 1, j / n * 2 - 1)); return r; };

test('every waterfront model is indexed, on the water line, and simpler with distance', { skip }, () => {
  const mine = all.filter((d) => /^wf_/.test(d.id) || [...FLEETS, 'sf_piers', 'hunters_crane'].includes(d.id));
  assert.ok(mine.length >= 16, `${mine.length}`);
  for (const d of mine) {
    assert.ok(d.tris[0] >= d.tris[1] && d.tris[1] > d.tris[2], `${d.id} ${JSON.stringify(d.tris)}`);
    assert.ok(d.tris[0] < 45000, `${d.id} ${d.tris[0]}`);
    for (const l of d.lods) assert.ok(fs.existsSync(root + l.url), l.url);
    if (d.id !== 'hunters_crane') assert.equal(d.base, 'absolute', d.id);
  }
});

test('hulls lie in the water', { skip }, () => {
  let ships = 0;
  for (const id of FLEETS) for (const b of byId.get(id).collision) {
    const q = plan(byId.get(id), b);
    if (q.y0 > -0.5) continue;   // a deckhouse
    const g = grid(q), dry = g.filter((v) => !wet(...v)).length / g.length;
    ships++;
    assert.ok(dry < 0.12, `${id} ${b.n} at ${q.p(0, 0).map(Math.round)}: ${(dry * 100).toFixed(0)} % ashore`);
  }
  assert.ok(ships >= 17, `${ships} hulls`);
});

test('the container ships stand under the raised part of the cranes, not in their legs or lowered booms', { skip }, () => {
  const ship = byId.get('oakland_ships'), decks = ship.collision.map((b) => plan(ship, b));
  for (const id of ['oakland_cranes', 'oakland_cranes_up']) {
    const crane = byId.get(id);
    for (const inst of crane.instances) for (const b of crane.collision) {
      const c = plan(crane, b, [inst[0], 4, inst[2], inst[3]]), g = grid(c);
      for (const s of decks) if (g.some((v) => inside(s, v))) assert.ok(s.y1 < c.y0 || s.y0 > c.y1, `${id} at ${c.p(0, 0).map(Math.round)}: ship ${s.y0.toFixed(0)}..${s.y1.toFixed(0)} m, crane ${c.y0.toFixed(0)}..${c.y1.toFixed(0)} m`);
    }
  }
});

test('boats and docks are afloat', { skip }, () => {
  const W = JSON.parse(fs.readFileSync(`${root}blender/landmarks/waterfront.json`, 'utf8')).regions;
  const boats = Object.values(W).flatMap((r) => r.boats), docks = Object.values(W).flatMap((r) => r.docks);
  assert.ok(boats.length > 5000 && docks.length > 2000);
  assert.ok(boats.every((b) => wet(b[0], b[1])));
  assert.ok(docks.filter((d) => !wet((d[0] + d[2]) / 2, (d[1] + d[3]) / 2)).length < docks.length * 0.01);
});

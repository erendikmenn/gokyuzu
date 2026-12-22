// San Francisco's modelled sights (blender/landmarks/sights.py): place, height above the ground, detail levels, and that the
// city's plain box is gone where one stands.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url).pathname, J = (f) => JSON.parse(fs.readFileSync(root + f, 'utf8'));
const byId = new Map((fs.existsSync(root + 'assets/sf/landmarks/index.json') ? J('assets/sf/landmarks/index.json').landmarks : []).map((d) => [d.id, d])), skip = !byId.has('grace_cathedral') && 'no modelled sights here';
const plans = J('blender/landmarks/sights.json');
const patches = J('tools/geo/city_patches_sf.json').patches;
/** id → [plan in sights.json, highest point (m, published or in the map data), tolerance] */
const SIGHTS = {
  grace_cathedral: ['grace', 75.3, 2.5], st_marys_cathedral: ['stmary', 57.9 + 16.8, 0.5], st_ignatius: ['ignatius', 61, 1], sts_peter_paul: ['peter_paul', 58, 1],
  mission_dolores: ['dolores', 32, 2], conservatory: ['conservatory', 18.3, 1.5], dutch_windmill: ['dutch_mill', null], murphy_windmill: ['murphy_mill', null],
  academy_of_sciences: ['academy', 17, 1.5], de_young: ['deyoung', 44, 0.5], legion_of_honor: ['legion', 14.5, 0.5], cow_palace: ['cow_palace', 24, 0.5],
  sather_tower: ['sather', 93.6, 0.5], memorial_stadium: ['memorial', 33.5, 1], oakland_city_hall: ['oakland_city_hall', 97.5, 0.5], tribune_tower: ['tribune', 93, 1],
  christ_the_light: ['christ_the_light', 41, 0.5], oakland_temple: ['oakland_temple', 52, 1], claremont: ['claremont', 49, 0.5], oakland_arena: ['oakland_arena', 33.6, 1],
  sfmoma: ['sfmoma', 60, 0.5],
};

test('each sight stands on its mapped plan with its published height', { skip }, () => {
  for (const [id, [plan, h, tol]] of Object.entries(SIGHTS)) {
    const d = byId.get(id), p = plans[plan];
    assert.ok(d, id);
    assert.equal(d.base, 'terrain', id);
    assert.ok(Math.hypot(d.origin.x - p.c[0], d.origin.z - p.c[1]) < 1, id);
    if (h !== null) assert.ok(Math.abs(d.bounds.max[1] - h) <= tol, `${id}: ${d.bounds.max[1].toFixed(1)} m, expected ${h}`);
    const size = [0, 2].map((a) => d.bounds.max[a] - d.bounds.min[a]).sort((a, b) => b - a);
    if (!/windmill|arena|stadium/.test(id)) assert.ok(size[0] < Math.hypot(...p.size) * 1.9 && size[0] > p.size[1] * 0.9, `${id} ${size.map(Math.round)} on ${p.size}`);
    assert.ok(d.collision.length, `${id} can be flown through`);
    assert.ok(d.tris[0] >= d.tris[1] && d.tris[1] >= d.tris[2] && d.tris[0] < 4000, `${id} ${JSON.stringify(d.tris)}`);
    assert.ok(patches.some((q) => q.circle && Math.hypot(q.circle[0] - p.c[0], q.circle[1] - p.c[1]) < 55), `${id}: the city's box still stands there`);
  }
});

test('the Coliseum lies around its field, seats above the ground below them', { skip }, () => {
  const d = byId.get('oakland_coliseum');
  assert.equal(d.base, 'absolute');
  assert.ok(d.bounds.min[1] > -8 && d.bounds.max[1] < 45);
  for (const b of d.collision) assert.ok(Math.hypot(b.c[0], b.c[2]) - Math.max(b.h[2], 0) > 60, 'nothing solid over the field');
});

test('Civic Center and Fort Mason: every building of the group has its own box and none of the old ones is left', { skip }, () => {
  for (const [id, keys] of [['civic_center', ['opera', 'veterans', 'davies', 'asian']], ['fort_mason', ['mason_a', 'mason_b', 'mason_c', 'mason_d', 'mason_e']]]) {
    const d = byId.get(id);
    assert.ok(d && d.tris[0] < 4000 && d.tris[2] < 1000, id);
    for (const k of keys) {
      const [x, z] = [plans[k].c[0] - d.origin.x, plans[k].c[1] - d.origin.z];
      assert.ok(d.collision.some((b) => Math.hypot(b.c[0] - x, b.c[2] - z) < 12), `${k} can be flown through`);
      assert.ok(patches.some((q) => q.circle && Math.hypot(q.circle[0] - plans[k].c[0], q.circle[1] - plans[k].c[1]) < 25), `${k}: the city's box still stands there`);
    }
  }
});

test('the Federal Building and the Ghirardelli sign stand where the map has them', { skip }, () => {
  // [id, x, z, highest point above the ground (m), tolerance]: the screen's fold rises 4 m (an estimate) over the
  // published 71.3 m roof; the sign's top is an estimate too (sights.py)
  for (const [id, x, z, top, tol] of [['federal_building', -3416, -17783, 71.3 + 4, 0.5], ['ghirardelli', -4388, -20675, 29.6, 1.5]]) {
    const d = byId.get(id);
    assert.ok(d, id);
    assert.equal(d.base, 'terrain', id);
    assert.ok(Math.hypot(d.origin.x - x, d.origin.z - z) < 2, id);
    assert.ok(Math.abs(d.bounds.max[1] - top) <= tol, `${id} ${d.bounds.max[1]}`);
    assert.ok(d.collision.length && d.tris[0] >= d.tris[1] && d.tris[1] >= d.tris[2] && d.tris[0] < 1500, id);
  }
});

test('the Bay Lights fade with distance, a few of them stay', { skip }, () => {
  const d = byId.get('bay_bridge_west'), led = d.lights.filter((L) => L.c === '#f4f6ff');
  assert.ok(d.bridgeLights.length > 1000 && d.bridgeLights.every((L) => L.k === 'lamp' && L.c === '#f4f6ff'));
  assert.ok(led.length > 200 && led.length < 450 && d.lights.some((L) => L.k === 'warn'));
  assert.ok(d.lights.every((L) => L.k !== 'lamp' || L.far), 'a lamp that fades with them');
  assert.match(fs.readFileSync(root + 'src/world-sf/landmarks.js', 'utf8'), /L\.k === 'lamp' && !L\.far \? apart : 0\)/);
});

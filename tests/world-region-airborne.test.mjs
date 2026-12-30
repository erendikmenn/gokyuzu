// World free flight may offer a local airborne start only at its home
// field. Use the published strips, true local projections and menu filters.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildSpawns as bay } from '../src/app/spawns.js';
import { buildSpawns as ist } from '../src/maps/ist.js';
import { AIRCRAFT } from '../src/aircraft/registry.js';
import { findApproach } from '../src/flight/fixedwing-autopilot.js';
import { regionCatalog } from '../src/maps/world/region-grid.js';
import { regionalViews } from '../src/maps/world/region-starts.js';
import { worldAnchor } from '../src/maps/world/game-map.js';
import { startOptions } from '../src/maps/world/plan-gate.js';
import { practiceStart } from '../src/maps/world/approach-clearance.js';

const catalog = regionCatalog({loadJSON: async path => JSON.parse(await readFile(path, 'utf8'))});
const fields = new Map();
for (const [region, build] of [['sf', bay], ['ist', ist]]) {
  const { grid, runways } = await catalog.read(region);
  for (const { icao, center } of runways.airports) {
    const record = await catalog.align({ id:icao, icao, runways:[], ...grid.point(center.x, center.z) });
    fields.set(icao, { record, grid, original:build(runways), views:await regionalViews(catalog, record) });
  }
}

function samePose(grid, utm, start, ref) {
  assert.ok(start?.airborne && ref?.airborne, ref?.id);
  assert.equal(start.altitude, ref.altitude);
  const point = d => grid.position(utm.inv(start.x + d*Math.sin(start.heading), -start.z + d*Math.cos(start.heading)));
  const p = point(0), q = point(25);
  assert.ok(Math.hypot(p.x-ref.x, p.z-ref.z) < .002, ref.id + ' local position');
  assert.ok(Math.cos(Math.atan2(q.x-p.x, p.z-q.z) - ref.heading) > .9999999999, ref.id + ' local heading');
}

const matches = {
  KSFO:['AIR-SFO-FINAL', '28L'],
  LTFJ:['IST-AIR-LTFJ-FINAL', '06L'],
  LTFM:['IST-AIR-LTFM-FINAL', '35R'],
};
for (const [icao, { record, grid, original, views }] of fields) {
  const ordinary = worldAnchor(record);
  const { spawns, defaultSpawns, utm, runways } = worldAnchor(record, null, views);
  const primary = 'WORLD-FINAL-' + icao;
  assert.equal(spawns.find(s => s.id === primary).runwayEnd, ordinary.spawns.find(s => s.id === primary).runwayEnd);
  assert.equal(defaultSpawns.a350, ordinary.defaultSpawns.a350, 'default remains on runway');
  const [refId, end] = matches[icao] || [];
  const finals = spawns.filter(s => s.final);
  assert.equal(finals.length, end && end !== finals[0].runwayEnd ? 2 : 1, icao);
  const hover = spawns.find(s => s.hover);
  if (end) {
    const s = finals.find(s => s.runwayEnd === end);
    samePose(grid, utm, s, original.find(p => p.id === refId));
    assert.match(s.name, /özgün/i);
    assert.ok(s.name.includes(end));
    assert.equal(findApproach(runways, s.x, s.z, s.heading)?.ident, end);
    assert.equal(practiceStart(s, { levelAt:()=>2, getHeight:()=>0 }), s);
    assert.notEqual(practiceStart(s, { levelAt:()=>0, getHeight:()=>0 }), s, 'terrain safety retained');
    assert.ok(startOptions(spawns, runways.airports[0], {id:'a350', category:'airliner'}).includes(s));
  }
  if (record.regional === 'ist') {
    samePose(grid, utm, hover, original.find(s => s.id === 'IST-HOVER-GALATA'));
    assert.equal(defaultSpawns.uh60, hover.id);
    for (const a of AIRCRAFT)
      assert.equal(startOptions(spawns, runways.airports[0], a).includes(hover), a.category === 'helicopter', a.id);
  } else assert.equal(hover, undefined);
  // A destination, even one with its own survey, must retain the route and automatic gate defaults.
  const target = fields.get(record.regional === 'ist' ? 'KSFO' : 'LTFM').record;
  const trip = worldAnchor(record, target, views), plain = worldAnchor(record, target);
  assert.equal(trip.spawns.some(s => s.hover), false);
  assert.deepEqual(trip.spawns.filter(s => s.final), plain.spawns.filter(s => s.final));
  assert.deepEqual(trip.defaultSpawns, plain.defaultSpawns);
}
const { record, views } = fields.get('KSFO');
const removed = { ...record, runways:record.runways.filter(r => ![r.aIdent, r.bIdent].includes('28L')) };
assert.ok(worldAnchor(removed, null, views).spawns.every(s => s.runwayEnd !== '28L'));
console.log('PASS local final positions, approach identities, Galata helicopter menu and six unaffected planned routes');

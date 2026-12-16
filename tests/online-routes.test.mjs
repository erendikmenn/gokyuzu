// Look up real local identifiers without ever sending map geometry to the
// room server. Keep this branch testable with or without the regional pack.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { buildSpawns as sf } from '../src/app/spawns.js';
import { buildSpawns as ist } from '../src/maps/ist.js';
import { DESTINATIONS, regionalCity, settings } from '../src/online/protocol.js';
import { routeChoices } from '../src/online/lobby.js';

const tr = {
  IST: ['AIR-IST', 'FINAL-IST', 'LTFM-35L', 'LTFM-34L', 'LTFM-17R', 'LTFJ-06L', 'LTFJ-24R', 'LTBA-05'],
  ANK: ['AIR-ANK', 'FINAL-ANK', 'LTAC-03R', 'LTAC-21L', 'LTAC-03C', 'LTAC-21C', 'LTAC-03L', 'LTAC-21R'],
  IZM: ['AIR-IZM', 'FINAL-IZM', 'LTBJ-34R', 'LTBJ-16L', 'LTBJ-34L', 'LTBJ-16R', 'LTBL-09', 'LTBL-27'],
};
const dep = (spawn, map = 'tr') => ({ map, spawn, mode: 'free', night: false });
const cityTable = { map: { id: 'tr', cities: [...DESTINATIONS, 'other'].map((id) => ({ id })) } };
for (const [city, suffixes] of Object.entries(tr)) for (const suffix of suffixes) {
  const s = dep('TR-' + suffix);
  assert.equal(regionalCity(s.spawn), city);
  const p = { id: s.spawn, city, final: suffix.startsWith('FINAL-') };
  assert.deepEqual(routeChoices(cityTable, p).map((c) => c.id), p.final ? [] : DESTINATIONS.filter((id) => id !== city));
  assert.deepEqual(routeChoices(cityTable, { ...p, city: 'other' }), []);
  assert.deepEqual(settings(s), s);
  assert.equal(settings({ ...s, map: 'ist' }), null);
  assert.equal(settings({ ...s, map: 'sf' }), null);
  assert.deepEqual(settings({ ...s, night: true }), { ...s, night: true });
  for (const destination of [...DESTINATIONS, null, 3, {}, 'SFO', 'toString', 'ank', '', 'ANK/IZM']) {
    const proposal = { ...s, destination };
    const allow = DESTINATIONS.includes(destination) && city !== destination && !suffix.startsWith('FINAL-');
    assert.deepEqual(settings(proposal), allow ? proposal : null);
    assert.equal(settings({ ...proposal, mode: 'tag' }), null);
  }
}
let checked = 0;
for (const [map, build] of [['sf', sf], ['ist', ist]]) {
  const file = new URL('../data/' + map + '/runways.json', import.meta.url);
  if (!fs.existsSync(file)) continue;
  for (const spawn of build(JSON.parse(fs.readFileSync(file, 'utf8')))) {
    checked++;
    const s = dep(spawn.id, map);
    assert.deepEqual(settings(s), s);
    assert.deepEqual(settings({ ...s, night: true }), map === 'ist' ? { ...s, night: true } : null);
    assert.equal(settings({ ...s, destination: 'ANK' }), null);
    assert.equal(settings({ ...s, map: 'tr' }), null);
    assert.equal(settings({ ...s, map: map === 'ist' ? 'sf' : 'ist' }), null);
  }
}
for (const id of ['IST-AIR-BOGAZ', 'AIR-GGB', 'TR-AIR-XYZ', 'TR-LTAC', 'TR-LTZZ-03C']) assert.equal(settings(dep(id)), null);
console.log('PASS ' + Object.values(tr).flat().length + ' regional starts, optional route compatibility and ' + checked + ' cross-map spawn checks');

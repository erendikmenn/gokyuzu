// The stores page (src/avionics/stores-page.js): every station has its own box inside the screen, and nothing overlaps.
import { STORES, CARRIERS } from '../src/weapons/catalog.js';
import { createStoresPage, placeStations, shortName, withStores } from '../src/avionics/stores-page.js';
import { AIRSHOW } from '../src/avionics/airshow.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { storesPage } from '../src/aircraft/display-options.js';
import { PRESETS } from '../src/weapons/mounts.js';
import { flightLoad } from '../src/weapons/carry.js';

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };
const lists = {
  'nine stations': [-4.7, -4, -3, -1.8, 0, 1.8, 3, 4, 4.7].map((x, i) => ({ station: i + 1, x, name: 'AIM-120C' })),
  'the F-4 with everything': [-3.34, -2.4, -2.07, -1.7, -0.6, -0.61, 0, 0.6, 0.61, 1.7, 2.07, 2.4, 3.34].map((x, i) => ({ station: i + 1, x, name: 'AIM-7' })),
  'one side only': [1.8, 3, 4].map((x, i) => ({ station: i + 6, x, name: 'Mk 82' })),
  'three below the body': [-0.4, 0, 0.4].map((x, i) => ({ station: i + 4, x, name: 'AIM-7', bay: true })),
  'four wells and four pylons': [-4, -2, -0.6, -0.6, 0, 0.6, 0.6, 2, 4].map((x, i) => ({ station: i + 1, x, name: 'AIM-7' })),
};
for (const [name, list] of Object.entries(lists)) {
  const at = placeStations(list);
  check(at.length === list.length, `${name}: all ${list.length} are shown`);
  check(at.every(({ x, y }) => x >= 100 && x <= 900 && y >= 215 && y + 75 <= 850), `${name}: inside the screen, above the weights`);
  check(at.every((a, i) => at.every((b, j) => i === j || Math.abs(a.x - b.x) >= 190 || Math.abs(a.y - b.y) >= 150)), `${name}: no box on another`);
  check(at.every(({ e, x }) => Math.sign(Math.round(e.x * 10)) === Math.sign(x - 500)), `${name}: the left wing is on the left`);
}
const long = [...STORES, ...CARRIERS.filter((c) => c.fuelKg)].map((e) => shortName(e.name)).filter((n) => n.length > 9);
check(!long.length, `every store's name fits its box ${long}`);
// F6 (storesPage.on): the page comes in place of the map (KAAN: the engines) only while something is carried, with every name and the weight
{
  const said = [], g = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (v) => said.push(String(v)) : () => ({})), set: () => true });
  const loads = Object.fromEntries(['f16', 'kaan'].map((id) => [id, flightLoad(id, PRESETS[id].find((p) => p.id === 'kgk82').load)]));
  const mfd = withStores(() => said.push('map'), createStoresPage({}, { colors: {}, frame: { blit() {} } })), S = createFlightState(), wide = AIRSHOW['airshow.wide'].create({ w: 1250 });
  const f16 = (load) => { said.length = 0; mfd(g, { spec: { load }, mass: 15000 }); return [...said]; };
  const kaan = (load) => { said.length = 0; readFlight(S, { fuel: 9000, engines: [{ n1: 0.8 }, { n1: 0.8 }], spec: { mass: {}, load } }, null, 1 / 30); wide(g, S, { nav: { airports: [] } }); return [...said]; };
  const kg = (load) => `${Math.round(load.mass / 10) * 10} KG`;
  storesPage.on = false;
  check(f16(loads.f16).join() === 'map' && kaan(loads.kaan).includes('MOTORLAR'), 'switched off: the map, the engines');
  storesPage.on = true;
  check(f16(undefined).join() === 'map' && kaan(undefined).includes('MOTORLAR'), 'nothing carried: the same');
  const a = f16(loads.f16), b = kaan(loads.kaan);
  check(!a.includes('map') && loads.f16.list.every((e) => a.includes(shortName(e.name)) && a.includes(String(e.station))) && a.includes(`STORES ${kg(loads.f16)}`) && a.includes('GW 15000 KG'), `F-16: ${a.join(' ')}`);
  check(!b.includes('MOTORLAR') && loads.kaan.list.every((e) => b.includes(e.name) && b.includes(String(e.station))) && b.includes(kg(loads.kaan)) && b.includes('9000 KG'), `KAAN: ${b.join(' ')}`);
  storesPage.on = false;
}
if (failed) process.exit(1);

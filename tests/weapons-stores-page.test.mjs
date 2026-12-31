// The stores page (src/avionics/stores-page.js): every station has its own box inside the screen, and nothing overlaps.
import { STORES, CARRIERS } from '../src/weapons/catalog.js';
import { placeStations, shortName } from '../src/avionics/stores-page.js';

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
if (failed) process.exit(1);

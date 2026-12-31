// A chosen load as text and back (src/weapons/carry.js): every preset fits, reads back the same and may take off.
import { flightLoad, overweight, readLoad, sharedLoad, writeLoad } from '../src/weapons/carry.js';
import { PRESETS, stationsOf } from '../src/weapons/mounts.js';
import { loadedSpec } from '../src/weapons/loaded-spec.js';

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };
for (const id of ['f16', 'f4', 'kaan']) {
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default;
  for (const p of PRESETS[id]) {
    const load = readLoad(id, writeLoad(p.load)), over = overweight(spec, id, p.load), f = flightLoad(id, p.load);
    check(load && writeLoad(load) === writeLoad(p.load), `${id} ${p.id}: reads back the same`);
    check(sharedLoad(id, writeLoad(p.load)) === writeLoad(p.load) && sharedLoad(id, p.id) === writeLoad(p.load), `${id} ${p.id}: the same in an online room`);
    check(over === 0, `${id} ${p.id}: ${Math.round(spec.mass.typical + f.mass + f.fuel)} of ${spec.mass.mtow} kg`);
    check(f.list.length === Object.keys(p.load).length && loadedSpec(spec, f) !== spec, `${id} ${p.id}: ${f.list.length} stations listed, the flight feels them`);
  }
  check(readLoad(id, 'sade') === null && readLoad(id, '') === null, `${id}: nothing chosen, nothing carried`);
  check(readLoad(id, `${stationsOf(id)[0].id}:nothing`) === null && readLoad(id, '99:mk82') === null && readLoad(id, '<b>') === null, `${id}: what does not fit is not carried`);
}
if (failed) process.exit(1);

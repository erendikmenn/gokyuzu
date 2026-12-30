import assert from 'node:assert/strict';
import { Vector4 } from 'three';
import { cities, cityBasis, surveyAt } from '../src/maps/world/surveys.js';

for (const city of cities) {
  const p = { ...city, altitudeM:1550 };
  assert.equal(surveyAt(p),city);
  assert.equal(surveyAt({ ...p, altitudeM:8500 },city),null);
  for (const d of [-.05,0,.05]) {
    const origin = { lat:p.lat+d, lon:p.lon+d };
    const v = new Vector4();
    cityBasis(city.z,origin,v);
    const u = p.lon+180-Math.floor(180+origin.lon);
    const s = 90-p.lat-Math.floor(90-origin.lat);
    assert.ok(Math.abs((u-v.x)*v.z)<1e-6 && Math.abs((s-v.y)*v.w)<1e-6);
    assert.ok(Math.abs(v.w*(2000/111319.49)-.5)<1e-6);
  }
}
console.log('PASS north-up urban overlays and whole-degree transitions');

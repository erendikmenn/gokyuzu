import assert from 'node:assert/strict';
import { sideApronLink } from '../src/ground/apron-join.js';
import { atStand } from '../src/ground/stands.js';
import { towOptions } from '../src/ground/tow-path.js';
import { worldApron } from '../src/ground/world-apron.js';
import jet from '../src/aircraft/a350/spec.js';

for (const sign of [1, -1]) for (const h of [0, 71.5, 334]) {
  const stop = { x: 654321.25, z: -4987103.5, h, nose: 25.91 };
  const origin = atStand(stop, -stop.nose);
  const gate = { ...origin, icao: 'TEST', id: '1', mapped: true, stop, headingDeg: h, heading: h*Math.PI/180 };
  const at = (back, side) => atStand(stop, -back, side);
  const depth = p => (p.z-stop.z)*Math.cos(gate.heading) - (p.x-stop.x)*Math.sin(gate.heading);
  const flat = p => depth(p) < 120;
  const axis = back => [at(back,-300),at(back,300)];
  const cross = [{ ends: axis(97), width: 45 }];
  const runways = [{ ends: axis(400), width: 45 }];
  const passive = [at(35,sign*114),at(151,sign*114)];
  const paths = [axis(0),passive,axis(192)];
  gate.chartPaths = () => paths;
  const field = { gate, x: origin.x, z: origin.z, radius: 1600, regional: 'test' };
  const apt = worldApron(field, { runways }, null, jet);
  assert.equal(apt.taxiPaths(),paths,'chart alone cannot infer pavement');
  gate.paved = flat;
  const result = apt.taxiPaths();
  assert.equal(result,apt.taxiPaths(),'keep chart identity while driving');
  assert.equal(paths.length,3,'no new edge in the original graph');
  assert.equal(result.length,4);
  const link = result.at(-1);
  assert.ok(link.apronExit && Math.abs(depth(link[0])-97) < 1e-6);
  for (const inbound of [true,false]) {
    const turns = towOptions(stop,jet,[link],null,{inbound});
    assert.ok(turns.length > 0);
    for (const path of turns) {
      const right = Math.sin((path.exit.h-h)*Math.PI/180);
      assert.ok(right * sign * (inbound ? -1 : 1) > .99);
    }
  }
  gate.paved = p => flat(p) && Math.abs(p.x-stop.x) > 1000;
  assert.equal(apt.taxiPaths(),paths,'a replaced pad cannot leave a stale lead-in');
  gate.paved = flat;
  assert.equal(sideApronLink(gate,paths,cross),null,'reject an intersecting runway');
  assert.equal(sideApronLink(gate,[...paths,axis(98)],runways),null,'preserve the surveyed centre line');
  assert.equal(sideApronLink(gate,[[at(35,sign*114),at(151,sign*100)]],runways),null,'no sharp turn across a diagonal lane');
  assert.equal(sideApronLink({...gate,mapped:false},paths,runways),null);
  assert.equal(sideApronLink({...gate,paved:p=>Math.abs(depth(p)-97)>2},paths,runways),null,'no crossing a gap in the apron');
}
console.log('PASS rotated and mirrored apron links use only contiguous regional pavement and preserve runway separation');

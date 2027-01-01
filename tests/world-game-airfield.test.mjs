// Native airport topology, including a distant projected arrival, without
// downloading the catalogue or contacting an external map server.
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { worldGate } from '../src/maps/world/game-gate.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { localFrame } from '../src/maps/world/geo.js';

globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
}) }) };

// OurAirports public-domain sample. Store only one centreline at each site.
const cases = [
  ['LTFM', 41.274874, 28.732136, '17L', 41.298828125, 28.727039337, '35R', 41.261920929, 28.727760315],
  ['KSFO', 37.619806, -122.374821, '10L', 37.628742, -122.39341, '28R', 37.613538, -122.35716],
  ['KJFK', 40.639447, -73.779317, '13R', 40.648399, -73.816704, '31L', 40.627899, -73.771599],
];
for (const [icao, lat, lon, n1, a, b, n2, c, d] of cases) {
  const field = { id: icao, lat, lon };
  const frame = localFrame(field);
  const utm = {
    fwd(lon, lat) {
      const { x, z } = frame.toLocal({ lat, lon });
      return [x + 9700000, 4400000 - z];
    },
  };
  function end(ident, lat, lon) {
    const [x, north] = utm.fwd(lon, lat);
    return { x, z: -north, ident };
  }
  const ends = [end(n1, a, b), end(n2, c, d)];
  const airport = { icao, runways: [{ ends, width: 60 }], elevation: 38 };
  const group = new Group();
  const site = gameAirfield(group, field, [{ icao: 'OTHER' }, airport], utm, .85);
  const [strip, mapped] = group.children;
  assert.equal(strip.name, icao + ' ' + n1 + '/' + n2);
  assert.equal(mapped.name, 'airfield-' + icao);
  assert.equal(mapped.children.length, 4);
  assert.deepEqual(site.gate, worldGate(airport, utm));
  const target = strip.getObjectByName('world-gate-' + icao);
  assert.ok(target.getObjectByName(site.gate.label));
  const at = target.localToWorld(new Vector3(0, 0, 0));
  assert.ok(Math.hypot(at.x - site.gate.x, at.z - site.gate.z) < .001);
  const stop = target.localToWorld(new Vector3(0, 0, -25.91));
  assert.ok(Math.hypot(stop.x - site.gate.stop.x, stop.z - site.gate.stop.z) < .001);
  const locator = target.getObjectByName('gate-locator');
  site.update({ x: site.gate.x + 320, z: site.gate.z + 80 });
  assert.ok(target.visible && !locator.visible, 'nobody on the way in');
  site.gate.inbound = true;
  site.update({ x: site.gate.x + 320, z: site.gate.z + 80 });
  assert.ok(target.visible && locator.visible);
  site.update(site.gate.entry);
  assert.ok(target.visible && !locator.visible);
  assert.equal(mapped.position.y, site.elevation);
  const course = strip.children[1];
  for (const [i, end] of ends.entries()) {
    const p = course.localToWorld(new Vector3(0, 0, (.5 - i) * course.geometry.parameters.height));
    assert.ok(Math.hypot(p.x - end.x, p.z - end.z, p.y - site.elevation) < 1e-6);
    assert.ok(site.excludes(p.x, p.z));
  }
  assert.ok(site.excludes(9700000, -4400000), 'field boundary covers airport reference point');
  assert.ok(!site.excludes(0, 0));
  let triangles = 0;
  for (const name of ['terminals', 'taxiways', 'aprons']) {
    const mesh = mapped.getObjectByName(name);
    triangles += mesh.geometry.index.count / 3;
    if (name === 'terminals') assert.ok(mesh.castShadow);
    if (name === 'aprons') {
      const detail = mesh.geometry.getAttribute('detail');
      let bars = 0;
      for (let i = 0; i < detail.count; i++) if (detail.getZ(i) === 4) bars++;
      assert.ok(bars >= 70 * 16, 'mapped gates supply centreline and stop bars');
    }
    const pos = mesh.geometry.getAttribute('position');
    assert.ok(pos.count > 200 && pos.count === mesh.geometry.getAttribute('detail').count);
    for (let j = 0; j < pos.count; j++) {
      assert.ok(Math.hypot(pos.getX(j), pos.getZ(j)) <= site.radius);
      assert.ok(Number.isFinite(pos.getY(j)));
      if (name === 'terminals') {
        const [a, b] = ends;
        const dx = b.x - a.x, dz = b.z - a.z;
        const u = pos.getX(j) + site.x - a.x, v = pos.getZ(j) + site.z - a.z;
        const t = Math.max(0, Math.min(1, (u * dx + v * dz) / (dx * dx + dz * dz)));
        assert.ok(Math.hypot(u - dx * t, v - dz * t) > 60, 'no buildings on runway shoulders');
      }
    }
  }
  const lamps = mapped.getObjectByName('taxi-centerline');
  assert.ok(lamps.count > 500 && lamps.count < 3000);
  assert.ok(triangles < 16000);
  site.update({ x: 0, z: 0 });
  assert.ok(!mapped.visible && !strip.visible);
  site.update({ x: site.x, z: site.z });
  assert.ok(mapped.visible && strip.visible && lamps.visible);
  site.dispose();
  console.log('PASS', icao, 'arrival alignment, perimeter, clear runway,', triangles, 'triangles,', lamps.count, 'inset lamps');
}
assert.equal(gameAirfield(new Group(), {}, []), null);
const group = new Group();
const field = gameAirfield(group, { id: 'LOCAL' }, [{ icao: 'LOCAL', runways: [{ width: 18, ends: [
  { x: 10, z: 500, ident: '36' }, { x: 10, z: -500, ident: '18' },
] }] }]);
assert.equal(group.children.length, 1);
assert.ok(group.getObjectByName('Park 01'));
assert.ok(field.excludes(field.gate.x, field.gate.z));
assert.ok(field.excludes(10, 100) && !field.excludes(210, 100));
console.log('PASS unknown airfield leaves surrounding buildings available to the city stream');

// Exercise the streamed path separately, using no resident high-detail plan.
const testMap = new Group(), key = '8192-8192', tile = { slot: 4, key, x: 8192, y: 8192 };
const frame = localFrame({ lon: .0109863, lat: -.0109863 });
const utm = { fwd(lon, lat) { const p = frame.toLocal({ lon, lat }); return [p.x, -p.z]; } };
const generic = gameAirfield(testMap, { id: 'ZZZZ' }, [{ icao: 'ZZZZ', elevation: 4, runways: [
  { width: 45, ends: [{ x: 0, z: 1400, ident: '36' }, { x: 0, z: -1400, ident: '18' }] },
] }], utm);
const fixture = {
  tile: [8192, 8192], taxi: [[2530, 2250, 2470, 2200, 2470, 1400]],
  apron: [[[2090, 1590, 2380, 1590, 2380, 2350, 2090, 2350]]],
};
const fallback = testMap.getObjectByName('regional-station');
assert.ok(generic.needsTiles && fallback.visible && fallback.getObjectByName('terminals'));
assert.ok(fallback.getObjectByName('regional-apron'));
assert.ok(fallback.children.some(m => m.isInstancedMesh));
generic.install(tile, fixture);
const detail = testMap.getObjectByName('aeroways-' + key);
assert.ok(!fallback.visible && detail.getObjectByName('taxiways'));
assert.ok(detail.getObjectByName('aprons') && detail.getObjectByName('taxi-centerline'));
const pavement = detail.getObjectByName('taxiways');
const pad = testMap.getObjectByName('gate-underlay');
assert.ok(pad.renderOrder < pavement.renderOrder && pad.position.y < -.065);
assert.ok(testMap.getObjectByName('gate-lead-in').position.y > -.035);
assert.ok(!detail.getObjectByName('terminals'), 'real city footprint belongs to the city layer');
let freed = 0;
detail.traverse(o => {
  if (o.isInstancedMesh) o.addEventListener('dispose', () => freed++);
  o.geometry?.addEventListener('dispose', () => freed++);
  o.material?.addEventListener('dispose', () => freed++);
});
generic.install({ ...tile, key: 'different' }, null);
assert.ok(fallback.visible && !detail.parent);
assert.equal(freed, 7, 'release all old slot buffers, materials and instances');
generic.install(tile, fixture);
generic.install(tile, fixture);
assert.equal(testMap.children.length, 2, 'replace the same slot in place');
// Two independently clipped taxiway fragments can differ by one MVT
// coordinate at the cut. A perpendicular end cap leaves a thin crack even
// under a main wheel near the centre of a 26 m lane (LTAI 18L).
const seamY = tile.y+1;
for (const [side, line] of [[0,[2420,3800,2450.85,4096]],[1,[2450.23,1.42e-14,2481,296]]]) {
  const y=tile.y+side, key=tile.x+'-'+y;
  generic.install({...tile,key,y,slot:tile.slot+side},
    {tile:[tile.x,y],taxi:[line],taxiRefs:['A'],apron:[]});
  const mesh=testMap.getObjectByName('aeroways-'+key).getObjectByName('taxiways');
  const p=mesh.geometry.attributes.position;
  const at=i=>({x:p.getX(i),z:p.getZ(i)});
  const mid=i=>({x:(p.getX(i)+p.getX(i+1))/2,z:(p.getZ(i)+p.getZ(i+1))/2});
  const a=mid(0), b=mid(2), dx=b.x-a.x, dz=b.z-a.z;
  const target=utm.fwd((tile.x+2450/4096)*360/16384-180,
    Math.atan(Math.sinh(Math.PI*(1-seamY/8192)))*180/Math.PI);
  for(let i=0;i<4;i++){
    const point=at(i);
    if ((i<2)===!!side) assert.ok(Math.abs(point.z+target[1])<.002,'caps share the tile edge');
    const half=Math.abs((point.x-a.x)*dz-(point.z-a.z)*dx)/Math.hypot(dx,dz);
    assert.ok(Math.abs(half-13)<.001,'keep the surveyed lane width');
  }
}
// EDDF 25C: just the last 18 m of a 1.4 km taxiway crossed the
// platform limit. Preserve the draped lane and route up to the same cut.
{
  const x=tile.x+1, key=x+'-'+tile.y;
  for(const line of [[0,2100,990,2100,1800,2100],[1800,2100,990,2100,0,2100]]){
    generic.install({...tile,key,x,slot:tile.slot+2},
      {tile:[x,tile.y],taxi:[line],taxiRefs:['N'],apron:[]});
    const mesh=testMap.getObjectByName('aeroways-'+key).getObjectByName('taxiways');
    assert.ok(mesh,'retain the in-range part of a long line');
    const pos=mesh.geometry.attributes.position;
    const i=line[0]===0?pos.count-2:0;
    const east=(pos.getX(i)+pos.getX(i+1))*.5, south=(pos.getZ(i)+pos.getZ(i+1))*.5;
    assert.ok(Math.abs(Math.hypot(east,south)-(generic.radius-20))<.002);
    assert.ok(Math.abs(Math.hypot(pos.getX(i)-east,pos.getZ(i)-south)-13)<.001);
    assert.ok(generic.taxiPaths().some(run=>run.some(p=>Math.hypot(
      p.x-generic.x-east,p.z-generic.z-south)<.002)),'path and draped surface agree');
  }
}
generic.dispose();
generic.install(tile, fixture); // late worker completion
assert.equal(testMap.children.length, 1);
console.log('PASS airfield stream replaces fallback scenery, reuses slots and disposes survey meshes');

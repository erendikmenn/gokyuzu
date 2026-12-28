import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';

globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
}) }) };

const x = 9234567, z = 4754321, length = 3200;
const runways = [{ width: 45, surface: 'ASP', ends: [
  { x, z, ident: '09', glideslope: 3.5 }, { x:x+length, z, ident: '27' },
] }];
for (const night of [0,1]) {
  const group = new Group();
  const site = gameAirfield(group,{ id:'TEST' }, [{icao:'TEST',runways,elevation:72}], null, night);
  const lamps = group.getObjectByName('apt-lights-TEST');
  assert.ok(lamps && lamps.material.name === 'apt-lights');
  assert.equal(lamps.material.depthWrite, false);
  const {iPos,iDir,iPar,iCol,iCd} = lamps.geometry.attributes;
  assert.equal(!!iCd, !!night);
  assert.ok(iPos.count > 600 && iPos.count < 1700);
  const papi = [[],[]], center = [0,0], green = [0,0], red = [0,0];
  for (let i = 0; i < iPos.count; i++) {
    const p = lamps.localToWorld(new Vector3().fromBufferAttribute(iPos,i));
    const s = p.x-x, d = Math.abs(p.z-z);
    const end = s < length/2 ? 0 : 1;
    assert.ok(Math.hypot(iPos.getX(i),iPos.getZ(i)) < 2300);
    if (iPar.getX(i) === 2) {
      assert.ok(d >= 37 && d <= 65 && Math.abs(p.y-72.9)<.001, 'PAPI at the approach side');
      assert.ok(iDir.getX(i)*(end?1:-1) > .99, 'PAPI faces the arriving pilot');
      papi[end].push(iPar.getZ(i));
    }
    if (Math.abs(d-.6)<.01 && s>1 && s<length-1) center[end]++;
    if (Math.abs(s-(end?length:0)) < .6) {
      if (iCol.getY(i) > .95 && iCol.getX(i) < .2) green[end]++;
      if (iCol.getX(i) > .95 && iCol.getY(i) < .1) red[end]++;
    }
  }
  // The same four lamps show four red below, two and two on profile,
  // and four white above, on the reciprocal end's own slope as well.
  for (const [end, slope] of [3.5,3].entries()) {
    assert.equal(papi[end].length, 4);
    for (const [offset,count] of [[-.65,0],[0,2],[.65,4]]) {
      assert.equal(papi[end].filter(cut=>cut<slope+offset).length,count);
    }
    assert.ok(center[end]>70 && green[end]>=12 && red[end]>=12);
  }
  const cam = new PerspectiveCamera(55,1,.2,50000);
  lamps.onBeforeRender({getDrawingBufferSize:v=>v.set(720,480)}, null, cam);
  const u = lamps.material.uniforms;
  assert.deepEqual(u.uViewport.value.toArray(),[720,480]);
  assert.equal(u.uDay.value,1-night);
  site.update({x:x+30000,z});
  assert.equal(lamps.visible,false);
  site.update({x:x-9000,z});
  assert.ok(lamps.visible, 'already visible on a 9 km final');
  site.dispose();
}
console.log('PASS SF day/night lights, two reciprocal PAPI slopes, runway colours, camera resize and range');

globalThis.matchMedia = () => ({matches:true});
const crowded = Array.from({ length:8 },(_,i) => ({
  ...runways[0], ends: runways[0].ends.map(e => ({...e,z:z+i*440})),
}));
const airport = {icao:'DENSE',runways:crowded,elevation:72};
const group = new Group();
const field = gameAirfield(group,{id:'DENSE'},[airport],null,1);
const m = group.getObjectByName('apt-lights-DENSE');
const {iPos,iPar} = m.geometry.attributes;
assert.ok(iPos.count <= 2400);
let units = 0;
for (let i=0; i<iPar.count; i++) if (iPar.getX(i)===2) units++;
assert.equal(units,64,'all eight strips retain guidance in a compact view');
field.dispose();
console.log('PASS compact budget preserves approach guidance at a dense field');

import assert from 'node:assert/strict';
import { Group, Matrix4, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { CLEAR_AIR, lightAir } from '../src/world-sf/airports_lights.js';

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
  assert.equal(group.getObjectByName('apt-structures-TEST'),undefined,'no boxes on unsurveyed lanes');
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

const {sample}=await import('./world-airfield-fixtures.mjs');
const {airportRecord}=await import('../src/maps/world/game-map.js');
const {freeGrid}=await import('../src/maps/world/free-grid.js');
const {stripFrame}=await import('../src/maps/world/world-airfield-runway.js');
globalThis.matchMedia=()=>({matches:false});
for (const [deviceClass,maxTextureSize,compact,webgpu] of [
  ['desktop',4096,true,false],['tablet',16384,true,false],['phone',8192,true,true],
  ['desktop',8192,false,false],
]) {
  const record=sample('LFPG'), utm=freeGrid(record);
  const {field,airport}=airportRecord(record,utm);
  const air={cover:.47,haze:110}, renderer={capabilities:{maxTextureSize},
    isWebGPURenderer:webgpu,getDrawingBufferSize:v=>v.set(1600,900)};
  const root=new Group(),ctx={renderer,air,quality:{deviceClass}};
  const site=gameAirfield(root,field,[airport],utm,1,ctx);
  const taxi=root.getObjectByName('taxi-centerline');
  assert.equal(taxi.count<=1400,compact,'device budget '+deviceClass+' '+maxTextureSize);
  for (const m of [taxi,root.getObjectByName('apt-lights-LFPG')]) {
    assert.equal(!!m.geometry.attributes.iCd,!webgpu);
    const u=m.material.uniforms;
    const camera=new PerspectiveCamera(65);
    air.cover=.47;
    m.onBeforeRender(renderer,null,camera);
    assert.equal(u.uFogDensity.value,lightAir(air,site.elevation));
    assert.ok(u.uFogDensity.value>CLEAR_AIR);
    air.cover=0;
    m.onBeforeRender(renderer,null,camera);
    assert.equal(u.uFogDensity.value,CLEAR_AIR);
    m.onBeforeRender(renderer,null,new OrthographicCamera());
    assert.ok(Number.isFinite(u.uPxScale.value));
  }
  site.dispose();
}
console.log('PASS low texture limit, mobile class, SF haze and fallback camera');

for (const id of ['KJFK','EGLL','LFPG','SBGR']) for (const compact of [true,false]) {
  globalThis.matchMedia=()=>({matches:compact});
  const record=sample(id), utm=freeGrid(record);
  const {field,airport}=airportRecord(record,utm);
  const object=new Group(), site=gameAirfield(object,field,[airport],utm,1);
  const structures=object.getObjectByName('apt-structures-'+id);
  assert.equal(structures.children.length,1,'one existing draw for all PAPI equipment');
  const equipment=structures.children[0], box=equipment.geometry;
  box.computeBoundingBox();
  assert.ok(box.boundingBox.min.y<=-.35 && Math.abs(box.boundingBox.max.y-1.1)<.001,'grounded PAPI box');
  const feet=new Set(), casing=box.attributes.position;
  for (let i=0;i<casing.count;i++) if (casing.getY(i)<=-.35) feet.add(Math.sign(casing.getX(i)));
  assert.ok(feet.has(-1) && feet.has(1),'two support legs');
  const axis=new Vector3(), p=new Vector3(), matrix=new Matrix4();
  const beam=object.getObjectByName('apt-lights-'+id).geometry.attributes;
  let n=0;
  for (let i=0;i<beam.iPar.count;i++) if (beam.iPar.getX(i)===2) {
    equipment.getMatrixAt(n++,matrix);
    p.set(0,.9,0).applyMatrix4(matrix);
    assert.ok(p.distanceTo(new Vector3().fromBufferAttribute(beam.iPos,i))<.001);
    axis.set(0,0,-1).transformDirection(matrix);
    assert.ok(axis.dot(new Vector3().fromBufferAttribute(beam.iDir,i))>.99999,'housing aligned with its light');
  }
  assert.equal(n,equipment.count);
  const m=object.getObjectByName('taxi-centerline');
  assert.equal(m.material.name,'apt-lights','use the SF candela and daylight model for taxi lights');
  const {iPos,iCol,iCd}=m.geometry.attributes;
  assert.ok(iPos.count==iCd.count && iCd.count==m.count && m.count<=(compact?1400:2950));
  const strip=stripFrame(airport.runways[0]);
  const paths=site.taxiPaths();
  let green=0,blue=0;
  for (let i=0;i<iPos.count;i++) {
    const x=iPos.getX(i)+site.x, z=iPos.getZ(i)+site.z;
    const edge=iCol.getZ(i)>iCol.getY(i);
    assert.ok(!strip.contains(x,z,4.9));
    assert.ok(iPos.getY(i)<=.23);
    const g=site.gate, c=Math.cos(g.heading),s=Math.sin(g.heading);
    const u=(x-g.x)*c+(z-g.z)*s, v=(z-g.z)*c-(x-g.x)*s;
    assert.ok(Math.abs(u)>38 || v<-44 || v>100,'no lights in the occupied service lane');
    if (edge) blue++; else green++;
    if (i%13) continue;
    let gap=Infinity;
    for (const line of paths) for (let j=1;j<line.length;j++) {
      const a=line[j-1], b=line[j], u=b.x-a.x, v=b.z-a.z;
      const t=Math.min(1,Math.max(0,((x-a.x)*u+(z-a.z)*v)/(u*u+v*v||1)));
      gap=Math.min(gap,Math.hypot(x-a.x-t*u,z-a.z-t*v));
    }
    assert.ok(edge ? gap>=13 && gap<14.5 : gap<.003,id+' lamp distance '+gap);
  }
  assert.ok(blue>24 && green>170);
  site.update({x:site.x+site.radius+4600,z:site.z});
  assert.ok(!m.visible);
  site.dispose();
  console.log('PASS',id,compact?'compact':'full',blue,'blue and',green,'green SF taxi lights');
}

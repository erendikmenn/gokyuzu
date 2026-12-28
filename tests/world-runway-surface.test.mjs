// Native pavement, paint and SF materials, with no renderer or network.
import assert from 'node:assert/strict';
import { Group, LessDepth, ShaderLib, Vector3 } from 'three';
import { worldAnchor } from '../src/maps/world/game-map.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';
import { runwayPaint } from '../src/maps/world/world-airfield-paint.js';
import { sample } from './world-airfield-fixtures.mjs';

const a = { lat:-33, lon:151 }, b = { lat:-33.024, lon:151.013 };
const field = { id:'TEST', type:'medium_airport', ...a, elevationM:16, runways:[
  { geometry:'precise', a, b, aIdent:'15', bIdent:'33', lengthSource:'reported', lengthM:2940, widthM:45, surface:'CON' },
] };
const anchor = worldAnchor(field), [airport] = anchor.runways.airports, [strip] = airport.runways;
const frame = stripFrame(strip), root = new Group();
const site = gameAirfield(root,anchor.field,[airport],anchor.utm);
const surface = root.getObjectByName('TEST 15/33');
const [verge,course] = surface.children, paint = course.getObjectByName('runway-markings');
assert.ok(verge.renderOrder < course.renderOrder && course.renderOrder < paint.renderOrder);
assert.ok(!verge.material.depthWrite && verge.material.transparent && course.material.depthWrite);
assert.ok(verge.renderOrder > -2000, 'blend after survey terrain');
assert.equal(verge.material.depthFunc,LessDepth,'do not overpaint equal-depth runway pixels');
assert.ok(verge.material.depthTest && !course.material.transparent);
assert.ok(verge.position.y > -.35 && verge.position.y < -.095, 'between the terrain and stand');
assert.ok(paint.material.polygonOffset);
assert.equal(verge.geometry.parameters.height,strip.length+118);
assert.equal(verge.geometry.parameters.width,strip.width+62);
for (const [i,end] of strip.ends.entries()) {
  const p = course.localToWorld(new Vector3(0,0,(.5-i)*course.geometry.parameters.height));
  assert.ok(Math.hypot(p.x-end.x,p.z-end.z,p.y-16)<1e-6);
}
assert.equal(course.geometry.parameters.width,strip.width);

// The game builds the numbers, threshold bars and 36.6 m dashes as vertices.
// Compare the actual vertices to the paint for these specific two idents.
const quads = [];
runwayPaint(frame,q=>quads.push(q));
const positions = paint.geometry.getAttribute('position');
assert.equal(positions.count,quads.flat().length);
assert.ok(positions.count < 800);
for (const [i,[x,s]] of quads.flat().entries()) {
  assert.ok(Math.abs(positions.getX(i)-x) < .001);
  assert.ok(Math.abs(positions.getZ(i)-(strip.length/2-s)) < .001);
}
for (const [k,end] of strip.ends.entries()) {
  const blank = [];
  runwayPaint({...frame,ends:strip.ends.map(e=>e===end?{...e,ident:''}:e)},q=>blank.push(q));
  const legends = all=>all.filter(q=>q.every(([,s])=>{
    const origin = k ? strip.length-s : s;
    return origin>54 && origin<80;
  }));
  assert.ok(legends(quads).length > 1 && legends(blank).length === 0);
}
const dashes = quads.filter(([[x,s],[u],[,v]])=>x===-.45 && u===.45 && Math.abs(v-s-36.6)<.001);
assert.ok(dashes.length>40);
for (let i=1;i<dashes.length;i++) assert.ok(Math.abs(dashes[i][0][1]-dashes[i-1][0][1]-61)<.001);
console.log('PASS  native runway vertices, heading, thresholds, two legends and metre-scale dashes');

const tile = course.material.roughnessMap;
assert.ok(tile.isDataTexture && tile.generateMipmaps && tile.image.data.byteLength <= 128*128*2);
for (const mesh of [verge,course,paint]) {
  assert.ok(mesh.receiveShadow);
  assert.equal(mesh.material.roughnessMap,tile);
  assert.equal(mesh.material.map,null,'no per-runway canvas');
  const shader = { ...ShaderLib.standard, uniforms:{} };
  mesh.material.onBeforeCompile(shader);
  assert.ok(!shader.fragmentShader.includes('#include <roughnessmap_fragment>'));
  if (mesh!==verge) assert.deepEqual(shader.uniforms.stripSize.value.toArray(),[strip.width,strip.length]);
}
site.update({x:site.x+site.radius+25000,z:site.z});
assert.ok(surface.visible && !paint.visible);
site.update({x:site.x+site.radius+41000,z:site.z});
assert.ok(!surface.visible);
site.update(site);
assert.ok(surface.visible && paint.visible);
console.log('PASS  bounded shared grain, shadow receivers, material binding and approach visibility');

// The mapped stand uses surveyed paths. No second fallback pad or blue
// taxiway fixtures on the runway itself.
const mapped = worldAnchor(sample('KJFK')), group = new Group();
const jfk = gameAirfield(group,mapped.field,mapped.runways.airports,mapped.utm);
assert.ok(jfk.gate.mapped && jfk.taxiPaths().length>10);
assert.ok(group.getObjectByName('airfield-KJFK'));
assert.equal(group.getObjectByName('gate-underlay'),undefined);
const runway = group.getObjectByName('KJFK 13R/31L');
const other = runway.children[1].material.roughnessMap;
const margin = group.getObjectByName('taxi-verge');
assert.ok(margin && margin.receiveShadow && !margin.castShadow);
assert.ok(margin.material.transparent && !margin.material.depthWrite);
assert.equal(margin.material.depthFunc,LessDepth);
assert.ok(margin.renderOrder > -2000 && margin.renderOrder < runway.children[0].renderOrder);
assert.equal(margin.material.roughnessMap, other, 'shared grain texture');
assert.equal(margin.material.customProgramCacheKey(),verge.material.customProgramCacheKey(),
  'use the prewarmed strip verge shader');
const {position, uv}=margin.geometry.attributes;
assert.ok(uv.normalized && uv.itemSize===2 && uv.count===position.count);
assert.ok(!margin.geometry.attributes.detail, 'do not retain paving attributes');
assert.ok(uv.getY(0)===0 && uv.getY(uv.count-1)===1, 'fade both ends');
for (let i=0;i<position.count;i++) {
  assert.ok(position.getY(i)>-.35 && position.getY(i)<-.14,'below the strip and above the terrain');
}
const far=x=>jfk.update({x:jfk.x+jfk.radius+x,z:jfk.z});
far(16500);
assert.ok(margin.visible && margin.material.opacity>0 && margin.material.opacity<1);
far(20000);
assert.equal(margin.visible,false);
jfk.update(jfk.gate);
assert.ok(margin.visible && margin.material.opacity===1);
assert.notEqual(other,tile,'each airport can release its texture independently');
assert.equal(other.source,tile.source);
assert.equal(runway.getObjectByName('taxi-centerline'),undefined);
const { iCol } = runway.getObjectByName('apt-lights-KJFK').geometry.attributes;
for (let i=0;i<iCol.count;i++) assert.ok(iCol.getZ(i)<=Math.max(iCol.getX(i),iCol.getY(i)));
jfk.dispose();
site.dispose();
console.log('PASS  mapped taxiway network, no fallback stand or blue runway lamps');

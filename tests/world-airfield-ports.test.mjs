// Use the game's real SF node registry in Node, without a renderer. The
// WebGL night variant uses candela attributes, the node port uses iPar.
import assert from 'node:assert/strict';
import { Group, Material, PerspectiveCamera } from 'three';
import StandardNodeLibrary from 'three/src/renderers/webgpu/nodes/StandardNodeLibrary.js';
import { findPort, materialKey } from '../src/core/node-ports.js';
import '../src/world-sf/node/ports.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { coverPlan } from '../src/maps/world/cover.js';
import { sample } from './world-airfield-fixtures.mjs';
import { release } from './world-airfield-resources.mjs';

const library=new StandardNodeLibrary();
const renderer={isWebGPURenderer:true,getDrawingBufferSize:v=>v.set(1200,700)};
function check(light,night,stock) {
  const {material:m,geometry:g}=light, key=materialKey(m);
  const port=findPort(m,key);
  assert.ok(port,light.name+' missing SF node material for '+key);
  assert.equal(key,'apt-lights');
  const node=port.factory(m,key);
  assert.ok(node.vertexNode && node.colorNode && node.transparent && !node.depthWrite);
  for (const name of ['iPos','iCol','iDir','iPar']) {
    assert.equal(g.attributes[name].count,g.instanceCount);
  }
  assert.equal(!!g.attributes.iCd,!!night && !stock,'preserve the WebGL night shader');
  light.onBeforeRender(renderer,null,new PerspectiveCamera(54));
  assert.equal(m.uniforms.uDay.value,1-night);
  assert.equal(m.uniforms.uViewport.value.y,700);
  node.dispose();
}
for (const stock of [false,true]) for (const night of [1,0]) {
  const record=sample('EGLL'),utm=freeGrid(record);
  const {field,airport}=airportRecord(record,utm);
  const root=new Group(),s=gameAirfield(root,field,[airport],utm,night,stock?{renderer}:undefined);
  check(root.getObjectByName('apt-lights-EGLL'),night,stock);
  check(root.getObjectByName('taxi-centerline'),night,stock);
  const pool=root.getObjectByName('apron-light-spill');
  if (night) {
    const m=pool.material;
    const node=findPort(m).factory(m,materialKey(m),library.fromMaterial.bind(library));
    assert.ok(node.isNodeMaterial && node.map===m.map);
    node.dispose();
  }
  if (stock) for (const name of ['gate-sign-support','gate-fixed-bridge']) {
    const m=root.getObjectByName(name).material;
    assert.equal(m.onBeforeCompile,Material.prototype.onBeforeCompile,'no dropped '+name+' GLSL patch');
    assert.equal(m.emissive.r>0,!!night);
  }
  release(s,root);
}
for (const night of [0,1]) {
  const sampleField={...sample('EGLL'),id:'UNMAPPED'},utm=freeGrid(sampleField);
  const {field,airport}=airportRecord(sampleField,utm);
  const root=new Group(),s=gameAirfield(root,field,[airport],utm,night,{renderer});
  const station=root.getObjectByName('regional-station');
  const lamps=station.getObjectByName('station-lights');
  check(lamps,night,true);
  // A legacy worker reply has no taxiRefs. Keep this path renderable too.
  const [t]=coverPlan(utm.inv(s.gate.x,-s.gate.z),3);
  s.install(t,{tile:[t.x,t.y],taxi:[[1400,900,2200,2900]],apron:[]});
  check(root.getObjectByName('taxi-centerline'),night,true);
  release(s,root);
}
console.log('PASS SF node graph for runway, apron, stand and legacy taxi lights with optional renderer context');

import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRamp, cabPosition } from '../src/ground/ramp.js';
import { batch } from '../src/ground/ramp-equipment.js';
import { atStand } from '../src/ground/stands.js';

const source = new THREE.Group(), scene = new THREE.Scene();
{
  const hardware=batch(scene,'support',new THREE.BoxGeometry(),12);
  const mesh=scene.getObjectByName('support');
  assert.equal(mesh.count,0);
  assert.equal(mesh.visible,false);
  const initialPaint=mesh.instanceColor;
  assert.equal(initialPaint.count,12);
  hardware.show(true);
  assert.equal(mesh.visible,false);
  const draw=(x,...colours)=>{
    hardware.reset();
    for(const c of colours)hardware.box(c,new THREE.Vector3(x++,0,0),1,1,1);
    hardware.finish();
  };
  draw(0,1,2,3);
  assert.equal(mesh.visible,true);
  const matrix=mesh.instanceMatrix, paint=mesh.instanceColor;
  assert.equal(paint,initialPaint);
  const actual=new THREE.Color();
  for(let i=0;i<3;i++){
    mesh.getColorAt(i,actual);
    assert.equal(actual.getHex(),i+1);
  }
  matrix.clearUpdateRanges();
  paint.clearUpdateRanges();
  const version=paint.version;
  draw(1,1,2,3);
  assert.equal(paint.version,version,'same paint, moving geometry');
  assert.deepEqual(matrix.updateRanges,[{start:0,count:3*16}]);
  draw(2,1,2,4);
  draw(3,5); // another simulation tick before the renderer consumes either
  assert.deepEqual(matrix.updateRanges,[{start:0,count:16}]);
  assert.deepEqual(paint.updateRanges,[{start:0,count:9}],'preserve pending paint');
  paint.clearUpdateRanges();
  draw(4,5,8,4);
  assert.deepEqual(paint.updateRanges,[{start:0,count:6}]);
  hardware.dispose();
}
const geo = new THREE.BoxGeometry(), mat = new THREE.MeshStandardMaterial();
let disposed = false, loads = 0, samples = 0;
geo.addEventListener('dispose', () => { disposed = true; });
for (const name of ['tug', 'fuel_truck', 'stairs_truck', 'baggage_cart', 'baggage_tractor']) {
  const m = new THREE.Mesh(geo, mat);
  m.position.x = 321; m.name = name; source.add(m);
}
const options = { scene, world: { getGroundHeight: () => { samples++; return 4; } }, loader: { async loadGLTF() { loads++; return { scene: source }; } } };
const f = { spec: { id: 'a320neo', fuselageRadius: 2 } }, stop = { x: 10, z: 80, h: 0, cab: { x: 0, z: 80 } };
const cab = cabPosition({ origin: [0, 80], jetbridges: [{ c: [[-30, 0], [0, 0]] }] }, stop);
assert.ok(Math.abs(cab.x + 11.4) < 1e-6);
for (const bridge of [null, cab]) {
  const before = loads;
  const originalShader=mat.onBeforeCompile;
  const ramp = createRamp({ ...options, spec: f.spec }, stop, bridge);
  assert.equal(loads, before + 1);
  const bay=scene.getObjectByName('service-equipment').parent;
  assert.equal(bay.visible,false,'no empty attachments before the fleet');
  await ramp.ready;
  assert.equal(bay.visible,true,'show after the first pose');
  ramp.update(null, f);
  const tractor = scene.getObjectByName('baggage_tractor');
  const parked = tractor.position.clone();
  assert.ok(tractor.visible);
  assert.ok(scene.getObjectByName('tug').visible);
  const t = { phase: 'taxi', guide: { p: stop }, dock: 0, carts: 0, tanker: 0, tug: 0 };
  ramp.update(t, f);
  assert.equal(loads, before + 1);
  t.phase = 'docking';
  ramp.update(t, f);
  await Promise.resolve();
  t.dock = t.carts = 1;
  ramp.update(t, f);
  const lamps=scene.getObjectByName('apron-work-lights');
  assert.equal(lamps.count,2,'two lights on the folding belt');
  const shader={fragmentShader:THREE.ShaderLib.standard.fragmentShader,uniforms:{}};
  const paint=scene.getObjectByName('tug-close').children[0].material;
  paint.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/reflectedLight.indirectDiffuse\+=diffuseColor/);
  const bulbs=shader.uniforms.apronLamp.value;
  assert.equal(bulbs.filter(v=>v.w>0).length,2);
  t.tanker=1;
  ramp.update(t,f);
  assert.equal(lamps.count,4,'pump and coupler plus belt');
  assert.equal(bulbs.filter(v=>v.w>0).length,4);
  assert.equal(mat.onBeforeCompile,originalShader,'shared airport props unaffected');
  scene.traverse(o=>assert.ok(!o.isLight,'no global light count changes'));
  const fuelQueries=samples;
  ramp.update({...t,phase:'refuel',tanker:.93},f);
  // Nose, marshaller, five vehicles and either the stair truck or
  // the two ends of the boarding bridge.
  assert.ok(samples-fuelQueries<=(bridge?9:8),'one ground sample per vehicle pose');
  t.tanker=0;
  ramp.update(t,f);
  const count = samples;
  for (let i = 0; i < 100; i++) ramp.update(t, f);
  assert.equal(samples, count, 'no repeat terrain queries while docked');
  assert.equal(!!scene.getObjectByName('stairs_truck'), !bridge);
  assert.equal(scene.getObjectsByProperty('name', 'baggage_cart').length, 2);
  assert.equal(scene.getObjectByName('baggage_cart').position.y, 4);
  t.dock = t.carts = 0;
  t.tug = 1;
  t.guide.p = { ...stop, ...atStand(stop, -30) };
  ramp.update(t, f);
  assert.ok(Math.abs(scene.getObjectByName('tug').position.z - 104.6) < 0.001);
  assert.ok(tractor.visible && tractor.position.equals(parked));
  t.phase='push';
  t.towAngle=0;
  ramp.update(t,f);
  const atPin=samples;
  const arms=scene.getObjectByName('hoses-and-hitches');
  const version=arms.instanceMatrix.version;
  for(let i=0;i<300;i++)ramp.update(t,f);
  assert.equal(samples,atPin,'no terrain queries while awaiting clearance');
  assert.equal(arms.instanceMatrix.version,version,'pin stays still without GPU updates');
  t.guide.p.z+=.03;
  ramp.update(t,f);
  assert.ok(arms.instanceMatrix.version>version,'react to a moving contact');
  t.phase='towing';
  t.towAngle=.41;
  ramp.update(t,f);
  assert.ok(Math.abs(scene.getObjectByName('tug').position.x-stop.x)>1);
  assert.equal(loads, before + 1);
  assert.ok(source.children.every((m) => m.position.x === 321 && !m.castShadow));
  ramp.dispose();
  assert.ok(!scene.children.length && !disposed);
}
// A belt, two trolleys and their loads must move together even when a
// World stand has a different surface height from the flight model.
for (const [regional,level] of [['tr',.05],['sf',.05],[null,-.065]]) {
  const gate={x:stop.x,z:stop.z,id:'D16'};
  const world={...options.world,terrain:{fields:[{gate,regional}]}};
  const ramp=createRamp({...options,world,spec:f.spec},{...stop,ref:gate.id},null);
  await ramp.ready;
  ramp.update({phase:'empty',guide:{p:stop},carts:1,count:60,bags:0},f);
  const floor=4+level;
  const matrix=new THREE.Matrix4(), point=new THREE.Vector3();
  const fleet=['baggage_cart','baggage_tractor','fuel_truck','tug','stairs_truck'];
  for(const cart of fleet.flatMap(name=>scene.getObjectsByProperty('name',name))) {
    const {name}=cart;
    const tyres=cart.getObjectByName(name+'-close').children[1];
    const contact=cart.getObjectByName('tyre-contact');
    const gap=cart.position.y+contact.geometry.attributes.position.getY(0)-floor;
    assert.ok(gap>0 && gap<.03,name+' shadow sits on pavement');
    assert.ok(!contact.castShadow && !contact.material.depthWrite);
    assert.ok(Math.max(...contact.geometry.attributes.color.array)>.8);
    const vertices=tyres.geometry.attributes.position;
    for(let i=0;i<tyres.count;i++) {
      tyres.getMatrixAt(i,matrix);
      let lowest=Infinity;
      for(let j=0;j<vertices.count;j++)
        lowest=Math.min(lowest,point.fromBufferAttribute(vertices,j).applyMatrix4(matrix).y);
      assert.ok(Math.abs(cart.position.y+lowest-floor)<(name==='baggage_cart'?.002:.005),name+' tyre touches pavement');
    }
  }
  const trim=scene.getObjectByName('baggage-fittings');
  trim.getMatrixAt(0,matrix);
  assert.ok(Math.abs(matrix.elements[13]-floor-.731)<.001,'baggage follows the trolley');
  const shadows=scene.getObjectByName('apron-contact');
  shadows.getMatrixAt(shadows.count-1,matrix);
  const dy=matrix.elements[13]-floor;
  assert.ok(dy>0 && dy<.03,'belt wheel shadow stays on the same slab');
  for(const [side,bar] of [[0,true],[2,false]]){
    ramp.update({phase:'push',tug:1,guide:{p:{...stop,x:stop.x+side}}},f);
    shadows.getMatrixAt(shadows.count-2,matrix);
    const level=bar ? 4+(regional?.16:0)-.018 : floor;
    assert.ok(Math.abs(matrix.elements[13]-level-.026)<.001,'nose shadow follows raised stop paint');
    shadows.getMatrixAt(shadows.count-1,matrix);
    assert.ok(Math.abs(matrix.elements[13]-floor-.026)<.001,'bogie still ahead of stop paint');
  }
  ramp.dispose();
}
// A translated stand must yield the same equipment, down to millimetre
// hose ribs and case clasps. Use a long-haul arrival far outside the
// precision range of a world-space Float32 instance translation.
async function atOffset(id,x,z,useBridge) {
  const stop={x,z,h:335}, origin=new THREE.Vector3(x,0,z);
  const world={getGroundHeight(a,b){
    assert.ok(Math.hypot(a-x,b-z)<180,'terrain lookup in world coordinates');
    return 265+(a-x)*.001;
  }};
  const bridge=useBridge?{...atStand(stop,5,-17),floor:3.8}:null;
  const ramp=createRamp({...options,world,spec:{id}},stop,bridge);
  await ramp.ready;
  const points=[],v=new THREE.Vector3(),m=new THREE.Matrix4();
  const hose=scene.getObjectByName('refuelling-hose');
  const lamps=scene.getObjectByName('apron-work-lights');
  const mount=scene.getObjectByName('tug-close').children[0].material;
  const shader={fragmentShader:THREE.ShaderLib.standard.fragmentShader,uniforms:{}};
  mount.onBeforeCompile(shader);
  const camera=new THREE.PerspectiveCamera();
  const capture=p=>points.push(...p.sub(origin).toArray());
  for(const state of [
    {phase:'refuel',dock:1,carts:1,tanker:.78},
    {phase:'refuel',dock:1,carts:1,tanker:1},
    {phase:'loading',dock:1,carts:1,progress:.57},
    {phase:'push',tug:1,towAngle:0},
    {phase:'towing',tug:1,towAngle:.6},
  ]) {
    const p=state.phase==='towing'?{...atStand(stop,-38,5),h:315}:stop;
    ramp.update({guide:{p},count:60,bags:0,...state});
    scene.updateMatrixWorld();
    if(hose.visible){
      const a=hose.geometry.attributes.position;
      for(let i=0;i<a.count;i++)capture(v.fromBufferAttribute(a,i).applyMatrix4(hose.matrixWorld));
    }
    scene.traverse(o=>{
      if(!o.isInstancedMesh)return;
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,m);
        capture(v.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld));
      }
    });
    for(const side of [-8,14]){
      camera.position.set(x+side,270,z-24);
      camera.lookAt(x,266,z);
      camera.updateMatrixWorld();
      mount.onBeforeRender(null,scene,camera);
      const lights=shader.uniforms.apronLamp.value;
      for(let i=0;i<lamps.count;i++){
        lamps.getMatrixAt(i,m);
        v.setFromMatrixPosition(m).applyMatrix4(lamps.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        assert.ok(v.distanceTo(lights[i])<.0001,'lamp follows its fixture in view space');
      }
    }
  }
  ramp.dispose();
  return points;
}
for(const id of ['a350','a320neo','b737']) {
  const near=await atOffset(id,0,0,id==='a350');
  const far=await atOffset(id,-9425313.23,6987865.55,id==='a350');
  assert.equal(near.length,far.length);
  assert.ok(near.every((n,i)=>Math.abs(n-far[i])<.0001),id+' long-haul stand precision');
}
// Resolve a load after the pilot has already left the airport.
let complete;
const pending = new Promise(resolve => { complete = resolve; });
const abandoned = createRamp({ ...options, loader: { loadGLTF: () => pending } }, stop, null);
abandoned.update({ phase: 'taxi', guide: { p: stop } }, f);
abandoned.dispose();
complete({ scene: source });
await abandoned.ready;
assert.equal(scene.children.length, 0);
assert.ok(source.children.every(m => m.position.x === 321));
console.log('PASS ground ramp: preloaded private vehicles, bridge, stairs, tug and shared resource ownership');

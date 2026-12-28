import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import { station, serviceLayout } from '../src/ground/ramp-traffic.js';

// Read actual Draco positions using the decoder distributed with Three. This
// catches a renamed body, a changed axle or a newly detached stair landing.
async function loadProps(file) {
  const lib = name => readFileSync(new URL(import.meta.resolve('three/addons/libs/draco/gltf/' + name)));
  const module = runInNewContext(lib('draco_wasm_wrapper.js') + ';DracoDecoderModule', { TextDecoder });
  const draco = await module({ wasmBinary: lib('draco_decoder.wasm') });
  const decoder = new draco.Decoder(), bytes = readFileSync(file);
  const n = bytes.readUInt32LE(12);
  const glb = JSON.parse(bytes.toString('utf8',20,20+n));
  const root = new THREE.Group();
  for (const node of glb.nodes.filter(n=>/^(tug|fuel_truck|stairs_truck|baggage_tractor|baggage_cart)$/.test(n.name))) {
    const vehicle = new THREE.Group();
    vehicle.name = node.name;
    vehicle.position.fromArray(node.translation);
    root.add(vehicle);
    const body = glb.nodes[node.children[0]];
    const ext = glb.meshes[body.mesh].primitives[0].extensions.KHR_draco_mesh_compression;
    const view = glb.bufferViews[ext.bufferView], start = 28 + n + (view.byteOffset || 0);
    const mesh = new draco.Mesh(), geometry = new THREE.BufferGeometry();
    const status = decoder.DecodeArrayToMesh(bytes.subarray(start,start+view.byteLength),view.byteLength,mesh);
    assert.ok(status.ok());
    for (const key of ['POSITION','NORMAL']) {
      if (!(key in ext.attributes)) continue;
      const values = new draco.DracoFloat32Array();
      const attrib = decoder.GetAttributeByUniqueId(mesh,ext.attributes[key]);
      assert.ok(decoder.GetAttributeFloatForAllPoints(mesh, attrib, values));
      const array = Float32Array.from({ length: values.size() },(_,i)=>values.GetValue(i));
      geometry.setAttribute(key.toLowerCase(),new THREE.BufferAttribute(array,3));
      draco.destroy(values);
    }
    draco.destroy(mesh);
    const o = new THREE.Mesh(geometry);
    o.name = body.name;
    vehicle.add(o);
  }
  draco.destroy(decoder);
  return root;
}

async function exercise(source, id) {
  const scene = new THREE.Scene(), spec = { id }, stop = {x:20,z:-15,h:322};
  const options = { scene, spec, world:{getGroundHeight:()=>2}, loader:{async loadGLTF(){return {scene:source};}} };
  const ramp = createRamp(options,stop,null);
  await ramp.ready;
  const pose = station(stop, .4, .05, -2);
  const t = {phase:'docking',guide:{p:pose},dock:.43,carts:.43,tanker:.43,tug:.43};
  ramp.update(t);
  let disposed=0;
  assert.equal(source.children.length,5);
  for (const original of source.children) {
    const bodies = scene.getObjectsByProperty('name',original.name+'_body');
    assert.equal(bodies.length,original.name==='baggage_cart'?2:1);
    for (const body of bodies) {
      const base = original.children[0].geometry;
      assert.notEqual(body.geometry,base);
      assert.equal(body.material,original.children[0].material);
      const a=base.attributes.position,b=body.geometry.attributes.position;
      let rotated=0;
      for (let i=0;i<a.count;i++) {
        if (a.getY(i)>.3) continue;
        if (Math.abs(a.getZ(i)-b.getZ(i))>.001) rotated++;
      }
      assert.ok(rotated>=8,'tyres rolling on '+original.name+' '+rotated);
      body.geometry.addEventListener('dispose',()=>disposed++);
    }
  }
  const stairs = scene.getObjectByName('stairs_truck_body').geometry.attributes.position;
  t.phase='loading';t.progress=.65;t.dock=t.carts=t.tanker=1;t.tug=0;
  ramp.update(t);
  const upper = Array.from({length:stairs.count},(_,i)=>i).filter(i=>stairs.getZ(i)>4.24);
  assert.ok(upper.length);
  const sill = Math.max(...upper.map(i=>stairs.getY(i)));
  assert.ok(Math.abs(sill-serviceLayout(id).door[2])<.005,'actual deck meets 1L');
  const positions=scene.getObjectsByProperty('name','baggage_cart_body').map(o=>o.geometry.attributes.position);
  assert.notEqual(positions[0],positions[1]);
  const boxes = scene.getObjectByName('service-equipment');
  const hoses = scene.getObjectByName('hoses-and-hitches');
  const validate=()=>{
    for (const batch of [boxes,hoses]) {
      assert.ok(batch.count<=batch.instanceMatrix.count, 'instance capacity');
      assert.ok(batch.instanceMatrix.array.every(Number.isFinite));
    }
  };
  validate();
  assert.ok(hoses.count>=17,'fuel line deployed');
  for (let i=0;i<125;i++) ramp.update(null,null,.1);
  assert.ok(hoses.count<5,'fuel line withdrawn');
  let active=true;
  ramp.setCab({...station(stop,7,-17),floor:3.8,active:()=>active});
  ramp.update(null,null,.1);
  assert.equal(disposed,1);
  assert.ok(!scene.getObjectByName('stairs_truck'));
  ramp.update(t);
  // Count actual bridge sleeves. The replacement stairs now have more
  // individual treads and balusters than the bridge has windows.
  const sleeves=()=>{
    const color=new THREE.Color();
    let total=0;
    for(let i=0;i<boxes.count;i++){
      boxes.getColorAt(i,color);
      if(color.getHex()===0x38516b)total++;
    }
    return total;
  };
  assert.equal(sleeves(),3);
  const near=scene.getObjectByName('tug-close');
  assert.ok(near && near.parent.isLOD && near.children[1].isInstancedMesh);
  assert.equal(near.children[1].count,4);
  assert.ok(near.children[0].geometry.attributes.position.array.every(Number.isFinite));
  validate();
  active=false;
  ramp.update(t,null,.1);
  assert.ok(scene.getObjectByName('stairs_truck'));
  assert.equal(sleeves(),0, 'suspended bridge removed on terminal unload');
  ramp.dispose();
  assert.equal(disposed,6);
  assert.ok(!scene.children.length);
}

const file = new URL('../'+airportFiles.props,import.meta.url);
if (existsSync(file)) {
  const source = await loadProps(file);
  for (const id of ['a350','a320neo','b737']) await exercise(source,id);
  console.log('PASS real apron GLB: wheels, stairs, hose, bridge fallback, private disposal');
} else console.log('SKIP ground ramp GLB: external airport props unavailable');

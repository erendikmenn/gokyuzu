import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Box3, Vector3 } from 'three';
import { gatePositions } from '../data/world/airfield-gates.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { arrivalCab, atStand, cabPosition } from '../src/ground/stands.js';
import { serviceLayout } from '../src/ground/ramp-traffic.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const json = path => JSON.parse(read(path));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

// Read the actual unoccupied terminal head, including the bellows. A label
// match alone cannot prove that a moving sleeve starts inside a cabin.
async function measure(region, code) {
  const base = 'assets/' + region + '/airports/' + code.toLowerCase();
  if (!existsSync(new URL('../' + base + '_buildings.glb',import.meta.url))) {
    console.log('SKIP terminal GLB unavailable',code);
    return;
  }
  const meta = json(base + '.json'), [ox,oz] = meta.origin;
  const grid = regionalGrid(json('data/' + region + '/region.json'));
  const [ref,,lon,lat,bx,by] = gatePositions[code];
  const front = grid.position({lon,lat}), back = grid.position({lon:bx,lat:by});
  const stop = {...front,h:Math.atan2(front.x-back.x,back.z-front.z)*180/Math.PI};
  const [d,r,sill] = serviceLayout('a350').door;
  const door = atStand(stop,d,r);
  const selected = arrivalCab(meta,stop);
  const bridges = meta.jetbridges.map((j,i) => {
    const [x,z] = j.c.at(-1);
    const cab = cabPosition(meta,{cab:{x:ox+x,z:oz+z}});
    return {i,j,cab,reach:cab ? distance(cab,door) : Infinity};
  }).sort((a,b) => a.reach-b.reach);
  const {i,j,cab,reach} = bridges[0];
  const offset = distance({x:ox+j.sp[0],z:oz+j.sp[1]},stop);
  const side = (cab.x-door.x)*Math.cos(stop.h*Math.PI/180) + (cab.z-door.z)*Math.sin(stop.h*Math.PI/180);
  const lib = name => readFileSync(new URL(import.meta.resolve('three/addons/libs/draco/gltf/' + name)));
  const init = runInNewContext(lib('draco_wasm_wrapper.js')+';DracoDecoderModule',{TextDecoder});
  const draco = await init({wasmBinary:lib('draco_decoder.wasm')});
  const decoder = new draco.Decoder(), data = read(base + '_buildings.glb');
  const n = data.readUInt32LE(12), glb = JSON.parse(data.toString('utf8',20,20+n));
  const node = glb.nodes.find(node => node.name === 'jetbridge_'+i);
  const [tx,ty,tz] = node.translation;
  const head = new Box3();
  for (const p of glb.meshes[node.mesh].primitives) {
    const ext = p.extensions.KHR_draco_mesh_compression, view = glb.bufferViews[ext.bufferView];
    const start = 28 + n + (view.byteOffset || 0), mesh = new draco.Mesh();
    const values = new draco.DracoFloat32Array();
    assert.ok(decoder.DecodeArrayToMesh(data.subarray(start,start+view.byteLength),view.byteLength,mesh).ok());
    const attr = decoder.GetAttributeByUniqueId(mesh,ext.attributes.POSITION);
    assert.ok(decoder.GetAttributeFloatForAllPoints(mesh,attr,values));
    for (let v=0;v<values.size();v+=3) {
      const point = new Vector3(ox+tx+values.GetValue(v),ty+values.GetValue(v+1),oz+tz+values.GetValue(v+2));
      if (distance(point,cab)<3 && point.y>3) head.expandByPoint(point);
    }
    draco.destroy(values);
    draco.destroy(mesh);
  }
  draco.destroy(decoder);
  assert.ok(head.containsPoint(new Vector3(cab.x,3.8,cab.z)), 'anchor must be in the GLB head');
  assert.ok(head.max.y>sill);
  if (code==='KSFO') {
    assert.equal(ref,'A7');
    assert.ok(offset<.1 && reach<20 && side < -6);
    assert.deepEqual(selected,cab);
  } else {
    assert.equal(ref,'D16');
    assert.ok(offset>35 && reach>30 && side > -1);
    assert.equal(selected,null,'a second D16 marking belongs to a different stop and axis');
  }
  console.log('PASS',code,ref,node.name,'stop offset, door distance, port offset (m)',
    ...[offset,reach,-side].map(x=>x.toFixed(2)));
}
await measure('ist','LTFM');
await measure('sf','KSFO');

// The asset builder stops after the rotunda when the retracted arm would
// be less than 3 m long. No head exists there, even on a numbered stand.
const stop={x:0,z:0,h:0,cab:{x:-10,z:0}};
for (const j of [{c:[[-14,0],[-10,0]]},{c:[[-30,0],[-10,0]],occ:true}]) {
  const meta={origin:[0,0],jetbridges:[{...j,sp:[0,0]}]};
  assert.equal(cabPosition(meta,stop),null);
  assert.equal(arrivalCab(meta,stop),null);
}

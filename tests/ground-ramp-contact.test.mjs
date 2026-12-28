import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { station, rad } from '../src/ground/ramp-traffic.js';
import { airframe } from './ground-airframe.mjs';
import wide from '../src/aircraft/a350/spec.js';
import airbus from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const library=new T.Group();
for(const name of ['tug','baggage_cart','fuel_truck','stairs_truck','baggage_tractor']){
  const obj=new T.Group();obj.name=name;library.add(obj);
}
const loader={loadGLTF:async()=>({scene:library})};
const m=new T.Matrix4(),v=new T.Vector3();

// Recover individual tyre centres from the lowest tread vertices. Wide
// wheels are exported as two tyres in a single mesh, narrow tyres separately.
function prints(id) {
  const url=new URL('../assets/aircraft/'+id+'/'+id+'.glb',import.meta.url);
  if(!existsSync(url))return;
  const model=airframe(url), centres=[];
  for(const mesh of model.tris){
    if(!mesh.parent.name.startsWith('wheel_'))continue;
    const {position}=mesh.geometry.attributes;
    const bounds=new T.Box3().setFromObject(mesh,true);
    if(bounds.min.y>.02)continue;
    const middle=(bounds.min.x+bounds.max.x)/2;
    const feet=[new T.Box3(),new T.Box3()];
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      if(v.y-bounds.min.y<.012)feet[Number(id==='a350' && v.x>middle)].expandByPoint(v);
    }
    for(const box of feet)if(!box.isEmpty())centres.push(box.getCenter(new T.Vector3()));
  }
  model.dispose();
  assert.equal(centres.length,id==='a350'?10:6);
  return centres;
}

for(const spec of [wide,airbus,boeing]){
  const tyres=prints(spec.id);
  if(!tyres)console.log('SKIP external tread vertices',spec.id);
  for(const regional of [null,'tr']){
    const stop={x:regional?-6280.097:-9425313.23,z:regional?478593.904:6987865.55,h:285.095,ref:'25'};
    const scene=new T.Scene(),gate={...stop,id:stop.ref,stop};
    let samples=0;
    const world={terrain:{fields:[{regional,gate}]},getGroundHeight(){samples++;return 117;}};
    const floor=117+(regional?.05:-.065);
    const ramp=createRamp({scene,world,spec,loader},stop);
    await ramp.ready;
    const shade=scene.getObjectByName('apron-contact'),{map}=shade.material;
    const color=shade.geometry.attributes.color;
    assert.ok(!shade.castShadow && !shade.receiveShadow && !shade.material.depthWrite);
    assert.ok(color.isInstancedBufferAttribute && color.itemSize===4 && color.normalized);
    const alpha=i=>map.image.data[(map.image.width*16+i)*4+3];
    assert.equal(alpha(16),255);
    assert.equal(alpha(0),0);
    for(let i=0;i<16;i++)assert.ok(alpha(i)<=alpha(i+1));
    const idle=shade.count;
    let disposed=0;
    map.addEventListener('dispose',()=>disposed++);
    const update=(phase,p,towAngle=0)=>{
      const tug=phase==='towing'||phase==='push'?1:0;
      const dock=phase==='refuel'?1:0;
      const t={phase,guide:{p},tug,towAngle,carts:dock,tanker:dock,dock};
      ramp.update(t);
      assert.ok(shade.count<=shade.instanceMatrix.count);
      const pads=[];
      for(let i=0;i<shade.count;i++){
        if(color.getW(i)<.85)continue;
        shade.getMatrixAt(i,m);
        assert.ok(m.determinant()>0);
        pads.push(new T.Vector3().setFromMatrixPosition(m).add(new T.Vector3(stop.x,0,stop.z)));
      }
      for(const {x,z} of tyres||[]){
        const nose=Math.abs(z)<.1;
        const q=station({...p,h:p.h+(nose?towAngle/rad:0)},-z,x);
        const raised=nose && p===stop;
        const elevation=raised?117+(regional?.16:0)-.018:floor;
        const point=new T.Vector3(q.x,elevation+.026,q.z);
        assert.ok(pads.some(c=>point.distanceTo(c)<.012),spec.id+' '+phase+' missed tread '+[x,z]);
      }
      return t;
    };
    update('connect',stop);
    const t=update('refuel',stop);
    const version=shade.instanceMatrix.version, old=samples;
    for(let i=0;i<60;i++)ramp.update(t);
    assert.equal(shade.instanceMatrix.version,version);
    assert.equal(samples,old);
    update('push',stop);
    for(const turn of [-.91,-.55,0,.63,1.02])update('towing',station(stop,-34,9,48),turn);
    ramp.update({phase:'taxi',guide:{p:stop,left:12}});
    assert.equal(shade.count,idle,'no ghost aircraft at the stand');
    ramp.dispose();
    assert.equal(disposed,1);
  }
}
console.log('PASS aircraft contact shadows on regional and distant World stands, parked and steered');

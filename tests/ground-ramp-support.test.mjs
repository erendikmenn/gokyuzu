import assert from 'node:assert/strict';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceRoads, station } from '../src/ground/ramp-traffic.js';

const m=new T.Matrix4(),v=new T.Vector3(),color=new T.Color(),centre=new T.Vector3();
const terrain=p=>.02*p.x-.013*p.z;
function bottom(mesh,i){
  mesh.getMatrixAt(i,m);
  centre.setFromMatrixPosition(m);
  const p=mesh.geometry.attributes.position;
  let low=Infinity;
  for(let j=0;j<p.count;j++)low=Math.min(low,v.fromBufferAttribute(p,j).applyMatrix4(m).y);
  return low-terrain(centre);
}

for(const id of ['a350','a320neo','b737'])for(const h of [0,88,147,286]){
  const root=new T.Group(),level=h<100?-.065:.05;
  let samples=0;
  const ground=(p,y)=>{samples++;return new T.Vector3(p.x,terrain(p)+y,p.z);};
  const gear=equipment(root,ground,id,level);
  const origin={x:0,y:0,z:0,h},roads=serviceRoads(origin,id),path=roads.approach(origin);
  const boxes=root.getObjectByName('service-equipment'),tubes=root.getObjectByName('hoses-and-hitches');
  const shade=root.getObjectByName('apron-contact');
  const cab={...station(origin,2,-11.38),floor:4.9};
  function shadow(){
    for(let i=0;i<shade.count;i++){
      shade.getMatrixAt(i,m);
      v.setFromMatrixPosition(m);
      if(Math.hypot(v.x-centre.x,v.z-centre.z)<.002 && Math.abs(v.y-terrain(centre)-level-.026)<.001)return true;
    }
    return false;
  }
  for(const bridge of [true,false]){
    const draw=k=>{
      gear.begin();
      if(bridge)gear.bridge(cab,origin,roads.layout.door,k);
      else{
        const p=path.stairs(k);
        p.y=terrain(p)+level;
        gear.stairs(p,roads.layout.door[2]-p.y,k);
      }
      gear.finish();
    };
    for(let i=1;i<=100;i++){
      draw(i/100);
      let contacts=0;
      for(const mesh of [boxes,tubes]){
        assert.ok(mesh.count<=mesh.instanceMatrix.count);
        for(let j=0;j<mesh.count;j++){
          mesh.getColorAt(j,color);
          const n=color.getHex(),gap=bottom(mesh,j)-level;
          assert.ok(gap>-.0001,id+' below slab '+n.toString(16));
          if(n===0x20252a && i<92)assert.ok(gap>.15,'stowed outrigger');
          if(i===100 && [0x20252a,0x252d32,0x202229].includes(n)){
            assert.ok(gap<.0011 && shadow(),'each wheel, foot and rubber shoe has its own contact');
            contacts++;
          }
        }
      }
      if(i===100)assert.equal(contacts,bridge?2:6);
    }
    const before=samples;
    draw(1);
    assert.equal(samples-before,bridge?2:0,'stationary supports reuse terrain samples');
  }
  gear.dispose();
}
console.log('PASS 2400 bridge and stair poses on inclined regional and World pavement');

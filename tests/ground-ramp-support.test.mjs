import assert from 'node:assert/strict';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { nearFleet } from '../src/ground/ramp-fleet.js';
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

// The wheel racks have a 39.6 cm minimum separation while stowed. Check
// their entire tyre envelopes against the actual cart shell as they extend.
const cart=nearFleet('baggage_cart',[1.6,.22,.16,[1.1,-1.1]]);
const {index,attributes:{position}}=cart.group.children[0].geometry;
const parts=[],tri=new T.Triangle(),bound=new T.Box3();
for(let i=0;i<index.count;){
  for(const p of [tri.a,tri.b,tri.c])p.fromBufferAttribute(position,index.getX(i++));
  bound.setFromPoints([tri.a,tri.b,tri.c]);
  if(bound.min.x<-.477 && bound.min.y<.48 && bound.min.z<.91 && bound.max.z>-.91)parts.push(tri.clone());
}
assert.ok(parts.length>0);
const intoCart=new T.Matrix4(),local=new T.Matrix4();
for(const id of ['a350','a320neo','b737']){
  const root=new T.Group(),origin={x:0,z:0,h:286,y:0};
  const roads=serviceRoads(origin,id),approach=roads.approach(origin);
  const level=.05;
  const gear=equipment(root,(p,y)=>new T.Vector3(p.x,terrain(p)+y,p.z),id,level);
  const tubes=root.getObjectByName('hoses-and-hitches'),boxes=root.getObjectByName('service-equipment');
  const vertices=tubes.geometry.attributes.position;
  for(let i=0;i<=300;i++){
    const k=.78+.22*i/300;
    const vehicles=approach.train(k).map(p=>({...p,y:terrain(p)+level})),first=vehicles[1];
    intoCart.makeRotationY(-first.h*Math.PI/180).setPosition(first.x,first.y,first.z).invert();
    gear.begin();gear.train(vehicles,origin,roads.layout.hold,k,{phase:'docking'});gear.finish();
    const hubs=[];
    for(let j=0;j<tubes.count;j++){
      tubes.getColorAt(j,color);
      if(color.getHex()!==0x20242c)continue;
      const gap=bottom(tubes,j)-level;
      assert.ok(Math.abs(v.setFromMatrixColumn(m,0).length()-.354)<.00001,'constant tyre diameter');
      assert.ok(gap>=0);
      if(!i)assert.ok(gap>.08,'lift clear before rotation');
      if(i>120)assert.ok(gap<.001,'fully extended wheel meets the slab');
      for(const hub of hubs)assert.ok(hub.distanceTo(centre)>.39,'castors separated');
      hubs.push(centre.clone());
      local.multiplyMatrices(intoCart,m);bound.makeEmpty();
      for(let n=0;n<vertices.count;n++)bound.expandByPoint(v.fromBufferAttribute(vertices,n).applyMatrix4(local));
      for(const t of parts)assert.ok(!bound.intersectsTriangle(t),'castor inside trailer');
    }
    assert.equal(hubs.length,4);
    if(i===300){
      let braces=0;
      for(let j=0;j<boxes.count;j++){
        boxes.getColorAt(j,color);
        if(color.getHex()!==0x282f36)continue;
        assert.ok(Math.abs(bottom(boxes,j)-level-.001)<.0001);braces++;
      }
      assert.equal(braces,2);
    }
  }
  gear.dispose();
}
cart.dispose();
console.log('PASS 903 castor deployments, dolly clearance and stabiliser contacts');

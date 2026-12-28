import assert from 'node:assert/strict';
import * as T from 'three';
import { nearFleet } from '../src/ground/ramp-fleet.js';

// Include the browser's two painted bodies without loading a renderer.
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
const ray=new T.Raycaster(), v=new T.Vector3(), matrix=new T.Matrix4();
const fleet={
  tug:[2.9,.55,.45,[2,-2]],
  fuel_truck:[2.5,.52,.4,[3.45,-2.6,-3.8]],
  baggage_tractor:[1.4,.32,.25,[1,-.9]],
  baggage_cart:[1.6,.22,.16,[1.1,-1.1]],
  stairs_truck:[2.2,.42,.32,[2.2,-2.2]],
};
for(const [name,axles] of Object.entries(fleet)){
  const [,r,width,stations]=axles;
  const {group,roll,dispose}=nearFleet(name,axles);
  const [,wheels,shade,plate]=group.children;
  const {position}=wheels.geometry.attributes;
  assert.ok(wheels.geometry.index.count/3<950,'no second detailed rim inside the chassis');
  assert.equal(group.children.filter(o=>o.castShadow).length,2);
  if(name==='tug'||name==='fuel_truck'){
    assert.equal(group.children.length,4);
    assert.ok(plate.receiveShadow && !plate.castShadow && !plate.geometry.groups.length);
    const {position,normal,uv}=plate.geometry.attributes;
    for(let i=0;i<position.count;i++){
      const s=Math.sign(position.getX(i));
      assert.equal(normal.getX(i),s,'outside face');
      if(i%4===0)assert.ok((uv.getX(i+1)-uv.getX(i))*(position.getZ(i)-position.getZ(i+1))*s>0,
        'lettering reads left to right from either side');
    }
  }
  const alpha=(x,z)=>{
    ray.set(v.set(x,.09,z),new T.Vector3(0,-1,0));
    const attr=shade.geometry.attributes.color;
    return Math.max(0,...ray.intersectObject(shade,false).map(({face,barycoord:p})=>
      attr.getW(face.a)*p.x+attr.getW(face.b)*p.y+attr.getW(face.c)*p.z));
  };
  assert.ok(alpha(0,0)>.5 && alpha(axles[0],0)===0,'soft chassis footprint');
  for(let frame=0;frame<48;frame++){
    const angle=frame*Math.PI/24,steer=.55*Math.sin(angle);
    roll(angle,steer);
    for(let i=0;i<wheels.count;i++){
      wheels.getMatrixAt(i,matrix);
      assert.ok(Math.abs(matrix.determinant()-1)<1e-5);
      const centre=new T.Vector3().setFromMatrixPosition(matrix);
      const side=Math.sign(centre.x);
      const direction=v.set(-1,0,0).transformDirection(matrix);
      assert.ok(direction.x*side>.85,'studs face out even at full lock');
      assert.ok(Math.abs(Math.atan2(-direction.z*side,direction.x*side)-(i<2?steer:0))<1e-5);
      assert.ok(Math.abs(centre.z+stations[i>>1])<1e-5);
      // A mark rolling around the axle has the same height on both sides.
      assert.ok(Math.abs(v.set(0,r,0).applyMatrix4(matrix).y-r*(1+Math.cos(angle)))<1e-5);
      let bottom=Infinity;
      for(let j=0;j<position.count;j++) bottom=Math.min(bottom,v.fromBufferAttribute(position,j).applyMatrix4(matrix).y);
      assert.ok(bottom>=-1e-5 && bottom<.005,name+' pavement gap '+bottom);
      if(!frame){
        assert.ok(alpha(centre.x,centre.z)>.9);
        assert.ok(alpha(centre.x+side*width*.45,centre.z)>.88,'contact reaches both shoulders');
      }
    }
  }
  dispose();
}
delete globalThis.document;
console.log('PASS five chassis, 48 roll/steering poses each, shadow attenuation and placard winding');

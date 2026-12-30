import assert from 'node:assert/strict';
import * as T from 'three';
import { marshaller } from '../src/ground/ramp-crew.js';

const up=new T.Vector3(0,1,0),paint=new T.Color();
// A separating axis between the actual soles is sufficient to prove
// clearance, including the round toe caps. Use horizontal axes here
// even when a boot is lifted so it cannot cut across the planted foot.
function separation(boots){
  let gap=-Infinity;
  for(const boot of boots){
    const along=boot[0].clone().sub(boot[1]).normalize();
    for(const axis of [along,along.clone().cross(up)]){
      const [[a,b],[c,d]]=boots.map(points=>{
        const q=points.map(p=>p.dot(axis));
        return [Math.min(...q),Math.max(...q)];
      });
      gap=Math.max(gap,c-b,a-d);
    }
  }
  return gap;
}
for(const id of ['a350','a320neo','b737']){
  const root=new T.Group(),stop={x:0,z:0,h:163.836};
  const crew=marshaller(root,p=>new T.Vector3(p.x,0,p.z),0,id,()=>{});
  const mesh=root.getObjectByName('ramp-marshal'),{position,color}=mesh.geometry.attributes;
  const soles=[[],[]];
  crew.draw(stop,'rest',0);
  for(let i=0;i<color.count;i++)if(paint.fromBufferAttribute(color,i).getHex()===0x161b22)
    soles[+(position.getX(i)>0)].push(i);
  let previous,lastHeight,gap=Infinity,peak=0,planted=0;
  const turns=Array.from({length:4},()=>[0,0]);
  for(let frame=0;frame<=1020;frame++){
    const back=frame>480,k=back?(1020-frame)/540:frame/480;
    crew.draw(stop,'rest',k,back);
    root.updateMatrixWorld(true);
    const boots=soles.map(ids=>ids.map(i=>new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld)));
    const heights=boots.map(points=>Math.min(...points.map(p=>p.y)));
    assert.ok(Math.abs(Math.min(...heights))<.000001,'one sole planted through each pivot');
    if(previous)for(const [i,boot] of boots.entries()){
      const change=Math.max(...boot.map((v,j)=>v.distanceTo(previous[i][j])));
      peak=Math.max(peak,change*60);
      if(heights[i]<.000001 && lastHeight[i]<.000001){
        assert.ok(change<.00001,'planted sole moved '+change);
        planted++;
      }
    }
    if(k<.08 || k>.76 && k<.84){
      const pivot=turns[Number(back)*2+Number(k>.76)];
      for(let i=0;i<2;i++)pivot[i]=Math.max(pivot[i],heights[i]);
    }
    gap=Math.min(gap,separation(boots));
    previous=boots;lastHeight=heights;
  }
  assert.ok(turns.flat().every(d=>d>.055 && d<.07),'both boots step around every turn');
  assert.ok(gap>.015 && peak<4.6 && planted>950,'swing clearance '+gap+' m at '+peak+' m/s');
  crew.dispose();
  console.log('PASS',id,'four pivots, minimum sole separation',(gap*1000).toFixed(1),'mm,',planted,'planted sole checks');
}

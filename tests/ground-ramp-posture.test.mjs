import assert from 'node:assert/strict';
import * as T from 'three';
import { marshaller } from '../src/ground/ramp-crew.js';
import { station } from '../src/ground/ramp-traffic.js';

const c=new T.Color(),stop={x:0,z:0,h:163.836};
const mean=points=>points.reduce((a,b)=>a.add(b),new T.Vector3()).divideScalar(points.length);
for(const id of ['a350','a320neo','b737']){
  const root=new T.Group(),crew=marshaller(root,p=>new T.Vector3(p.x,0,p.z),0,id,()=>{});
  const person=root.getObjectByName('ramp-marshal'),g=person.geometry;
  const {position,normal,color}=g.attributes,paint=color.version,index=g.index;
  assert.equal(root.getObjectsByProperty('isMesh',true).length,1);
  assert.ok(index.count/3<=2372);
  const draw=(k,signal='rest')=>{
    crew.draw(stop,signal,k);
    root.updateMatrixWorld(true);
  };
  draw(1);
  // Use the two front faces of the safety glasses for the actual
  // direction of the head. Identify the batons below the radio and ears.
  const glasses=[],wands=[[],[]],soles=[[],[]];
  const at=i=>new T.Vector3().fromBufferAttribute(position,i);
  for(let i=0;i<color.count;i++){
    const hex=c.fromBufferAttribute(color,i).getHex(),side=+(position.getX(i)>0);
    if(hex===0x263744 && normal.getZ(i)<-.8)glasses.push(i);
    if(hex===0xff5518 && position.getY(i)<1.15)wands[side].push(i);
    if(hex===0x161b22)soles[side].push(i);
  }
  assert.equal(glasses.length,8);
  const gaze=()=>mean(glasses.map(i=>new T.Vector3().fromBufferAttribute(normal,i))).transformDirection(person.matrixWorld);
  const eye=mean(glasses.map(at)).applyMatrix4(person.matrixWorld);
  const target=station(stop,id==='a350'?1.25:8.52);
  const angle=gaze().angleTo(new T.Vector3(target.x,.57,target.z).sub(eye));
  assert.ok(angle<.04 && gaze().y<-.15,'watch the coupling');
  const [left,right]=wands.map(ids=>mean(ids.map(at)));
  assert.ok(right.y-left.y>.18 && left.z-right.z>.13,'relaxed elbows at different heights and depths');
  for(const signal of ['stop','forward']){
    draw(0,signal);
    assert.ok(gaze().y>.1 && wands.flat().every(i=>position.getY(i)>1.75),'look at the flight deck');
  }

  let strides=0,peak=0;
  for(let i=0;i<=480;i++){
    const k=i/480;
    draw(k);
    const [a,b]=wands.map(ids=>mean(ids.map(at)));
    assert.ok(wands.flat().every(j=>position.getY(j)>.25 && position.getY(j)<1.1),'no false signal');
    assert.ok(a.x<-.25 && b.x>.25,'tips stay clear of legs');
    const [l,r]=soles.map(ids=>mean(ids.map(at)));
    if(k>.1 && k<.74 && Math.abs(l.z-r.z)>.24){
      assert.ok((b.z-a.z)*(r.z-l.z)<0,'arm swing opposes leg motion');
      strides++;
    }
    const bytes=[position,normal].reduce((sum,attr)=>
      sum+attr.updateRanges.reduce((n,r)=>n+r.count*attr.array.BYTES_PER_ELEMENT,0),0);
    peak=Math.max(peak,bytes);
    assert.equal(color.version,paint);
    assert.equal(g.index,index);
  }
  assert.ok(strides>120 && peak>0 && peak<=69000);
  const idle=[position.version,normal.version];
  for(let i=0;i<180;i++)draw(1);
  assert.deepEqual([position.version,normal.version],idle);
  crew.dispose();
  console.log('PASS',id,'gaze error',(angle*180/Math.PI).toFixed(2),'degrees,',strides,
    'opposite swing frames,',peak,'bytes per changed pose');
}

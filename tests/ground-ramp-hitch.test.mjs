import assert from 'node:assert/strict';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { serviceRoads, towVehicle, station, rad } from '../src/ground/ramp-traffic.js';

const root=new T.Group(), floor=-.065;
const ground=(p,y)=>new T.Vector3(p.x,y,p.z);
const gear=equipment(root,ground,'a350',floor);
const parts=root.getObjectByName('service-equipment'), tubes=root.getObjectByName('hoses-and-hitches');
const m=new T.Matrix4(), pt=new T.Vector3(), color=new T.Color();
for(const [id,gap] of [['a350',.177],['a320neo',.144],['b737',.090]]) {
  const nose={x:43,z:-71,h:344}, roads=serviceRoads(nose,id), tow=towVehicle(roads.bays.tug);
  const {axle,towOffset=0}=roads.layout;
  for(const angle of [-1.03,-.55,0,.44,1.1]){
    const {pose,axis}=tow({guide:{p:nose},phase:'towing',tug:1,towAngle:angle},.016);
    const eye=ground(station(axis,towOffset),axle), pivot=ground(station(pose,3.12),.6+floor);
    const sin=Math.sin(axis.h*rad), cos=Math.cos(axis.h*rad);
    for(const k of [0,.12,.31,.45,.67,.88,.96,1]){
      gear.begin();
      gear.drawbar({...pose,y:floor},axis,roads.layout,k);
      gear.finish();
      if(!k){assert.equal(tubes.count,0);continue;}
      let pin=Infinity, end=Infinity, support=0;
      for(const mesh of [parts,tubes]){
        assert.ok(mesh.count<=mesh.instanceMatrix.count);
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,m);
          mesh.getColorAt(i,color);
          assert.ok(m.elements.every(Number.isFinite) && m.determinant()>0);
          if(mesh===tubes){
            if(color.getHex()===0xf6b430)end=Math.min(end,pt.set(0,0,.5).applyMatrix4(m).distanceTo(eye));
            pin=Math.min(pin,pt.set(0,0,-.5).applyMatrix4(m).distanceTo(pivot));
            if(color.getHex()===0x202529 && pt.setFromMatrixColumn(m,0).length()>.29)support++;
          }
          // Conservative inner tyre planes measured on all three GLBs.
          const pos=mesh.geometry.attributes.position;
          for(let j=0;j<pos.count;j++){
            pt.fromBufferAttribute(pos,j).applyMatrix4(m);
            const dx=pt.x-nose.x,dz=pt.z-nose.z;
            const along=sin*dx-cos*dz, side=cos*dx+sin*dz;
            if(along<axle+.025)assert.ok(Math.abs(side)<gap,id+' fork enters tyre');
            assert.ok(pt.y>=floor-.002,id+' equipment below apron');
          }
        }
      }
      if(k===1)assert.ok(end<.008 && pin<.008 && support===2,id+' pin, eye and two lift wheels');
    }
  }
}
gear.dispose();
assert.equal(root.children.length,0);
console.log('PASS tow gear at 5 steering angles, all three tyre gaps and 8 deployment positions');

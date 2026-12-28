import assert from 'node:assert/strict';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { nearFleet, towPin } from '../src/ground/ramp-fleet.js';
import { serviceRoads, towVehicle, station, rad } from '../src/ground/ramp-traffic.js';

// Trace the bore through the real chassis. A 47 mm radius pin must
// slide freely through two plates and an eye, with steel around all three.
{
  const tractor=nearFleet('tug',[2.9,.55,.45,[2,-2]]);
  const body=tractor.group.children[0];
  body.material.side=T.DoubleSide;
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,1.1);
  for(let i=0;i<40;i++)for(const r of [0,.052,.066]){
    const angle=(i+.17)*Math.PI/20;
    ray.ray.origin.set(r*Math.sin(angle),1.35,-towPin+r*Math.cos(angle));
    const hits=ray.intersectObject(body,false);
    if(r<.054)assert.equal(hits.length,0,'no solid inside the pin bore');
    else for(const y of [.7775,.7105,.654,.546,.4835,.4165])
      assert.ok(hits.some(hit=>Math.abs(hit.point.y-y)<.0001),'eye or clevis plate missing');
  }
  tractor.dispose();
}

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
    const eye=ground(station(axis,towOffset),axle), pivot=ground(station(pose,towPin),.6+floor);
    const sin=Math.sin(axis.h*rad), cos=Math.cos(axis.h*rad);
    for(const k of [0,.07,.13,.21,.31,.45,.67,.83,.88,.96,1]){
      gear.begin();
      gear.drawbar({...pose,y:floor},axis,roads.layout,k);
      gear.finish();
      tubes.getMatrixAt(0,m);
      const bottom=pt.set(0,0,-.5).applyMatrix4(m).y-floor;
      assert.ok(Math.hypot(pt.x-pivot.x,pt.z-pivot.z)<.0001,'pin centred on eye');
      assert.ok(Math.abs(pt.setFromMatrixColumn(m,0).length()-.094)<.0001);
      if(!k || k===1)assert.ok(bottom<.4165,'pin locked through lower plate');
      if(k>=.13 && k<=.83)assert.ok(bottom>.654 && bottom<.7105,'pin retained above eye');
      if(k<=.13)assert.equal(tubes.count,2,'only the pin and collar');
      let end=Infinity, support=0;
      for(const mesh of [parts,tubes]){
        assert.ok(mesh.count<=mesh.instanceMatrix.count);
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,m);
          mesh.getColorAt(i,color);
          assert.ok(m.elements.every(Number.isFinite) && m.determinant()>0);
          if(mesh===tubes){
            if(color.getHex()===0xf6b430)end=Math.min(end,pt.set(0,0,.5).applyMatrix4(m).distanceTo(eye));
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
      if(k===1)assert.ok(end<.008 && support===2,id+' eye and two lift wheels');
    }
  }
}
gear.dispose();
assert.equal(root.children.length,0);
console.log('PASS bored clevis, moving pin, 5 steering angles, all three tyre gaps and 11 deployment positions');

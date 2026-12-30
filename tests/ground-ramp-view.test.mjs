import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { createRamp } from '../src/ground/ramp.js';
import { towPin } from '../src/ground/ramp-fleet.js';
import { serviceCamera } from '../src/ground/ramp-view.js';
import { serviceLayout, station, rad } from '../src/ground/ramp-traffic.js';
import { airframe } from './ground-airframe.mjs';

const world={getGroundHeight:()=>0};
const library=new T.Group();
for(const name of ['baggage_tractor','baggage_cart','stairs_truck','tug','fuel_truck']){
  const g=new T.Group();
  g.name=name;
  library.add(g);
}
const loader={loadGLTF:async()=>({scene:library})};
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
const rig={mode:'cockpit',select(mode){this.mode=mode;}};
const cast=new T.Raycaster(), direction=new T.Vector3();
function project(point,label) {
  const p=point.clone().project(camera), x=(p.x+1)/2, y=(1-p.y)/2;
  assert.ok(x>.24 && x<.911 && y>.122 && y<.95 && Math.abs(p.z)<1,
    [label,'behind HUD or off screen',x,y].join(' '));
  return new T.Vector2(x*1360,y*768);
}
function clear(point,objects,label,margin=0) {
  cast.set(camera.position,direction.subVectors(point,camera.position).normalize());
  cast.far=camera.position.distanceTo(point)-margin;
  const hit=cast.intersectObjects(objects,false)[0];
  assert.ok(!hit,label+' behind '+(hit?.object.parent.name||hit?.object.name));
}

for(const id of ['a350','a320neo','b737']){
  const scene=new T.Scene(), nose={x:0,z:0,h:0}, guide={p:nose};
  const {hold,door,fuel,axle,towOffset=0}=serviceLayout(id);
  const ramp=createRamp({scene,spec:{id},world,loader},nose);
  await ramp.ready;
  let watching=false,band;
  const director=serviceCamera(world,id,{watching:on=>watching=on,cameraBand:()=>band});
  director.toggle();
  const film=t=>{
    ramp.update(t);
    assert.ok(director.film(rig,camera,t,ramp.actors));
    assert.ok(watching && rig.mode==='chase');
    scene.updateMatrixWorld();
  };
  const local=(p,d,r,h)=>{
    const q=station(p,d,r);
    return new T.Vector3(q.x,h,q.z);
  };
  for(const aspect of [1360/768,4/3,16/10,21/9]){
    camera.aspect=aspect;
    camera.updateProjectionMatrix();
    film({guide,phase:'connect'});
    for(const d of [-3.2,3.2])for(const x of [-1.5,1.5])
      project(local(ramp.actors.tug,d,x,0),'parked tractor');
    for(const d of [-4.75,4.75])for(const x of [-1.3,1.3])
      project(local(ramp.actors.tanker,d,x,0),'parked tanker');
    film({guide,phase:'docking',carts:1,dock:1});
    project(local(nose,...door),'1L');
    project(local(nose,door[0],door[1]-9,0),'bottom step');
    film({guide,phase:'loading',count:60,bags:30,progress:.5,carts:1,dock:1});
    project(local(nose,...hold),'hold');
    const carts=scene.getObjectsByProperty('name','baggage_cart');
    for(const cart of carts)for(const d of [-1.5,1.5])for(const x of [-.78,.78]){
      project(cart.position.clone().add(new T.Vector3(x,.03,d)),'cart');
    }
    const m=new T.Matrix4(), bags=scene.getObjectByName('baggage-fittings');
    for(let i=0;i<bags.count;i++){
      bags.getMatrixAt(i,m);
      project(new T.Vector3().setFromMatrixPosition(m),'bag');
    }
    for(const phase of ['push','towing'])for(const towAngle of [-.97,0,.97]){
      film({guide,phase,towAngle,tug:1});
      const axis={...nose,h:towAngle/rad};
      const a=local(ramp.actors.tug,towPin,0,.865), b=local(axis,towOffset,0,axle);
      assert.ok(project(a,'pin').distanceTo(project(b,'tow eye'))>90,'readable bar');
      clear(a,[scene.getObjectByName('tug-close').children[0]],'pin',.065);
      for(const d of [-3.2,3.2])for(const x of [-1.5,1.5])
        project(local(ramp.actors.tug,d,x,0),'tug');
    }
    const t={guide,phase:'refuel',tanker:1,carts:1,dock:1};
    film(t);
    const hose=scene.getObjectByName('refuelling-hose'), points=hose.geometry.attributes.position;
    const truck=scene.getObjectByName('fuel_truck-close').children[0], line=[];
    function ring(i){
      const p=new T.Vector3();
      for(let j=i;j<i+12;j++)p.add(new T.Vector3().fromBufferAttribute(points,j));
      return p.divideScalar(12);
    }
    for(let i=0;i<points.count;i+=12){
      const p=ring(i);
      project(p,'hose');
      clear(p,[truck],id+' outlet '+i,.05);
      line.push(p);
    }
    assert.ok(project(line[0]).distanceTo(project(line.at(-1)))>230,'both hose ends readable');
    const cap=local(nose,...fuel);
    project(cap,'coupler');
    project(scene.getObjectByName('coupler-lift').position,'lift');
    if(aspect!==1360/768)continue;
    for(const suffix of id==='a350'?['']:['','.phone']){
      const file=new URL('../assets/aircraft/'+id+'/'+id+suffix+'.glb',import.meta.url);
      if(!existsSync(file)){console.log('SKIP exterior',id+suffix);continue;}
      const model=airframe(file);
      // Trace through the picture too. The original camera cleared the
      // nacelle physically but put a black hose directly over the exhaust.
      for(const p of [...line,cap]){
        clear(p,model.tris,'airframe',.05);
        cast.far=Infinity;
        for(const hit of cast.intersectObjects(model.tris,false)){
          const {x,y,z}=hit.point, name=hit.object.parent.name;
          const cowl=name==='airframe' && Math.abs(x-model.engine)<2.1 && z>15 && z<24 && y<4.9;
          assert.ok(!cowl && !/^(nacelle|engine|fan_|reverser)/.test(name),id+' exhaust silhouette');
          if(id==='a350')assert.ok(!/^(gear|truck|wheel|oleo)_/.test(name),'gear silhouette');
        }
      }
      console.log(id+suffix,line.length,'clear sightlines, screen span',
        project(line[0]).distanceTo(project(line.at(-1))).toFixed(0),'px');
      // Verify the moving nozzle too. Mid-lift, the 737 strut used
      // to sit directly behind the head, despite a clear final shot.
      camera.aspect=4/3;
      camera.updateProjectionMatrix();
      for(const frame of [31,54,58,62,64,65,78,85,96]){
        film({...t,tanker:.76+.24*frame/96});
        const p=ring(48*12);
        project(p,'rising nozzle');
        clear(p,[truck,...model.tris],'rising nozzle',.05);
        cast.far=Infinity;
        const first=cast.intersectObjects(model.tris,false)[0];
        if(first)assert.doesNotMatch(first.object.parent.name,/^(nacelle|engine|fan_|reverser|gear_|truck_|wheel_|oleo_)/);
      }
      camera.aspect=aspect;
      camera.updateProjectionMatrix();
      film(t);
      if(id==='a320neo'){
        camera.aspect=4/3;
        camera.updateProjectionMatrix();
        for(const towAngle of [.59,.78,.9,.97,1.04]){
          film({guide,phase:'towing',towAngle,tug:1});
          const axis={...nose,h:towAngle/rad};
          for(const d of [1.25,2.33,5.4]){
            const p=local(axis,d,0,d===5.4?1.1:.68);
            project(p,'tight turn');
            clear(p,model.tris,'turning drawbar',.08);
          }
        }
        camera.aspect=aspect;
        camera.updateProjectionMatrix();
        film(t);
      }
      model.dispose();
    }
  }
  // Short landscape. Keep both tow pins, all tyre contacts, the fuel
  // socket and the hold between the card and the instrument strips.
  const frame={w:568,h:320,left:286,right:504,bottom:220};
  camera.aspect=frame.w/frame.h;
  camera.updateProjectionMatrix();
  const base=camera.projectionMatrix.clone();
  function visible(point,label){
    const v=point.clone().project(camera), x=(1+v.x)*frame.w/2, y=(1-v.y)*frame.h/2;
    assert.ok(x>=frame.left+6 && x<=frame.right-6 && y>74 && y<=frame.bottom-6,
      [id,label,x,y].join(' '));
  }
  for(const phase of ['push','towing','unhook'])for(const towAngle of [-.9,0,.9]){
    const trip={guide,phase,towAngle,tug:1};
    band=frame;
    film(trip);
    const axis={...nose,h:towAngle/rad};
    visible(local(axis,towOffset,0,axle),'tow eye');
    visible(local(ramp.actors.tug,towPin,0,.865),'pin');
    const wheels=scene.getObjectByName('tug-close').children.find(c=>c.isInstancedMesh);
    assert.equal(wheels.count,4);
    const matrix=new T.Matrix4();
    for(let i=0;i<wheels.count;i++){
      wheels.getMatrixAt(i,matrix);
      visible(new T.Vector3().setFromMatrixPosition(matrix).applyMatrix4(wheels.matrixWorld).setY(0),'tyre');
    }
    const eye=camera.position.clone();
    band=null;
    film(trip);
    assert.deepEqual(camera.position,eye,'folding the panel never moves the eye');
    assert.deepEqual(camera.projectionMatrix,base);
  }
  band=frame;
  film({guide,phase:'refuel',tanker:1,carts:1,dock:1});
  visible(local(nose,...fuel),'socket');
  const line=scene.getObjectByName('refuelling-hose').geometry.attributes.position;
  for(let i=0;i<line.count;i+=12)visible(new T.Vector3().fromBufferAttribute(line,i),'hose');
  film({guide,phase:'loading',count:60,bags:30,progress:.5,carts:1,dock:1});
  visible(local(nose,...hold),'hold');
  director.end();
  assert.deepEqual(camera.projectionMatrix,base,'return the flight lens on exit');
  assert.ok(!watching && rig.mode==='cockpit');
  ramp.dispose();
}

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { equipment } from '../src/ground/ramp-equipment.js';
import { vehicle } from '../src/ground/ramp-vehicles.js';
import { serviceRoads } from '../src/ground/ramp-traffic.js';
import { serviceShot, serviceCamera } from '../src/ground/ramp-view.js';
import { airframe } from './ground-airframe.mjs';

// The camera, airframe and tanker stay still as the hose pays out. Bin
// their triangles by projected bounds once per viewpoint. A ray still
// hits the actual double-sided triangle, never a pixel or bounding box.
function sightlines(camera,meshes) {
  const cells=Array.from({length:96*54},()=>[]);
  const column=x=>T.MathUtils.clamp(Math.floor((x+1)*48),0,95);
  const row=y=>T.MathUtils.clamp(Math.floor((y+1)*27),0,53);
  const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const point=new T.Vector3(), clip=new T.Vector4(), matrix=new T.Matrix4();
  function add(mesh) {
    const {index,attributes:{position}}=mesh.geometry;
    const xyz=new Float64Array(position.count*3), screen=new Float64Array(xyz.length);
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(matrix).toArray(xyz,3*i);
      clip.set(point.x,point.y,point.z,1).applyMatrix4(vp);
      screen[3*i]=clip.x/clip.w;
      screen[3*i+1]=clip.y/clip.w;
      screen[3*i+2]=clip.w;
    }
    const offset=i=>3*(index?index.getX(i):i);
    for(let i=0;i<(index||position).count;i+=3){
      const a=offset(i),b=offset(i+1),c=offset(i+2);
      if(Math.max(screen[a+2],screen[b+2],screen[c+2])<camera.near)continue;
      // A triangle straddling the eye plane can span the entire picture.
      const wraps=Math.min(screen[a+2],screen[b+2],screen[c+2])<=0;
      const left=wraps?-1:Math.min(screen[a],screen[b],screen[c]);
      const right=wraps?1:Math.max(screen[a],screen[b],screen[c]);
      const low=wraps?-1:Math.min(screen[a+1],screen[b+1],screen[c+1]);
      const high=wraps?1:Math.max(screen[a+1],screen[b+1],screen[c+1]);
      if(left>1 || right< -1 || low>1 || high< -1)continue;
      const triangle={a,b,c,xyz,mesh};
      for(let y=row(low);y<=row(high);y++)for(let x=column(left);x<=column(right);x++)
        cells[96*y+x].push(triangle);
    }
  }
  for(const mesh of meshes){
    if(mesh.isInstancedMesh){
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        matrix.premultiply(mesh.matrixWorld);
        add(mesh);
      }
    }else{
      matrix.copy(mesh.matrixWorld);
      add(mesh);
    }
  }
  const tri=new T.Triangle(), hit=new T.Vector3(), view=new T.Vector3();
  return (ray,ndc)=>{
    let distance=Infinity, nearest;
    for(const {a,b,c,xyz,mesh} of cells[96*row(ndc.y)+column(ndc.x)]){
      if(!ray.intersectTriangle(tri.a.fromArray(xyz,a),tri.b.fromArray(xyz,b),tri.c.fromArray(xyz,c),false,hit))continue;
      const d=hit.distanceTo(ray.origin);
      if(d>=distance || -view.copy(hit).applyMatrix4(camera.matrixWorldInverse).z<camera.near)continue;
      distance=d;
      point.copy(hit);
      nearest=mesh;
    }
    return {distance,point,nearest};
  };
}

const nose={x:0,y:0,z:0,h:0}, guide={p:nose};
const camera=new T.PerspectiveCamera(57,1360/768,.5,6000);
const ray=new T.Raycaster(), centre=new T.Vector3(), tmp=centre.clone(), ndc=centre.clone();
for(const id of ['a350','a320neo','b737'])for(const suffix of id==='a350'?['']:['','.phone']){
  const file=new URL('../assets/aircraft/'+id+'/'+id+suffix+'.glb',import.meta.url);
  if(!existsSync(file)){console.log('SKIP exterior',id+suffix);continue;}
  const model=airframe(file), root=new T.Group(), gear=equipment(root,null,id);
  const roads=serviceRoads(nose,id), truck={...roads.approach(nose).tanker(1),y:0};
  const library=new T.Group();
  library.name='fuel_truck';
  const tanker=vehicle(library,root,'fuel_truck',()=>truck.y,null,id);
  const [chassis,wheels]=root.getObjectByName('fuel_truck-close').children;
  chassis.material.side=wheels.material.side=T.DoubleSide;
  const cart=root.getObjectByName('coupler-lift'), tubes=root.getObjectByName('hoses-and-hitches');
  const rings=root.getObjectByName('refuelling-hose').geometry.attributes.position;
  let samples=0;
  const monitors=[[1360,768],[1024,768],[1280,800],[1680,720]];
  // Intermediate widths move the eye relative to the far engine. Check
  // the full tanker against the side instruments on laptop views too.
  if(id==='a350')monitors.push([1100,1000],[1280,1024],[1440,900],[1340,800],[1376,800],[1440,960]);
  // --portrait also verifies all hose rings against the actual compact
  // lens, the collapsed flight instruments and the tanker's rear wall.
  // Optional bounds are the crew card bottom and the instrument top, in px.
  if(process.argv.includes('--portrait'))monitors.push([320,568,391,466],[390,560,360,438],[390,844],[430,840],[768,1024]);
  for(const [width,height,card=376,foot=height-102] of monitors){
    const aspect=width/height;
    const {eye,focus}=serviceShot({guide,phase:'refuel',tanker:1},id,{tanker:truck},aspect);
    camera.aspect=aspect;
    camera.updateProjectionMatrix();
    camera.position.copy(eye);
    camera.lookAt(focus.x,focus.y,focus.z);
    if(aspect<1){
      const prop=Object.getOwnPropertyDescriptor(globalThis,'innerHeight');
      try{
        globalThis.innerHeight=height;
        const director=serviceCamera({getGroundHeight:()=>0},id,{watching(){}});
        director.toggle();
        director.film({mode:'chase'},camera,{guide,phase:'refuel',tanker:1},{tanker:truck});
        director.end();
      } finally {
        if(prop)Object.defineProperty(globalThis,'innerHeight',prop);
        else delete globalThis.innerHeight;
      }
    }
    camera.updateMatrixWorld();
    const hull=sightlines(camera,model.tris);
    for(const y of [-.065,0,.05]){
      truck.y=y;
      tanker.move(truck);
      root.updateMatrixWorld(true);
      if(id==='a350' && aspect>=1.1){
        for(const mesh of [chassis,wheels]){
          const vertices=mesh.geometry.attributes.position;
          for(let i=0;i<vertices.count;i++){
            ndc.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld).project(camera);
            const x=(ndc.x+1)/2;
            assert.ok(x>.24 && x<.911 && Math.abs(ndc.y)<.9 && Math.abs(ndc.z)<1,
              'A350 fuel truck clear of the side instruments at '+width+'x'+height);
          }
        }
      }
      const body=sightlines(camera,[chassis,wheels]);
      for(let i=1;i<=96;i++){
        gear.begin();
        gear.tanker(truck,nose,roads.layout.fuel,.76+.24*i/96);
        gear.finish();
        root.updateMatrixWorld(true);
        for(let j=0;j<rings.count;j+=12){
          centre.setScalar(0);
          for(let a=0;a<12;a++)centre.add(tmp.fromBufferAttribute(rings,j+a));
          centre.divideScalar(12);
          ndc.copy(centre).project(camera);
          const x=(ndc.x+1)/2, h=(1-ndc.y)/2;
          const where=[id+suffix,aspect.toFixed(2),y,i,j/12].join(' ');
          if(aspect<1){
            const row=h*height;
            assert.ok(Math.abs(ndc.z)<1 && x>.105 && x<.94 &&
              row>card && row<foot,where+' portrait controls');
          }else assert.ok(x>.24 && x<.911 && h>.122 && h<.95 && Math.abs(ndc.z)<1,where+' HUD');
          ray.set(camera.position,tmp.subVectors(centre,camera.position).normalize());
          const length=centre.distanceTo(camera.position);
          const {nearest,distance,point}=hull(ray.ray,ndc);
          const truckHit=body(ray.ray,ndc);
          assert.ok(distance>length-.05,where+' aircraft');
          assert.ok(truckHit.distance>length-.05,where+' tanker');
          // Cross-check the projected index with Three's unfiltered casts
          // at the two couplings and the lowest section of the line.
          if(y===0 && i===96 && j%(12*24)===0){
            ray.far=Infinity;
            for(const [meshes,d] of [[model.tris,distance],[[chassis,wheels],truckHit.distance]]){
              const direct=ray.intersectObjects(meshes,false)[0]?.distance??Infinity;
              assert.ok(d===direct || Math.abs(d-direct)<.0001,where+' ray depth');
            }
          }
          // Even a clear line is hard to read against a tyre or exhaust.
          if(nearest){
            const name=nearest.parent.name;
            const cowl=name==='airframe' && Math.abs(point.x-model.engine)<2.1 &&
              point.z>15 && point.z<24.9 && point.y<4.9;
            assert.ok(!cowl && !/^(nacelle|engine|fan_|reverser|gear_|truck_|wheel_|oleo_)/.test(name),where+' '+name);
          }
          // Lifts are identical on the phone and desktop variants.
          if(!suffix){
            ray.far=length-.021;
            assert.ok(!ray.intersectObjects([cart,tubes],false)
              .some(hit=>hit.object===cart || hit.instanceId<12),where+' lift');
          }
          samples++;
        }
      }
    }
  }
  assert.equal(samples,monitors.length*3*96*49);
  console.log('PASS',id+suffix,samples,'hose sightlines during payout and retrieval');
  model.dispose();
  gear.dispose();
  tanker.dispose();
}

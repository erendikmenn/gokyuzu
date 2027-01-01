// Local geometry probes independent of the renderer, map archive and GPU.
import assert from 'node:assert/strict';
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Triangle, Vector3 } from 'three';
import { gameLandmarks, landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { freeGrid } from '../src/maps/world/free-grid.js';

export function close(actual,expected,tolerance=.01,label='measurement') {
  assert.ok(Math.abs(actual-expected)<=tolerance,label+' expected '+expected+' ± '+tolerance+', got '+actual);
}

// Compare the front masonry to the dark reveals. An illuminated window or
// a beacon alone must not pass the exterior lighting check.
export function checkFacade(id,detail,front) {
  const site=landmarkSites.find(s=>s.id===id);
  const g=landmarkGeometry({...site,bearing:0},1,detail);
  const day=landmarkGeometry({...site,bearing:0},0,detail);
  const {position:p,color:c}=g.attributes,base=day.attributes.color;
  let light=0,shade=0;
  for(let i=0;i<p.count;i++) {
    if(p.getZ(i)<front||p.getY(i)<9||p.getY(i)>66)continue;
    const r=c.getX(i),green=c.getY(i),b=c.getZ(i);
    if(base.getX(i)>.2&&base.getZ(i)>.1&&r>.26&&r>green&&green>b&&b>.09)light++;
    if(r<.06&&green<.06&&b<.06)shade++;
  }
  assert.ok(light>(detail?490:110),id+' floodlit stonework '+light);
  assert.ok(shade>35,id+' dark recesses '+shade);
  g.dispose(); day.dispose();
}

// A high centre DEM sample used to leave the portals floating above the
// square. Change the grade after creation, with the centre height unchanged.
export function checkThresholds(id,locations) {
  const site=landmarkSites.find(s=>s.id===id), a=site.bearing*Math.PI/180;
  const group=new Group(),grid=freeGrid(site);
  const local=(x,z)=>[x*Math.cos(a)+z*Math.sin(a),z*Math.cos(a)-x*Math.sin(a)];
  let slope=0;
  const terrain=(x,z)=>{
    const [u,v]=local(x,z);
    return 80-slope*(.09*v+.112*u);
  };
  const layer=gameLandmarks(group,grid,0,terrain);
  const tick=()=>layer.update({x:0,z:0,altitudeM:95});
  tick();
  const mesh=group.getObjectByName('world-landmark-'+id),pos=mesh.geometry.attributes.position;
  const original=pos.array.slice();
  for(const grade of [1,-.43,0]) {
    slope=grade;
    for(let i=0;i<=60;i++)tick();
    const found=new Array(locations.length).fill(0);
    for(let j=0;j<pos.count;j++) {
      const y=original[j*3+1];
      if(!slope||y>=17)close(pos.getY(j),y,.0001,'fixed upper masonry');
      const [u,v]=local(pos.getX(j),pos.getZ(j));
      locations.forEach(([x,z,width,step=0],k)=>{
        if(Math.abs(y-step)>.001||Math.abs(x-u)>width/2+.001||Math.abs(v-z)>.7)return;
        close(pos.getY(j),step-slope*(.09*z+.112*x),.001,'portal on changing terrain');
        found[k]++;
      });
    }
    assert.ok(found.every(n=>n>=4),'each doorstep sampled');
  }
  layer.dispose();
}

// raised false measures from the platform of the model itself, before
// sinkM lifts it out of a slope.
export function measure(id,detail=true,raised=true) {
  const site=landmarkSites.find(s=>s.id===id);
  assert.ok(site,id);
  const g=landmarkGeometry({...site,bearing:0,...(raised?{}:{sinkM:0})},0,detail);
  g.computeBoundingBox();
  const {min,max}=g.boundingBox, pos=g.attributes.position;
  const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i));
  const mesh=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}));
  const ray=new Raycaster();
  function hit(origin,direction) {
    ray.set(new Vector3(...origin),new Vector3(...direction).normalize());
    return ray.intersectObject(mesh,false)[0]?.point;
  }
  // Cosine between the ray and the drawn front of the first face it meets.
  function face(origin,direction) {
    ray.set(new Vector3(...origin),new Vector3(...direction).normalize());
    return ray.intersectObject(mesh,false)[0]?.face.normal.dot(ray.ray.direction);
  }
  // Colour of the first face a ray meets, linear.
  function colour(origin,direction) {
    ray.set(new Vector3(...origin),new Vector3(...direction).normalize());
    const first=ray.intersectObject(mesh,false)[0]?.face.a,c=g.attributes.color;
    return first===undefined?undefined:[c.getX(first),c.getY(first),c.getZ(first)];
  }
  const roof=(x,z)=>hit([x,max.y+10,z],[0,-1,0])?.y;
  const count=predicate=>points.filter(predicate).length;
  function empty() {
    const at=i=>points[g.index.getX(i)];
    let n=0;
    for(let i=0;i<g.index.count;i+=3)if(new Triangle(at(i),at(i+1),at(i+2)).getArea()<1e-6)n++;
    return n;
  }
  function dispose(){ g.dispose(); mesh.material.dispose(); }
  return {site,geometry:g,min,max,points,hit,face,colour,roof,count,empty,dispose};
}

// sinkM below zero lifts the whole model by just that much.
export function lifted(id,detail,metres) {
  const site=measure(id,detail),own=measure(id,detail,false);
  close(site.max.y-own.max.y,metres,.001,id+' roof over the slope');
  close(site.min.y-own.min.y,metres,.001,id+' foot over the slope');
  site.dispose();own.dispose();
}

// A face lit from behind looks black in daylight. Seen from above and from
// all sides, level and from an aircraft, the surveyed models must turn
// their front to the viewer.
export function facing(m,id,least=2000) {
  let seen=0,back=0;
  const look=(origin,direction)=>{
    const p=m.face(origin,direction);
    if(p===undefined)return;
    seen++;
    if(p>.02)back++;
  };
  for(let i=0;i<40;i++)for(let j=0;j<40;j++) {
    const x=m.min.x+(m.max.x-m.min.x)*(i+.5)/40,z=m.min.z+(m.max.z-m.min.z)*(j+.5)/40;
    const y=1+(m.max.y-1)*(j+.5)/40;
    look([x,Math.max(300,m.max.y+10),z],[0,-1,0]);
    look([x,y,400],[0,0,-1]);
    look([x,y,-400],[0,0,1]);
    look([400,y,z],[-1,0,0]);
    look([-400,y,z],[1,0,0]);
    if((i+j)%2===0)for(let k=0;k<8;k++) {
      const a=(k+.3)*Math.PI/4,u=Math.sin(a),v=Math.cos(a);
      look([x-500*u,289,z-500*v],[u,-.577,v]);
    }
  }
  assert.ok(seen>least,id+' probes '+seen);
  assert.ok(back/seen<.01,id+' faces turned inside out '+back+'/'+seen);
}

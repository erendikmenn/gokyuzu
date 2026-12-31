// Local geometry probes independent of the renderer, map archive and GPU.
import assert from 'node:assert/strict';
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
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

export function measure(id,detail=true) {
  const site=landmarkSites.find(s=>s.id===id);
  assert.ok(site,id);
  const g=landmarkGeometry({...site,bearing:0},0,detail);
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
  const roof=(x,z)=>hit([x,max.y+10,z],[0,-1,0])?.y;
  const count=predicate=>points.filter(predicate).length;
  function dispose(){ g.dispose(); mesh.material.dispose(); }
  return {site,min,max,points,hit,face,roof,count,dispose};
}

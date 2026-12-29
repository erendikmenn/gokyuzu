import assert from 'node:assert/strict';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';

// Probe the first visible surface. Bake the actual geographic solar angle,
// then turn the mesh back into the local drawing frame for the section rays.
const luminance=([r,g,b])=>.2126*r+.7152*g+.0722*b;
const mean=values=>values.reduce((sum,v)=>sum+v,0)/values.length;
function inspect(id,detail,check) {
  const site=landmarkSites.find(s=>s.id===id);
  const day=landmarkGeometry(site,0,detail),night=landmarkGeometry(site,1,detail);
  const mesh=new Mesh(day,new MeshBasicMaterial({side:DoubleSide}));
  mesh.rotation.y=site.bearing*Math.PI/180;
  mesh.updateMatrixWorld();
  const ray=new Raycaster();
  function sample(x,y,z,dx=0,dy=0,dz=-1) {
    ray.set(new Vector3(x,y,z),new Vector3(dx,dy,dz).normalize());
    const hit=ray.intersectObject(mesh,false)[0];
    assert.ok(hit,id+' missing surface at '+[x,y,z]);
    const {a,b,c}=hit.face,w=hit.barycoord;
    const rgb=({attributes:{color}})=>[0,1,2].map(k=>w.x*color.getComponent(a,k)+
      w.y*color.getComponent(b,k)+w.z*color.getComponent(c,k));
    return {point:hit.point,day:rgb(day),night:rgb(night)};
  }
  check(sample);
  mesh.material.dispose();
  day.dispose();
  night.dispose();
}

for(const detail of [false,true]) {
  inspect('us-bank-tower',detail,sample=>{
    const rows=detail?48:6,stone=[],glass=[],lit=[];
    for(let j=1;j<=rows;j++) {
      const top=8+187*j/rows;
      const band=sample(.2,top-.45,40),pane=sample(.2,top-(detail?2.7:6),40);
      stone.push(luminance(band.day));
      glass.push(luminance(pane.day));
      if(luminance(pane.night)>.15)lit.push(luminance(pane.night));
      assert.ok(stone.at(-1)>glass.at(-1)+.09,'limestone reads against glass');
    }
    assert.ok(Math.max(...stone)<.54&&mean(stone)>.3,'stone highlight range');
    if(detail) {
      assert.ok(Math.max(...glass)-Math.min(...glass)>.05,'reflected sky and blinds');
      assert.ok(lit.length>=4&&lit.length<rows/2&&Math.max(...lit)-Math.min(...lit)>.12,
        'a mix of shaded, dim and occupied suites');
    }
    const neck=[],lantern=[];
    for(let x=-14.9;x<15;x+=3.21) {
      neck.push(luminance(sample(x,285.1,39).night));
      for(const y of [290,297,304])lantern.push(luminance(sample(x,y,39).night));
    }
    assert.ok(mean(neck)>.06&&mean(neck)<mean(lantern)*.45,'light reaches the service floor');
    assert.ok(mean(lantern)>.28&&Math.max(...lantern)<.72,'translucent drum');
    assert.ok(new Set(lantern.map(v=>Math.round(v*20))).size>=4,'varied lantern panels');
  });
  inspect('wilshire-grand',detail,sample=>{
    const panels=[];
    for(const x of [-15.4,-6.2,2.1,11.2])for(let j=0;j<9;j++)
      panels.push(sample(x,5+263*(j+.335)/9,30).day);
    const spread=mean(panels.map(([r,,b])=>(b-r)/b));
    assert.ok(spread>.32&&spread<.63,'restrained blue-grey glazing');
    const light=panels.map(luminance);
    assert.ok(Math.max(...light)-Math.min(...light)>.12,'sky and shaded glass');
    // Avoid the edge strips. The diffuser itself must change towards the
    // crest, even on the tapering wall behind the spire.
    for(const x of [-16.1,-9.4,-4.3]) {
      const [sill,middle,top]=[270,279,289].map(y=>sample(x,y,30).night[2]);
      assert.ok(middle>sill+.14&&top>middle+.08,'graded blue diffuser at x='+x);
    }
    const leading=y=>sample(-39,y,1,1,0,0).night[2];
    assert.ok(leading(278)>leading(270)+.1,'light wraps the leading edge');
  });
  console.log('PASS Los Angeles',detail?'near':'far','visible day and night finishes');
}

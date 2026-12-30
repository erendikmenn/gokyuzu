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
    const hits=ray.intersectObject(mesh,false),hit=hits[0];
    assert.ok(hit,id+' missing surface at '+[x,y,z]);
    const {a,b,c}=hit.face,w=hit.barycoord;
    const rgb=({attributes:{color}})=>[0,1,2].map(k=>w.x*color.getComponent(a,k)+
      w.y*color.getComponent(b,k)+w.z*color.getComponent(c,k));
    return {point:hit.point,hits,day:rgb(day),night:rgb(night)};
  }
  check(sample,day);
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
  inspect('crypto-arena',detail,(sample,geometry)=>{
    // In plan the roof must cover the polygonal eaves once. Include both
    // windings, so inverted overlapping strips cannot cancel each other.
    const p=geometry.attributes.position,idx=geometry.index.array,n=detail?40:24;
    let area=0;
    for(let i=0;i<idx.length;i+=3) {
      const a=idx[i],b=idx[i+1],c=idx[i+2];
      if(Math.min(p.getY(a),p.getY(b),p.getY(c))<33.199)continue;
      area+=Math.abs((p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a))-
        (p.getX(c)-p.getX(a))*(p.getZ(b)-p.getZ(a)))/2;
    }
    const expected=n*153.01*77.35/4*Math.sin(2*Math.PI/n);
    assert.ok(Math.abs(area-expected)<.01,'projected roof area '+area+' m²');
    const roof=(x,z)=>{
      const r=sample(x,60,z,0,-1,0);
      assert.ok(r.point.y>33.2,'continuous roof');
      assert.ok(r.hits.every(h=>h.point.y<=33.2||r.point.y-h.point.y<.002),
        'no buried sheet under a rail or truss at '+[x,z]);
      return r;
    };
    const panels=[];
    for(const x of [-44,-21,-5,8,19,38])for(const z of [-32,-18,-8,5,17,31])
      panels.push(roof(x,z));
    const day=panels.map(p=>luminance(p.day));
    assert.ok(mean(day)>.44&&mean(day)<.65,'off-white roof in sun');
    assert.ok(Math.max(...day)-Math.min(...day)>.07,'individual panel finishes');
    assert.ok(mean(panels.map(p=>luminance(p.night)))<.06,'subdued roof after dark');
    for(const sign of [-1,1]) {
      for(const z of [-56,-11,9,58])
        assert.ok(luminance(roof(sign*29.5,z).day)<.2,'continuous maintenance walk');
      assert.ok(roof(sign*29.5,.34).point.y>roof(sign*29.5,2).point.y+.2,'truss across walk');
      if(detail)for(const x of [15.25,51.25]) {
        const y=offset=>roof(sign*(x-offset),12.1).point.y;
        assert.ok((y(.04)+y(1.06))/2-y(.66)>.08,'recessed standing seam');
        assert.ok(luminance(roof(sign*(x-.33),12.1).day)<.34,'shadow in the joint');
      }
    }
    const inner=sample(-69,1.7,-4,0,-1,0),edge=sample(-74,1.7,-4,0,-1,0);
    assert.ok(inner.point.y<.3&&edge.point.y>.1,'paving under canopy');
    assert.ok(luminance(inner.night)>1.7*luminance(edge.night)&&inner.night[0]>3*inner.night[2],
      'warm entry spill fades towards the promenade');
    const eaves=y=>sample(100,y,10,-1,0,0).night;
    assert.ok(eaves(28.8)[0]>eaves(31.5)[0]+.015,'reflected light above red fascia');
    if(detail) {
      const rooms=[];
      for(const y of [8.4,12,17.7,21.25])for(const z of [-38,-31,-26,-18,-14,-8,-3,6,15,26,31,36])
        rooms.push(luminance(sample(90,y,z,-1,0,0).night));
      assert.ok(rooms.filter(v=>v>.18).length>=6&&rooms.filter(v=>v<.08).length>=18,
        'occupied suites and dark bays behind the glazing');
    }
  });
  console.log('PASS Los Angeles',detail?'near':'far','visible day and night finishes');
}

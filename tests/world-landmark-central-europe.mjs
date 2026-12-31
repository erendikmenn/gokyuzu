// Checks every landmark of Berlin, Amsterdam, Brussels and Prague has to
// pass, in both levels of detail: height, triangle budget, faces, lighting.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

/** Main masses: height of the roof above each [x, z], with a tolerance. */
export function checkRoofs(id,list) {
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    for(const [x,z,y,tolerance=.6] of list)close(m.roof(x,z)??-99,y,tolerance,id+(detail?' near':' far')+' roof at '+x+','+z);
    m.dispose();
  }
}

/** The horses of a quadriga stand on the side of its heading and the
 * chariot turns its fronts up, back and forward. */
export function checkQuadriga(id,[x,y,z],[u,v],s) {
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    const mass=k=>m.count(p=>p.y>y+.3&&p.y<y+3.5*s&&Math.abs((p.x-x)*v-(p.z-z)*u)<3*s&&((p.x-x)*u+(p.z-z)*v)*k>1.2*s);
    assert.ok(mass(1)>1.3*mass(-1),id+' horses ahead of the chariot '+mass(1)+' '+mass(-1));
    const back=[x-u*9*s,y+1.1*s,z-v*9*s];
    assert.ok(m.face(back,[u,0,v])<0,id+' back of the chariot');
    m.dispose();
  }
}

/** tops: height of the highest point above the ground, and the tolerance. */
export function checkLandmarks(tops) {
  for(const id of Object.keys(tops))for(const detail of [false,true]) {
    const m=measure(id,detail);
    close(m.max.y,...tops[id],id+' top');
    assert.ok(m.min.y<-2,id+' skirt below the ground');
    facing(m,id);
    m.dispose();
    const site=landmarkSites.find(s=>s.id===id);
    const [day,night]=[0,1].map(n=>landmarkGeometry({...site,bearing:0},n,detail));
    const triangles=day.index.count/3,c=night.attributes.color,d=day.attributes.color;
    assert.ok(triangles<(detail?12000:2400),id+(detail?' near ':' far ')+triangles+' triangles');
    let lit=0,bright=0;
    for(let i=0;i<c.count;i++)if(Math.max(c.getX(i),c.getY(i),c.getZ(i))>.05)lit++;
    assert.ok(lit/c.count>.4,id+' lit '+lit/c.count);
    assert.equal(c.count,d.count,id+' keeps its shape at night');
    for(let i=0;i<c.count;i++)if(c.getX(i)+c.getY(i)+c.getZ(i)>d.getX(i)+d.getY(i)+d.getZ(i)+.05)bright++;
    // Lit windows only. The stone stays darker than by day.
    assert.ok(bright/c.count<.45,id+' brighter than by day '+bright/c.count);
    day.dispose();night.dispose();
  }
}

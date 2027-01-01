// Checks the landmarks of Berlin, Amsterdam, Brussels and Prague and those
// from Vienna to Moscow have to pass, in both levels of detail: height, triangle budget, faces, lighting.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

/** The model is lowered by sinkM; the heights in the tests are the building's own. */
const sink=id=>landmarkSites.find(s=>s.id===id).sinkM??0;

/** Main masses: height of the roof above each [x, z], with a tolerance. */
export function checkRoofs(id,list) {
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    for(const [x,z,y,tolerance=.6] of list)close((m.roof(x,z)??-99)+sink(id),y,tolerance,id+(detail?' near':' far')+' roof at '+x+','+z);
    m.dispose();
  }
}

/** Walls: [origin, direction, axis, position of the first wall it meets]. */
export function checkWalls(id,list) {
  for(const detail of [false,true]) {
    const m=measure(id,detail);
    for(const [origin,direction,axis,at] of list) {
      close(m.hit(origin,direction)?.[axis]??1e3,at,.5,id+(detail?' near':' far')+' wall from '+origin);
      assert.ok(m.face(origin,direction)<0,id+' wall from '+origin+' faces out');
    }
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
    // Both wings of the driver, from ahead and from behind.
    if(detail)for(const k of [-1,1])for(const e of [-1,1]) {
      const w=(2.43-e*.3)*s,origin=[x+k*.78*s*v-w*u,y+3.07*s,z-k*.78*s*u-w*v];
      assert.ok(m.face(origin,[-e*u,0,-e*v])<0,id+' wing '+k+' '+e);
    }
    m.dispose();
  }
}

/** tops: height of the highest point above the ground, the tolerance, and
 * how deep the site is lowered and its foundations go. The next number is
 * for a thin model that few of the lines of sight meet, the last the share
 * that is lit at night. */
export function checkLandmarks(tops) {
  for(const id of Object.keys(tops))for(const detail of [false,true]) {
    const m=measure(id,detail);
    const site=landmarkSites.find(s=>s.id===id),[top,tolerance,lowered=0,skirt=0,least,share=.4]=tops[id];
    close(m.max.y+lowered,top,tolerance,id+' top');
    assert.deepEqual([site.sinkM??0,site.skirtM??0],[lowered,skirt],id+' seat on the terrain');
    assert.ok(m.min.y<-2,id+' skirt below the ground');
    if(skirt)close(m.min.y,-skirt-lowered,.1,id+' foundations');
    facing(m,id,least);
    m.dispose();
    const [day,night]=[0,1].map(n=>landmarkGeometry({...site,bearing:0},n,detail));
    if(skirt) {
      // Only what is drawn at -4 m or lower goes down. Steps and doors stay.
      const plain=landmarkGeometry({...site,bearing:0,sinkM:0,skirtM:0},0,detail),a=plain.attributes.position,b=day.attributes.position;
      assert.equal(a.count,b.count);
      for(let i=0;i<a.count;i++) {
        const y=a.getY(i);
        close(b.getY(i),(y<-3.999?Math.min(y,-skirt):y)-lowered,.001,id+' foundation at '+y);
      }
      plain.dispose();
    }
    const triangles=day.index.count/3,c=night.attributes.color,d=day.attributes.color;
    assert.ok(triangles<(detail?12000:2400),id+(detail?' near ':' far ')+triangles+' triangles');
    let lit=0,bright=0;
    for(let i=0;i<c.count;i++)if(Math.max(c.getX(i),c.getY(i),c.getZ(i))>.05)lit++;
    assert.ok(lit/c.count>share,id+' lit '+lit/c.count);
    assert.equal(c.count,d.count,id+' keeps its shape at night');
    for(let i=0;i<c.count;i++)if(c.getX(i)+c.getY(i)+c.getZ(i)>d.getX(i)+d.getY(i)+d.getZ(i)+.05)bright++;
    // Lit windows only. The stone stays darker than by day.
    assert.ok(bright/c.count<.45,id+' brighter than by day '+bright/c.count);
    day.dispose();night.dispose();
  }
}

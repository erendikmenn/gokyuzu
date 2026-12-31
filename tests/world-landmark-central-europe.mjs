// Checks every landmark of Berlin, Amsterdam, Brussels and Prague has to
// pass, in both levels of detail: height, triangle budget, faces, lighting.
import assert from 'node:assert/strict';
import { landmarkGeometry } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { close, facing, measure } from './world-landmark-measure.mjs';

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

// Join the surviving z14 approaches directly to the in-game Harbour mesh.
// This test uses only Three's CPU geometry and the local read-only archive.
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { available, archiveTile, relief } from './world-bridge-archive.mjs';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameLandmarks } from '../src/maps/world/game-landmarks.js';
import { landmarkSites } from '../src/maps/world/game-landmark-sites.js';
import { bridgeGeometry } from '../src/maps/world/bridge-geometry.js';
import { gameBridges } from '../src/maps/world/game-bridges.js';
import { bridgeLimits, SPAN, STATION } from '../src/maps/world/bridge-format.js';

if(!available) {
  console.log('SKIP World bridge archive unavailable');
  process.exit(0);
}
const site=landmarkSites.find(s=>s.id==='sydney-harbour');
for(const angle of [0,1.12]) {
  const {lon,lat}=site,grid=freeGrid(site);
  const pose={lon,lat,x:angle?17500000:0,z:angle?-6700000:0,altitudeM:150,angle};
  if(angle)assert.ok(grid.restore(pose,pose));
  const group=new T.Group(),sample=relief(lon,lat,grid);
  const height=(x,z)=>sample(x,z)+2;
  const existing=gameLandmarks(group,grid,0,height);
  existing.update(pose);
  const layer=gameBridges(group,grid,height,{},{},{quality:{id:'high'}});
  const plans=[];
  for(let i=0;i<2;i++) {
    const t=archiveTile(15073,9830+i);
    const g=bridgeGeometry(gunzipSync(t.bytes),t);
    layer.install({...t,slot:i},g);
    plans.push(g);
  }
  for(let i=0;i<40;i++)layer.update(pose,.05);
  group.updateMatrixWorld(true);
  const bridge=group.getObjectByName('world-bridges');
  const model=group.getObjectByName('world-landmark-sydney-harbour');
  assert.ok(bridge?.visible && model?.visible);
  const at=(m,i)=>new T.Vector3().fromBufferAttribute(m.geometry.attributes.position,i).applyMatrix4(m.matrixWorld);
  const bearing=site.bearing*Math.PI/180;
  for(let slot=0;slot<2;slot++) {
    const stop=site.ends[slot],corners=[];
    for(let i=0;i<model.geometry.attributes.position.count;i++) {
      const p=new T.Vector3().fromBufferAttribute(model.geometry.attributes.position,i);
      const d=p.z*Math.cos(bearing)-p.x*Math.sin(bearing);
      if(Math.abs(d-stop)<.005 && (Math.abs(p.y-43.99)<.01 || Math.abs(p.y-38.99)<.01))corners.push(at(model,i));
    }
    assert.ok(corners.length>=4);
    const g=plans[slot],base=slot*bridgeLimits('high').vertices;
    let connections=0,tracks=0;
    for(let j=0;j<g.spans.length;j+=SPAN) {
      for(const k of [g.spans[j+8],g.spans[j+9]-1]) {
        const v=base+(k?g.stations[k*STATION-1]:0);
        const left=at(bridge,v),right=at(bridge,v+1);
        const width=left.distanceTo(right);
        if(width<45) {
          // Tracks terminating inside the western portion of the actual
          // deck have to reach that end plane at road height.
          if(Math.abs(width-4.8)<.01) {
            const p=model.worldToLocal(left.clone().lerp(right,.5));
            const s=p.z*Math.cos(bearing)-p.x*Math.sin(bearing);
            if(Math.abs(s-stop)<.01 && Math.abs(p.y-43.99)<.01) {
              const u=p.x*Math.cos(bearing)+p.z*Math.sin(bearing);
              assert.ok(u> -84 && u< -74);
              tracks++;
            }
          }
          continue;
        }
        // The model also has beam and post vertices at this height.
        // Each of the four deck vertices must hit a matching model vertex.
        if(![left,right,at(bridge,v+2),at(bridge,v+3)].every(q=>corners.some(p=>p.distanceTo(q)<.01)))continue;
        assert.ok(Math.abs(at(bridge,v+2).y-left.y+5)<.01);
        const next=k===g.spans[j+8]?k+1:k-1;
        const n=base+(next?g.stations[next*STATION-1]:0);
        for(let side=0;side<2;side++) {
          const p=model.worldToLocal(at(bridge,n+side));
          assert.ok(Math.abs(p.z*Math.cos(bearing)-p.x*Math.sin(bearing))>Math.abs(stop),
            'the first curve cannot fold back over the model');
        }
        connections++;
      }
    }
    assert.equal(connections,1,'one exact connection at Harbour end '+slot);
    assert.equal(tracks,slot?0:2);
  }
  layer.dispose();existing.dispose();
  assert.equal(group.children.length,0);
}
console.log('PASS Sydney Harbour road and soffit meet both model ends in two transported frames');

import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from 'three';
import { airportRecord } from '../src/maps/world/game-map.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';
import { sample } from './world-airfield-fixtures.mjs';
import { available, directory } from './world-airfield-archive.mjs';

// Endpoints of the surveyed landing axes are not always pavement ends.
// Never infer an extension just from a catalogue length (OMDB 12R).
for (const [id,ident,first,last] of [
  ['SBGR','10L',87,60], ['OMDB','12R',0,0], ['EGLL','09L',0,0],
  ...(available ? [['OMDB','12L',448,297],['SBGR','10R',0,0]] : []),
]) for (const reverse of [false,true]) {
  const record=available ? await directory.get(id) : sample(id);
  const utm=freeGrid(record), {field,airport}=airportRecord(record,utm);
  const r=airport.runways.find(p=>p.ends[0].ident===ident);
  if (reverse) r.ends.reverse();
  const frame=stripFrame(r), {length}=frame, before=structuredClone(r);
  const group=new Group();
  const site=gameAirfield(group,field,[airport],utm,1);
  assert.deepEqual(r,before);
  group.updateMatrixWorld();
  const mesh=group.getObjectByName(id+' '+r.ends.map(e=>e.ident).join('/')).children[1];
  const ink=mesh.getObjectByName('runway-markings');
  assert.equal(mesh.geometry.parameters.height,length);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  const hit=(m,u,s)=>{
    const p=frame.at(u,s);
    ray.ray.origin.set(p.x,site.elevation+30,p.z);
    return ray.intersectObject(m,false).length>0;
  };
  const lamps=group.getObjectByName('apt-lights-'+id);
  const {iPos,iCol}=lamps.geometry.attributes, p=new Vector3();
  for (const [i,extent] of (reverse?[last,first]:[first,last]).entries()) {
    const at=s=>i?length-s:s;
    assert.ok(hit(mesh,1,at(-extent+1)) && !hit(mesh,1,at(-extent-1)),id+' '+ident+' surveyed end '+i);
    assert.equal(hit(ink,6,at(-1)),extent>0,'threshold bar');
    assert.ok(hit(ink,2.5,at(20)) && !hit(ink,0,at(20)));
    if (!extent) continue;
    const n=frame.width<50?4:6;
    const arm=(frame.width-12)/n/2+1.7;
    assert.ok(hit(ink,arm,at(-11.35)),'white forward chevron');
    if (extent>80) assert.ok(hit(ink,0,at(-38)),'arrow shaft');
    let green=0,red=0;
    for (let k=0;k<iPos.count;k++) {
      p.fromBufferAttribute(iPos,k).applyMatrix4(lamps.matrixWorld);
      const s=at(frame.along(p.x,p.z));
      if (Math.abs(frame.across(p.x,p.z))>frame.width/2 || s>2 || s<-extent-1) continue;
      if (iCol.getY(k)>.95 && iCol.getX(k)<.2 && Math.abs(s)<.6) green++;
      if (iCol.getX(k)>.95 && iCol.getY(k)<.1 && Math.abs(s+extent)<1) red++;
      if (s < -1) assert.ok(p.y-site.elevation<.12,'approach bars embedded in the pavement');
    }
    assert.ok(green>=12 && red>=12,'green threshold, red physical end');
  }
  site.dispose();
  console.log('PASS',id,ident,reverse?'reverse':'forward',first,last,'m of confirmed pavement');
}

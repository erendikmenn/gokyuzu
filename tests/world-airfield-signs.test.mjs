import assert from 'node:assert/strict';
import { Group } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { stripFrame } from '../src/maps/world/world-airfield-runway.js';
import { worldAirfieldPlan } from '../src/maps/world/world-airfield-plans.js';
import { sample } from './world-airfield-fixtures.mjs';

// Capture the text actually sent to the SF atlas on a CPU-only canvas.
const create = document.createElement;
document.createElement = () => {
  const canvas = create(), ctx=canvas.getContext();
  canvas.legends=[];
  ctx.fillText = t=>canvas.legends.push(t);
  canvas.getContext = ()=>ctx;
  return canvas;
};
for (const compact of [false,true]) for (const id of ['SBGR','EGLL','LFPG','KJFK']) {
  globalThis.matchMedia=()=>({matches:compact});
  const record=sample(id), utm=freeGrid(record);
  const {field,airport}=airportRecord(record,utm);
  const group=new Group(), night=compact ? 0 : .96;
  const site=gameAirfield(group,field,[airport],utm,night);
  const signs=group.getObjectByName('apt-signs-'+id);
  assert.ok(signs && signs.parent.name==='taxiways');
  const {map,emissiveIntensity,emissiveMap}=signs.material;
  const {legends,width,height}=map.image;
  assert.equal(emissiveMap,map);
  assert.equal(emissiveIntensity,night*.9);
  assert.ok(width===2048 && height<=(compact?128:256));
  const valid=new Set(worldAirfieldPlan(id).taxiRefs.filter(Boolean));
  assert.ok(legends.length>=6 && legends.every(t=>valid.has(t)),'labelled survey lines only');
  const groups=signs.userData.drapeGroups;
  const runway=stripFrame(airport.runways[0]);
  assert.ok(groups.length<= (compact?16:48));
  for (const {ax,az} of groups) {
    const x=ax+site.x, z=az+site.z;
    assert.ok(Math.hypot(x-site.gate.x,z-site.gate.z)>155);
    let gap=Infinity;
    for (const path of site.taxiPaths()) for (let i=1;i<path.length;i++) {
      const a=path[i-1], b=path[i], u=b.x-a.x, v=b.z-a.z;
      const t=Math.min(1,Math.max(0,((x-a.x)*u+(z-a.z)*v)/(u*u+v*v||1)));
      gap=Math.min(gap,Math.hypot(x-a.x-t*u,z-a.z-t*v));
    }
    assert.ok(gap>=16 && gap<=21,'board beside the lane without blocking pavement');
    assert.ok(!runway.contains(x,z,42),'runway and PAPI margin');
  }
  site.update({x:site.x+site.radius+3600,z:site.z});
  assert.ok(!signs.visible);
  site.update(site.gate);
  assert.ok(signs.visible);
  console.log('PASS',id,compact?'compact':'full',groups.length,'SF panels',legends.length,'legends',width+'x'+height);
  site.dispose();
}

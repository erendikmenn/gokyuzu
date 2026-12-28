import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from 'three';
import { airfieldPlans } from '../data/world/airfield-plans.js';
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
  canvas.gates=[];
  ctx.fillText = t=>(ctx.fillStyle==='#111111'?canvas.gates:canvas.legends).push(t);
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
  const {legends,gates,width,height}=map.image;
  assert.equal(emissiveMap,map);
  assert.equal(emissiveIntensity,night*.9);
  assert.ok(width===2048 && height<=(compact?128:256));
  const valid=new Set(worldAirfieldPlan(id).taxiRefs.filter(Boolean));
  assert.ok(legends.length>=6 && legends.every(t=>valid.has(t)),'labelled survey lines only');
  const plan=worldAirfieldPlan(id);
  const refs=plan.gates.map(g=>g[2]);
  assert.ok(gates.length>=2 && gates.every(t=>t && t!==site.gate.id && refs.filter(r=>r===t).length===1),
    'only unambiguous, recorded gate numbers other than the active stand');
  const groups=signs.userData.drapeGroups;
  group.updateMatrixWorld();
  const wall=group.getObjectByName('terminals');
  const runway=stripFrame(airport.runways[0]);
  assert.ok(groups.length<= (compact?16:48));
  for (const [i,{ax,az,g}] of groups.entries()) {
    const x=ax+site.x, z=az+site.z;
    if (g>2) {
      const [u,v]=plan.gates.find(p=>p[2]===gates[i]);
      const [tx,ty]=plan.tile || airfieldPlans[id].tile;
      const lon=(tx+u/4096)*360/16384-180;
      const lat=Math.atan(Math.sinh(Math.PI*(1-(ty+v/4096)/8192)))*180/Math.PI;
      const [mx,n]=utm.fwd(lon,lat);
      assert.ok(Math.hypot(mx-x,-n-z)<=5.2,'a gate number must meet its actual wall');
      const [[geo,start]]=groups[i].ranges;
      const normal=new Vector3().fromBufferAttribute(geo.attributes.normal,start);
      const origin=new Vector3(x,site.elevation+g+.71,z).addScaledVector(normal,.85);
      const ray=new Raycaster(origin,normal.negate(),0,2);
      const [hit]=ray.intersectObject(wall,false);
      assert.ok(hit && Math.abs(hit.distance-.98)<.002,'wall supports the board with no visible gap');
      assert.ok(hit.face.normal.dot(ray.ray.direction)<-.99,'the gate faces out of the terminal');
      continue;
    }
    const [[geo,start,count]]=groups[i].ranges;
    const support=geo.getAttribute('position');
    let low=Infinity,high=-Infinity;
    for (let j=start;j<start+count;j++) {
      low=Math.min(low,support.getY(j));
      high=Math.max(high,support.getY(j));
    }
    assert.ok(low<=-.35 && high>.92,'freestanding panel reaches the terrain');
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
  assert.equal(groups.filter(p=>p.g>2).length,gates.length);
  console.log('PASS',id,compact?'compact':'full',groups.length,'SF panels',gates.length,'gates',legends.length,'loc',width+'x'+height);
  site.dispose();
}

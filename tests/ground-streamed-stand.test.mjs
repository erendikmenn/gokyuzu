// A streamed z14 stand with the measured layout of KLAX 156. Its apron
// ends at 83 m. The transverse lane is 102 m behind the centre and the
// rendered connector is concrete only from 65 m to 94 m.
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { Group, Raycaster, Vector3 } from 'three';
import a350 from '../src/aircraft/a350/spec.js';
import { worldApron } from '../src/ground/world-apron.js';
import { pavement } from '../src/ground/guidance.js';
import { atStand } from '../src/ground/stands.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import './world-airfield-fixtures.mjs';

const sample={id:'KLAX',lat:33.942501,lon:-118.407997,runways:[{
  aIdent:'6R',a:{lat:33.94682,lon:-118.434693},bIdent:'24L',b:{lat:33.95047,lon:-118.399063},
  geometry:'precise',lengthM:3309.823,surface:'CON',widthM:45.72}]};
for(const origin of [sample,{lat:37.62,lon:-122.38}]){
  const grid=freeGrid(origin);
  const {field,airport}=airportRecord(sample,grid);
  const object=new Group(),site=gameAirfield(object,field,[airport],grid);
  const {gate}=site,centre={...gate,h:gate.headingDeg};
  assert.equal(gate.id,'156');
  assert.ok(site.needsTiles);
  const point=(x,z)=>atStand(centre,-z,x);
  const rect=(x,z,u,v)=>[point(x,z),point(u,z),point(u,v),point(x,v)];
  const edge=[point(-55,-41),point(55,-41),point(55,76),point(-55,91)];
  const lane=[point(-300,103),point(300,101)];
  const chart=(lane,poly=[edge])=>{
    const paths=[lane];
    paths.aprons=[poly];
    return paths;
  };
  const load=async(g,rings)=>{
    const degrees=points=>points.flatMap(p=>{
      const {lon,lat}=grid.inv(p.x,-p.z);
      return [Math.round(lon*1e7),Math.round(lat*1e7)];
    });
    const bytes=gzipSync(JSON.stringify({v:1,id:'KLAX',lines:[degrees(lane)],aprons:[rings.map(degrees)]}));
    globalThis.irtifaTaxi=async()=>bytes;
    try{await g.prepareTaxi();}finally{delete globalThis.irtifaTaxi;}
    assert.equal(g.chartPaths().aprons[0].length,rings.length);
  };
  await load(gate,[edge]);
  let current=gate.chartPaths();
  // Use the same projected points in the streamed renderer and chart.
  const surface=worldApron({...site,gate:{...gate,chartPaths:()=>current}},airport,object,a350);
  const support=(x,z)=>pavement(surface,gate,260)(point(x,z));
  assert.ok(support(0,86),'the surveyed link exists before the view loads its tile');
  const tile=({x,z})=>{
    const {lon,lat}=grid.inv(x,-z);
    return [(lon+180)*16384/360,8192*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)];
  };
  const [x,y]=tile(gate).map(Math.floor),t={x,y,key:x+'-'+y,slot:0};
  const coords=path=>path.flatMap(p=>{
    const [u,v]=tile(p);
    return [Math.round((u-x)*4096),Math.round((v-y)*4096)];
  });
  site.update(gate);
  const initial=object.getObjectByName('gate-apron');
  assert.ok(initial,'the complete chart supports the visible lead before any tile');
  site.install(t,{tile:[x,y],taxi:[coords(lane)],apron:[[coords(edge)]]});
  site.update(gate);
  object.updateMatrixWorld();
  const slab=object.getObjectByName('gate-apron');
  assert.ok(slab);
  assert.equal(slab,initial);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  const concrete=(x,z)=>{
    const p=point(x,z);
    ray.ray.origin.set(p.x,site.elevation+100,p.z);
    return ray.intersectObject(slab,false).some(h=>slab.geometry.attributes.detail.getZ(h.face.a)<3.5);
  };
  for(const x of [-12.9,-5.3,0,5.3,12.9])for(const z of [65.1,85.6,87,93.9]){
    assert.ok(concrete(x,z) && support(x,z),'the wheel surface must match the rendered strip');
  }
  assert.ok(!concrete(0,96),'paint beyond the end is not concrete');
  assert.ok(!concrete(14,86) && !support(14,86),'no wider pad beside the link');
  site.install(t,null);
  site.update(gate);
  assert.equal(object.getObjectByName('gate-apron'),initial,'tile eviction keeps the physical surface');
  assert.ok(support(0,86),'tile eviction cannot change the taxi chart');
  current=chart([...lane].reverse());
  assert.ok(support(0,86));
  for(const gap of [rect(-6,70,6,78),rect(4,76,5,81),rect(-2,72,3,73)]){
    current=chart(lane,[edge,gap.reverse()]);
    assert.ok(!support(0,86),'a narrow or offset real hole prevents the extension');
  }
  // E20 and C15B: the original apron can end before the 65 m seam.
  // Only the already installed underlay can carry the first section.
  const early=rect(-56,-41,56,44);
  current=chart(lane,[early]);
  assert.ok(support(0,53) && support(0,86));
  assert.ok(!support(14,53),'do not borrow the whole service rectangle');
  const absent=worldApron({...site,gate:surface.gate},airport,null,a350);
  assert.ok(!pavement(absent,gate,260)(point(0,53)),'no mounted concrete');
  current=chart([point(16,62),point(180,72)],[early]);
  assert.ok(!support(0,53),'a lane that misses the axis cannot justify the underlay');
  current=chart(Object.assign([...lane],{apronExit:true}),[early]);
  assert.ok(!support(0,53),'no generated route may open the early lead');
  const nearLane=[point(-110,56),point(180,57)];
  current=chart(nearLane,[rect(-56,-41,56,31)]);
  assert.ok(support(0,37),'the measured lane meets the permanent underlay');
  current=chart(lane,[early,rect(-4,40,6,43).reverse()]);
  assert.ok(!support(0,42) && !support(0,53),'a real inner hole prevents the link');
  current=chart(lane,[rect(-56,-41,56,58),rect(-6,40,6,54).reverse()]);
  assert.ok(!support(0,49) && !support(0,86),'keep the full 14 m obstruction in the near apron');
  // EDDM 302A: a gentle vertex on the surveyed edge is not a gap.
  const bent=[point(-52,-15),point(20,-15),point(20,47),point(-2,51.4),point(-52,51.5)];
  current=chart(lane,[bent]);
  assert.ok(support(0,63) && support(0,86),'one continuous edge across the installed spine');
  current=chart(lane,[[...bent.slice(0,3),point(1,48),point(0,46),point(-1,48),...bent.slice(-2)]]);
  assert.ok(!support(0,63),'an inward notch is not a straight exterior');
  // KPSP and ELLX: two separate aprons meet the same mounted concrete.
  // An entry into a second polygon is only valid *inside* that concrete.
  const apron1=rect(-56,-41,56,20),apron2=rect(-40,28,54,90);
  const relay=(lane,entrance=[apron2])=>{
    const set=[lane];
    set.aprons=[[apron1],entrance,[rect(-21,-34,20,20.1)]];
    return set;
  };
  current=relay(nearLane);
  assert.ok(support(0,24) && support(12,24),'the spine meets both measured aprons');
  assert.ok(!support(14,24),'only the spine bears wheels on this crossing');
  current=relay(lane);
  assert.ok(!support(0,24),'a remote lane cannot borrow both aprons');
  current=relay(nearLane,[apron2,rect(3,34,5,45).reverse()]);
  assert.ok(!support(0,24),'never disregard a hole in the far apron');
  current=relay(nearLane,[rect(-9,28,54,90)]);
  assert.ok(!support(0,24),'a partial edge proves no full-width crossing');
  current=relay(nearLane,[rect(-40,20.100002,54,90)]);
  assert.equal(surface.ground.children.filter(c=>c.name==='apt-apron').length,1,
    'a shared edge within rounding tolerance needs no bearing strip');
  current=chart(lane,[bent.map(p=>({...p,z:p.z+31*Math.cos(gate.heading),x:p.x-31*Math.sin(gate.heading)}))]);
  assert.ok(!support(0,86),'do not straighten upper edges outside the installed spine');
  const notch=[...edge.slice(0,3),point(5,82),point(5,69),point(3,69),point(3,83),edge.at(-1)];
  current=chart(lane,[notch]);
  assert.ok(!support(0,86),'the outer edge folds back');
  current=chart([point(-300,108),point(300,108)]);
  assert.ok(!support(0,86),'a lane beyond the 94 m slab plus its own half-width');
  current=chart([point(1,102),point(300,102)]);
  assert.ok(!support(0,86),'the surveyed segment must cross the axis');
  current=chart(Object.assign([...lane],{apronExit:true}));
  assert.ok(!support(0,86),'a derived line cannot authorize its own support');
  current=chart(lane);
  const strip=airport.runways[0];
  const width=strip.width;
  strip.width=4000;
  assert.ok(!support(0,86),'no slab within runway protection');
  strip.width=width;
  current=chart(lane);
  assert.ok(support(0,86));
  surface.gate.openTaxi=()=>[];
  assert.ok(!support(0,86),'occupancy can remove the measured lane');
  site.dispose();
  assert.equal(slab.parent,null);
  // The renderer used to build a solid connector from a centreline
  // alone, even if the immutable chart explicitly cut through the slab.
  const root=new Group(),other=gameAirfield(root,field,[airport],grid);
  const hole=rect(-6,70,6,78).reverse();
  const rings=[edge,hole];
  other.install(t,{tile:[x,y],taxi:[coords(lane)],apron:[[coords(edge)]]});
  other.update(other.gate);
  assert.equal(!!root.getObjectByName('gate-apron'),false,'a local tile alone cannot prove a lead-in');
  await load(other.gate,rings);
  other.update(other.gate);
  const blocked=worldApron(other,airport,root,a350);
  assert.ok(!pavement(blocked,other.gate,260)(point(0,86)));
  assert.equal(!!root.getObjectByName('gate-apron'),false,'no drawn connector above a chart hole');
  other.dispose();

  // These parallel revisions are close enough to share one runway
  // mesh. Both still restrict concrete and taxi clearances.
  const parallel=x=>({...airport.runways[0],width:46,length:2000,
    ends:[{...point(-1000,79.5+x),ident:'01',headingTrue:gate.headingDeg+90},
          {...point(1000,79.5+x),ident:'19',headingTrue:gate.headingDeg+270}]});
  for(const offsets of [[90],[90,85],[85,90]]){
    const copy={...airport,runways:[...airport.runways,...offsets.map(parallel)]};
    const scene=new Group(),entry=gameAirfield(scene,field,[copy],grid);
    assert.equal(entry.gate.id,'156');
    await load(entry.gate,[edge]);
    entry.update(entry.gate);
    const apt=worldApron(entry,copy,scene,a350);
    const clear=offsets.length===1;
    assert.equal(pavement(apt,entry.gate,260)(point(0,86)),clear,'protect every surveyed strip');
    assert.equal(!!scene.getObjectByName('gate-apron'),clear,'draw no slab under the second runway allowance');
    entry.dispose();
  }
}
console.log('PASS streamed stand renders the surveyed concrete and excludes holes, paint and blocked lanes');

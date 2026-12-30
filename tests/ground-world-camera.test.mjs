// Probe physical walls, not just the terrain collision raster. The first
// service camera frame can precede the bridge-ready flag by several seconds.
// Optional full sweep: node tests/ground-world-camera.test.mjs --map=.../map.json
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {Mesh, MeshBasicMaterial, DoubleSide, Raycaster, PerspectiveCamera, Vector3} from 'three';
import {createWorldAirports} from '../src/maps/world-airports/index.js';
import {coverPlan} from '../src/maps/world/cover.js';
import {gatePositions} from '../data/world/airfield-gates.js';
import {atStand, createStandAllocator} from '../src/ground/stands.js';
import {worldApron} from '../src/ground/world-apron.js';
import {serviceCamera} from '../src/ground/ramp-view.js';
import {serviceLayout, serviceRoads, station} from '../src/ground/ramp-traffic.js';
import jet from '../src/aircraft/a350/spec.js';
import neo from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';
import {groundField, groundPage} from './ground-game.mjs';

const baseURL=new URL('../.cache/world-airports/',import.meta.url);
const map=process.argv.find(k=>k.startsWith('--map='))?.slice(6);
const source=map && await (await import('../tools/qa/stand-source.mjs')).standSource({map});
const db=createWorldAirports({baseURL,loadJSON:async url=>JSON.parse(readFileSync(new URL(url)))});
const native=['LTFM','KSFO','LTFJ','LTBA','KOAK'];
const codes=source ? Object.keys(gatePositions).filter(id=>!native.includes(id)) :
  existsSync(new URL('manifest.json',baseURL)) ? ['KJFK','LFPG','YSSY','EHAM'] : [];
const rig={mode:'chase'},material=new MeshBasicMaterial({side:DoubleSide});
const origin=new Vector3(),direction=new Vector3(),ray=new Raycaster();
let views=0,rays=0;
const fallback=[];
groundPage();
for(const icao of codes) {
  const record=source ? await source.record(icao) : await db.get(icao);
  const {world,field,airport,gate}=groundField(icao,record);
  const root=world.terrain.object;
  if(icao==='KJFK')assert.ok(gate.mapped && gate.id==='B47');
  if(gate.mapped)assert.equal(gate.id,gatePositions[icao][0]);
  else fallback.push(icao); // Also check the remote stand at short, constrained aprons.
  for(const mounted of source && field.needsTiles?[false,true]:[false]){
    if(mounted){
      const [,,lon,lat]=gatePositions[icao];
      for(const tile of coverPlan({lon,lat},5))field.install(tile,source.planAt(tile.x,tile.y));
    }
    field.update(gate);
    root.updateMatrixWorld(true);
    const walls=[];
    root.traverseVisible(o=>{
      if(!o.isMesh || !['terminals','terminal-frame'].includes(o.name))return;
      const wall=new Mesh(o.geometry,material);
      wall.matrixWorld.copy(o.matrixWorld);
      walls.push(wall);
    });
    if(icao==='KJFK')assert.ok(walls.length,'B47 requires its real concourse');
    for(const spec of [jet,neo,boeing]){
      const {id}=spec,apt=worldApron(field,airport,root,spec);
      const stop=createStandAllocator(apt.meta).reserve(spec);
      const t={phase:'connect',icao,stop,guide:{p:stop},access:'moving'};
      const director=serviceCamera(world,id,{watching(){}});
      const {tug,tanker}=serviceRoads(stop,id).bays;
      const level=world.getGroundHeight(stop.x,stop.z);
      const actors={bridge:apt.cab};
      director.toggle();
      for(const aspect of [1360/768,4/3,16/10,21/9,390/844,430/840,320/568,844/390]){
        const camera=new PerspectiveCamera(57,aspect,.5,6000);
        const label=[icao,stop.ref,id,aspect.toFixed(3)].join(' ');
        function clear(point,y,frame=false) {
          direction.set(point.x,level+y,point.z);
          if(frame){
            const q=direction.clone().project(camera);
            assert.ok(q.x>-.52 && q.x<.82 && q.y>-.9 && q.y<.75 && Math.abs(q.z)<1,label+' cropped truck');
          }
          ray.far=direction.sub(camera.position).length()-.08;
          ray.set(camera.position,direction.normalize());
          assert.ok(!ray.intersectObjects(walls,false).length,label+' terminal blocks '+t.phase);
          rays++;
        }
        t.phase='connect';
        assert.ok(director.film(rig,camera,t,actors));
        origin.copy(camera.position);
        clear(stop,2);
        for(const [bay,length,width] of [[tanker,4.75,1.3],[tug,3.2,1.5]]){
          for(const d of [-length,length])for(const r of [-width,width]){
            const point=station(bay,d,r);
            clear(point,0,true);
            clear(point,1.22);
          }
        }
        director.film(rig,camera,t,actors);
        assert.deepEqual(camera.position,origin,label+' jumped on second frame');
        views++;
        t.phase='docking';
        for(const dock of [0,.35,.85,1]){
          t.dock=dock;
          director.film(rig,camera,t,actors);
          const [d,r,h]=serviceLayout(id).door;
          clear(atStand(stop,d,r),h);
        }
        if(aspect<1){
          for(const [phase,key] of [['refuel','fuel'],['loading','hold']]){
            t.phase=phase;
            t.tanker=1;
            director.film(rig,camera,t,actors);
            const [d,r,h]=serviceLayout(id)[key];
            clear(atStand(stop,d,r),h);
          }
          t.phase='push';
          t.tug=1;
          director.film(rig,camera,t,actors);
          clear(atStand(stop,1.6,0),.43);
        }
      }
      director.end();
    }
  }
  field.dispose();
}
material.dispose();
if(fallback.length)console.log('Provisional stand cameras',fallback.join(', '));
console.log(views?'PASS':'SKIP',codes.length,'World fields',views,'opening frames',rays,'terminal visibility rays');

// Use native surveys in their own CRSs, independently of the worldwide
// directory. The aim is to check the transported coordinates of every
// already aligned end, gate stop and airport reference on return.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Group } from 'three';
import './world-airfield-fixtures.mjs';
import { release } from './world-airfield-resources.mjs';
import { regionCatalog, primaryRegion } from '../src/maps/world/region-grid.js';
import { gatePositions } from '../data/world/airfield-gates.js';
import { worldAnchor, airportRecord } from '../src/maps/world/game-map.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { freeDeparture } from '../src/maps/world/free-airfield.js';
import { runwayEnds, approachGeometry } from '../src/flight/fixedwing-autopilot.js';
import { distanceM } from '../src/maps/world-airports/geo.js';

const regions=regionCatalog({loadJSON:async path=>JSON.parse(await readFile(path,'utf8'))});
let stops=0, ends=0, count=0, max=0;
for(const region of ['ist','sf','tr']){
  const {runways:survey,grid}=await regions.read(region);
  for(const apt of survey.airports){
    const id=apt.icao;
    if(region==='tr' && primaryRegion(id))continue;
    const source=await regions.align({id,...grid.point(apt.center.x,apt.center.z),runways:[]});
    assert.equal(source.regional,region,id);
    const map={...worldAnchor(source),projectField:airportRecord};
    const {utm,runways}=map, fields=[], scene=new Group();
    const guidance=runwayEnds(runways).slice(), [anchor]=runways.airports;
    assert.ok(guidance.length,id);
    const controller=freeDeparture({map,runways,fields,
      mount(field){
        const group=new Group();
        scene.add(group);
        return {group,value:gameAirfield(group,{...field,relocatable:true},runways.airports,utm)};
      },
      remove({group,value}){release(value,group);},changed(){},
    });
    function near(p,q){
      const error=distanceM(utm.inv(p.x,-p.z),q);
      max=Math.max(max,error);
      assert.ok(error<.001,id+' '+error+' m');
    }
    let firstStop;
    function check(){
      assert.equal(fields.length,1,id);
      assert.equal(scene.children.length,1,id);
      const [site]=fields;
      near(anchor.center,source);
      const marker=scene.getObjectByName('regional-guidance-'+id);
      assert.ok(marker,id);
      assert.ok(Math.hypot(marker.position.x-site.gate.x,marker.position.z-site.gate.z)<.001,id);
      const stop=gatePositions[id];
      firstStop??={id:site.gate.id,mapped:site.gate.mapped};
      assert.equal(site.gate.mapped,firstStop.mapped,id);
      assert.equal(site.gate.id,firstStop.id,id);
      if(stop && site.gate.mapped){
        near(site.gate.stop,{lon:stop[2],lat:stop[3]});
        stops++;
      }
      for(const [i,ref] of guidance.entries()){
        assert.equal(runwayEnds(runways)[i],ref);
        const r=apt.runways.find(r=>r.ends.some(e=>e.ident===ref.ident));
        const raw=r.ends.find(e=>e.ident===ref.ident);
        near({x:ref.px,z:ref.pz},grid.point(raw.x,raw.z));
        const at=approachGeometry(ref,ref.x-3100*ref.dx,ref.z-3100*ref.dz);
        assert.ok(Math.abs(at.lateral)<.001,id);
        ends++;
      }
      const runway=anchor.runways[0];
      const name=id+' '+runway.id;
      assert.equal(scene.getObjectByName(name),undefined,id+' cannot draw the native strip twice');
      if(id==='KSFO'||id==='LTFM'){
        // During a cold return the same strip may be needed temporarily.
        site.approach.show(100);
        assert.ok(scene.getObjectByName(name),id+' '+name);
      }
    }
    const p={x:0,z:0};
    function move(dx,dz){
      p.x+=dx;p.z+=dz;
      utm.follow(p,fields.some(f=>Math.hypot(f.x-p.x,f.z-p.z)<46000));
      controller.prepare(p);
    }
    move(0,0);check();
    for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
      for(let i=0;i<12;i++)move(100000*dx,100000*dz);
    }
    assert.ok(utm.revision>=14);
    check();
    utm.resetOrigin();move(0,0);check();
    release(fields[0],scene.children[0]);
    controller.dispose();
    assert.equal(scene.children.length,0);
    count++;
  }
}
assert.ok(count>80 && ends>500 && stops>3);
console.log('PASS native free returns',{count,ends,stops,max});


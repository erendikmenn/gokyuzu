import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { Group, Raycaster, Vector3 } from 'three';
import { airportGeometry } from '../src/maps/world/airport-geometry.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { cityGeometry } from '../src/maps/world/city-geometry.js';
import { gameCity } from '../src/maps/world/game-city.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { available, directory, tiles } from './world-airfield-archive.mjs';
import { release } from './world-airfield-resources.mjs';
import './world-airfield-fixtures.mjs';

function check(tile,plan,airport,utm,blocks) {
  const root=new Group(), site=gameAirfield(root,{icao:airport.icao},[airport],utm,.85);
  const city=blocks && gameCity(root,utm,()=>site.elevation,(x,z)=>site.excludes(x,z),true,{});
  const gate=structuredClone(site.gate), key='aeroways-'+tile.key;
  const point=(u,v)=>{
    const lon=(tile.x+u/4096)*360/16384-180;
    const lat=Math.atan(Math.sinh(Math.PI*(1-(tile.y+v/4096)/8192)))*180/Math.PI;
    const [x,n]=utm.fwd(lon,lat);
    return new Vector3(x,site.elevation,-n);
  };
  const [a,b,c,d]=Object.values(plan.spans)[0];
  const centre=point(a,b), along=point(c,d).sub(centre).normalize();
  const across=new Vector3(-along.z,0,along.x);
  let baseline;
  for (const enabled of [false,true]) {
    site.install(tile,enabled?plan:{...plan,spans:undefined},blocks);
    if (enabled) city?.install(tile,blocks);
    site.update(site.gate);
    root.updateMatrixWorld();
    const hall=root.getObjectByName(key).getObjectByName('terminals');
    const obstacles=[hall];
    if (enabled && city) obstacles.push(root.getObjectByName('world-city-'+tile.key));
    const crossed=(u,y)=>{
      const from=centre.clone().addScaledVector(across,u).addScaledVector(along,-40);
      from.y+=y;
      return new Raycaster(from,along,0,80).intersectObjects(obstacles,false).length;
    };
    assert.deepEqual(site.gate,gate);
    if (!enabled) {
      assert.ok(crossed(0,3)>0,'original shell crosses the route');
      baseline=site.taxiPaths();
      continue;
    }
    assert.deepEqual(site.taxiPaths(),baseline);
    for (let u=-38;u<=38;u+=2) for (const y of [.3,3,7,14,18,20]) {
      assert.equal(crossed(u,y),0,'no wall in a widebody sweep at '+[u,y]);
    }
    for (const offset of [-67,67]) assert.ok(crossed(offset,3)>0,'retain both ends of the building');
    const hits=new Raycaster(centre,new Vector3(0,1,0)).intersectObject(hall,false);
    assert.ok(hits.length>=2 && hits[0].distance>=20,'closed deck above the tail');
    assert.ok(Math.abs(hits.at(-1).distance-26)<.01,'original roof retained');
    console.log('PASS',airport.icao,'through lane, side supports, deck and measured roof',hits[0].distance.toFixed(1));
  }
  city?.dispose();
  release(site,root);
}

const test={x:8192,y:8192,key:'8192-8192',slot:12};
const plan={tile:[8192,8192],taxi:[[300,1900,3200,1900]],taxiRefs:['B7'],apron:[],
  buildings:[[26,[1680,1680,1720,1680,1720,2150,1680,2150]]],spans:{0:[1700,1900,3200,1900]}};
const airport={icao:'CROSS',runways:[{width:45,ends:[{ident:'09',x:-500,z:400},{ident:'27',x:2500,z:400}]}]};
check(test,plan,airport,freeGrid({lon:0,lat:0}));
if (available) {
  const record=await directory.get('VHHH'), utm=freeGrid(record);
  const tile=[...tiles(record)].find(t=>t.key==='13377-7149');
  for (const size of [512,768]) {
    const bytes=gunzipSync(tile.bytes),job={...tile,size,night:true};
    const plan=airportGeometry(bytes,job), city=cityGeometry(bytes,job);
    assert.ok(city?.pos.length);
    assert.equal(Object.keys(plan.spans).length,1);
    assert.ok(plan.taxiRefs.includes('B7'));
    check(tile,plan,airportRecord(record,utm).airport,utm,city);
  }
}

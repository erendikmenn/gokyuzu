import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { gatePositions } from '../data/world/airfield-gates.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { localFrame } from '../src/maps/world/geo.js';
import { arrivalCab } from '../src/ground/stands.js';
import { worldApron } from '../src/ground/world-apron.js';
import {towOptions} from '../src/ground/tow-path.js';
import {clearTowPath} from '../src/ground/guidance.js';
import spec from '../src/aircraft/a350/spec.js';

globalThis.document = { createElement: () => ({ getContext: () => ({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
}) }) };
const read=path=>JSON.parse(readFileSync(path));
function load(icao,regional) {
  const [, ,lon,lat,bx,by]=gatePositions[icao];
  const frame=localFrame({lon,lat}), x=9000000, z=-4100000;
  const utm={ fwd(lon,lat) {
    const p=frame.toLocal({lon,lat});
    return [x+p.x,-z-p.z];
  }};
  const object=new Group(), airport={icao,elevation:75,runways:[{width:45,ends:[
    {x:x-600,z:z-1400,ident:'18'},{x:x-600,z:z+1400,ident:'36'},
  ]}]};
  const site=gameAirfield(object,{id:icao,regional},[airport],utm);
  const apt=worldApron(site,airport,object,spec);
  const gate=site.gate, stand=object.getObjectByName('world-gate-'+icao);
  const tx=Math.floor((lon+180)*16384/360), ty=Math.floor(8192*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI));
  const tile={ slot:1, key:tx+'-'+ty, x:tx, y:ty };
  const toGlobal = p => frame.toGlobal(new Vector3(p.x-x,0,p.z-z));
  return { site, apt, gate, object, stand, tile, utm, toGlobal, lon, lat, bx, by };
}

const jfk=load('KJFK');
const opts=towOptions({...jfk.gate.stop,h:jfk.gate.headingDeg,nose:25.91},spec,jfk.apt.taxiPaths());
const world={hitTest:()=>null,isWater:()=>false,getGroundHeight:()=>0};
const route=opts.find(o=>clearTowPath(jfk.apt,world,spec,o));
assert.equal(route?.kind,'link');
assert.ok(Math.abs(route.exit.h-jfk.gate.headingDeg)>60);
console.log('PASS B47 apron link',route.length.toFixed(1),route.exit.h.toFixed(2));
const head=jfk.object.getObjectByName('gate-fixed-bridge');
assert.ok(head.isInstancedMesh && head.count<100);
assert.equal(jfk.apt.cab.floor,3.8);
const pos=head.localToWorld(new Vector3());
assert.ok(Math.hypot(pos.x-jfk.apt.cab.x,pos.z-jfk.apt.cab.z)<.001);
for (const metres of [0, 185, 425]) {
  jfk.site.update({x:jfk.gate.x+metres,z:jfk.gate.z});
  assert.ok(head.visible && jfk.apt.cab.active());
}
const old=jfk.apt.cab;
jfk.site.dispose();
assert.ok(!old.active() && !head.parent);
assert.equal(jfk.apt.cab,null);
console.log('PASS B47 fixed head, physical reach, persistence at taxi distance and release');

// The apron is available before the city mesh. A contact identifier alone
// must never keep an unsupported sleeve in the air after a slot change.
const {site,apt,gate,stand,tile,object}=load('EGLL');
const previous=apt.cab;
assert.ok(previous.active());
const plan={tile:[tile.x,tile.y],taxi:[],apron:[]};
site.install(tile,plan);
site.update(gate);
assert.equal(apt.cab,null);
assert.ok(!previous.active() && !stand.getObjectByName('gate-fixed-bridge'));
function terminal(height, depth, width) {
  const hall=new Mesh(new BoxGeometry(width,height,10),new MeshStandardMaterial({side:DoubleSide}));
  hall.position.copy(stand.localToWorld(new Vector3(-17,height/2,-depth)));
  hall.rotation.y=-gate.heading;
  hall.name='world-city-'+tile.key;
  object.add(hall);
  site.install(tile,plan);
  site.update(gate);
  return hall;
}
for (const dims of [[4,56,15],[18,56,2],[18,103,20]]) {
  const unsuitable=terminal(...dims);
  assert.equal(apt.cab,null);
  unsuitable.removeFromParent();
}
const hall=terminal(18,57,35), connected=apt.cab;
assert.ok(connected.active());
hall.visible=false;
site.update(gate);
assert.equal(apt.cab,null);
assert.ok(!stand.getObjectByName('gate-fixed-bridge').visible);
hall.visible=true;
site.update(gate);
assert.ok(apt.cab);
hall.removeFromParent();
assert.ok(!connected.active());
// A large city tile keeps its later buildings in child meshes. Its rooftop
// equipment is a child too, and no wall.
for(const [name,held] of [['world-city-part',true],['world-roof',false]]) {
  const root=new Mesh(new BoxGeometry(1,1,1),new MeshStandardMaterial()),wall=terminal(18,57,35);
  wall.removeFromParent();
  root.name=wall.name;wall.name=name;
  root.add(wall);object.add(root);
  site.install(tile,null);site.install(tile,plan);
  site.update(gate);
  assert.equal(!!apt.cab?.active(),held,name);
  root.visible=false;site.update(gate);
  assert.equal(apt.cab,null);
  root.removeFromParent();
}
// The rays can also meet the wall partly in the tile and partly in a part.
{
  const wall=terminal(18,57,35),root=new Mesh(wall.geometry,wall.material),floorCut=3.8+1.4;
  wall.removeFromParent();
  root.name=wall.name;root.position.copy(wall.position);root.rotation.copy(wall.rotation);
  const part=new Mesh(new BoxGeometry(35,16.5,10),root.material);
  part.name='world-city-part';
  root.geometry=new BoxGeometry(35,floorCut,10);root.geometry.translate(0,floorCut/2-9,0);
  part.position.y=floorCut-9+8.25;
  root.add(part);object.add(root);
  site.install(tile,null);site.install(tile,plan);
  site.update(gate);
  assert.ok(apt.cab?.active(),'one wall in two meshes');
  root.removeFromParent();
}
site.install(tile,null);
site.update(gate);
assert.ok(apt.cab.active());
assert.equal(stand.children.filter(m=>m.name==='gate-fixed-bridge').length,1);
assert.equal(load('LFPO').apt.cab,null);
console.log('PASS slot changes, no terminal, inadequate wall, culling, replacement and open parking');

// TBIT-type concourse. A distant side wing crosses the tug envelope.
// The centre of the facade facing the bridge remains uncut in case one.
{
  const {site, apt, gate, stand, tile, toGlobal} = load('KLAX');
  function install(depth, shed=false) {
    const wall = [[-35,depth],[2,depth],[2,35],[14,35],[14,80],[-35,80]].flatMap(([u,d]) => {
      const pos = stand.localToWorld(new Vector3(u,0,-d));
      const {lon,lat} = toGlobal(pos);
      return [((lon+180)*16384/360-tile.x)*4096,
        (8192*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)-tile.y)*4096];
    });
    site.install(tile,{tile:[tile.x,tile.y],taxi:[],apron:[],buildings:[[20,wall]],ribbed:shed?[0]:[]});
    site.update(gate);
  }
  install(45.4);
  assert.ok(apt.cab?.active(),'a cut away from the bridge preserved the surveyed facade');
  install(43);
  assert.equal(apt.cab,null,'a synthetic edge from service clearance must not anchor the bridge');
  install(45.4,true);
  assert.equal(apt.cab,null,'an uncut shed wall cannot support a passenger bridge');
  site.dispose();
}

for (const [id,icao] of [['ist','LTFM'],['sf','KSFO']]) {
  if (!hasAirportMesh(icao)) continue;
  const {site,apt,gate,object,utm,lon,lat,bx,by}=load(icao,id);
  const meta=read('assets/'+id+'/airports/'+icao.toLowerCase()+'.json');
  const grid=regionalGrid(read('data/'+id+'/region.json'));
  const stop=grid.position({lon,lat}), back=grid.position({lon:bx,lat:by});
  const h=Math.atan2(stop.x-back.x,back.z-stop.z)*180/Math.PI;
  const cab=arrivalCab(meta,{...stop,h});
  assert.equal(apt.cab,null);
  assert.equal(object.getObjectByName('gate-fixed-bridge'),undefined);
  if (icao==='KSFO') {
    const ll=grid.point(cab.x,cab.z), [x,n]=utm.fwd(ll.lon,ll.lat);
    gate.regionalCab={x,z:-n};
    const active=apt.cab;
    assert.equal(apt.cab,active,'keep the same cab through adjacent ramp frames');
    assert.ok(active?.active() && active.floor===3.8);
    gate.regionalCab=null;
    assert.ok(!active.active());
  } else {
    assert.equal(cab,null);
    gate.regionalCab={x:gate.x+220,z:gate.z};
    assert.equal(apt.cab,null);
  }
  site.dispose();
}
console.log('PASS native A7 late physical cab, D16 open parking and no duplicate mesh');

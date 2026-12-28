// Mirror game-terrain: fixed fields share one root; vicinity mounts its
// unparented group only after gameAirfield has returned.
import assert from 'node:assert/strict';
import { Group } from 'three';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { airportRecord } from '../src/maps/world/game-map.js';
import { freeGrid } from '../src/maps/world/free-grid.js';
import { available, directory } from './world-airfield-archive.mjs';
import './world-airfield-fixtures.mjs';

const line = x=>({surface:'ASP',width:45,ends:[
  {x,z:-1040,ident:'18'},{x,z:1040,ident:'36'},
]});
const first={icao:'A',elevation:52,runways:[line(250)]};
const repeated={icao:'B',elevation:50,runways:[{...line(250),ends:line(250).ends.reverse()}]};
const nearby={icao:'C',elevation:50,runways:[line(250),line(-820)]};
function mount(root,airport,streamed) {
  const group=streamed?new Group():root;
  const f=gameAirfield(group,{id:airport.icao,streamed},[airport],null,1);
  if(streamed) root.add(group);
  f.update(f.gate);
  return {f,group};
}
function count(root) {
  let surfaces=0, lights=0;
  root.traverseVisible(m=>{
    if(m.material?.name==='world-strip-course') surfaces++;
    if(m.material?.name==='apt-lights') lights+=m.geometry.instanceCount;
  });
  return [surfaces,lights];
}
const root=new Group(), route=mount(root,first,false);
const [n,lamps]=count(root);
assert.equal(n,1);
const duplicate=mount(root,repeated,true);
assert.deepEqual(count(root),[1,lamps],'an alias cannot add a second runway or light row');
const extra=mount(root,nearby,true);
const control=mount(new Group(),{...nearby,runways:[line(-820)]},true);
assert.deepEqual(count(root),[2,lamps+count(control.group)[1]],'keep the neighbouring unique runway');
const gate=structuredClone(extra.f.gate);
duplicate.f.dispose();
duplicate.group.removeFromParent();
extra.f.update(extra.f.gate);
assert.equal(count(root)[0],2);
assert.deepEqual(extra.f.gate,gate);
const independent=mount(new Group(),repeated,false);
assert.equal(count(independent.group)[0],1,'another scene has independent ownership');
for (const {f} of [extra,control,independent,route]) f.dispose();

const vicinity=new Group(), old=mount(vicinity,first,true), current=mount(vicinity,repeated,true);
assert.equal(count(vicinity)[0],1);
const keep=current.f.gate;
old.f.dispose();
old.group.removeFromParent();
current.f.update(keep);
assert.equal(count(vicinity)[0],1,'restore the previously hidden field when its owner leaves');
assert.equal(current.f.gate,keep);
current.f.dispose();
console.log('PASS one visible strip per scene across vicinity mount, shared threshold, eviction and independent views');

// Two independent catalogues of one paved strip can differ in length,
// bearing and assigned width. Require the same reciprocal identifiers.
const field=new Group(), fixed=mount(field,first,false);
const other={...line(250),width:35,ends:[
  {x:237,z:1115,ident:'36'}, {x:264,z:-1113,ident:'18'},
]};
for (const [r,expected] of [
  [other,1], [{...other,surface:'TURF'},2],
  [{...other,ends:other.ends.map(p=>({...p,ident:p.ident+'L'}))},2],
  [line(277),2], [line(319),2],
  [{...other,ends:other.ends.map(p=>({...p,z:p.z*1.14}))},2],
]) {
  const {group,f}=mount(field,{...repeated,runways:[r]},true);
  assert.equal(count(field)[0]+softCount(field),expected,'survey alias vs distinct strip '+JSON.stringify(r));
  f.dispose();
  group.removeFromParent();
}
fixed.f.dispose();
console.log('PASS shifted thresholds, counter-surveys, separate parallel and grass strip');

if (available) {
  for (const [id,alias,expected] of [['K1M2','MS10',1],['12NC','NC54',3],['NC54','12NC',3],
    ['FL34','KZ01',1],['KZ01','FL34',1]]) {
    const start=await directory.get(id), utm=freeGrid(start);
    const a=airportRecord(start,utm), b=airportRecord(await directory.get(alias),utm);
    const root=new Group(), group=new Group();
    const owner=gameAirfield(root,a.field,[a.airport],utm,.2);
    const neighbour=gameAirfield(group,{...b.field,streamed:true},[b.airport],utm,.2);
    root.add(group);
    neighbour.update(owner.gate);
    assert.equal(count(root)[0]+softCount(root),expected,id+' + '+alias);
    owner.dispose();
    neighbour.update(neighbour.gate);
    assert.equal(count(group)[0]+softCount(group),b.airport.runways.length);
    neighbour.dispose();
  }
  console.log('PASS shared runway aliases in all three catalogue pairs');
}

function softCount(root) {
  let soft=0;
  root.traverseVisible(o=>{ if (o.material?.name==='world-strip-soft') soft++; });
  return soft;
}

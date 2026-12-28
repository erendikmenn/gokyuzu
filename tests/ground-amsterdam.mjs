// node tests/ground-amsterdam.mjs --chart=path/to/taxi [--all] [--wasm]
// Offline airport catalogue and the same compressed taxi chart as World.
// Exercises the real gate controls, including readbacks and flight dynamics.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadTaxiCharts} from './ground-charts.mjs';
import {createWorldAirports} from '../src/maps/world-airports/index.js';
import {groundGame,land,models} from './ground-game.mjs';
import {planTaxi} from '../src/ground/departure-path.js';
import {taxiStrips} from '../src/ground/runways.js';
import {across,along,dist} from '../src/ground/taxi-graph.js';
import jet from '../src/aircraft/a350/spec.js';
import narrow from '../src/aircraft/a320neo/spec.js';
import boeing from '../src/aircraft/b737/spec.js';

const chart=process.argv.find(v=>v.startsWith('--chart='))?.slice(8);
const make=models[+process.argv.includes('--wasm')];
assert.ok(chart && make,'provide --chart=path/to/taxi and build WASM for --wasm');
assert.ok((await loadTaxiCharts(chart)).has('EHAM'));
const db=createWorldAirports({baseURL:'.cache/world-airports',loadJSON:f=>JSON.parse(readFileSync(f))});
const record=await db.get('EHAM');
const all=process.argv.includes('--all');

// On the other side of 06 a different surveyed curve leads in from S10.
// Use its first actual straight instead of taking E20 across the runway.
function southEntry(g) {
  const paths=g.gate.chartPaths(),ends=taxiStrips(g.airport);
  const r=ends.find(e=>e.ident==='06'),mark=r.intersections.find(p=>p.name==='S10');
  const branch=paths.find(line=>line.some(p=>dist(p,mark.bend)<8) && line.some(p=>across(r,p)>125));
  const [a,b]=across(r,branch[0])>125 ? branch : [...branch].reverse();
  const start={...a,h:Math.atan2(b.x-a.x,a.z-b.z)*180/Math.PI};
  const lane=planTaxi(paths,start,ends,jet,'06');
  assert.equal(lane?.end.ident,'06');
  assert.equal(lane.intersection.name,'S10');
  assert.ok(lane.intersection.usable>=2300 && lane.intersection.usable<=2396 && lane.hold>=25);
}

async function depart(spec,ident,heavy=false) {
  const mass=heavy?spec.mass.mtow:spec.mass.typical;
  const g=groundGame('EHAM',{record,make,spec,configure(state){
    state.dispatch={mass,fuel:spec.mass.fuelTypical+mass-spec.mass.typical};
  }});
  const {f,gate,ops,press,until,permit,world}=g;
  try {
    assert.equal(gate.id,'E20');
    await gate.prepareTaxi();
    assert.ok(gate.chartPaths()?.length);
    if(!heavy && spec===jet && ident==='06')southEntry(g);
    world.departureRunway={airport:'EHAM',ident};
    assert.ok(g.request());
    const t=ops.active,resets=f.resets;
    press('next');until('connect');press('skip');permit('push','next');
    until('start');press('next');until('route');
    if(heavy) {
      assert.ok(f.mass>spec.mass.typical);
      assert.notEqual(t.departure?.ident,'06');
      assert.ok(t.departure && !t.lane.intersection);
      console.log('PASS',spec.id,'full load reassigned to',t.departure.ident);return;
    }
    assert.equal(t.departure?.ident,ident);
    if(ident==='06') {
      assert.equal(t.lane.intersection.name,'S1');
      assert.ok(t.lane.intersection.usable>=2300 && t.lane.intersection.usable<=2396);
    } else assert.ok(!t.lane.intersection);
    for(const leg of t.lane.legs || [{phase:'route'}]){
      until(leg.phase);
      assert.equal(t.atc.role,leg.phase==='cross'?'Tower':'Ground');
      permit(leg.phase,leg.phase==='cross'?'autoIn':'autoTaxi');
    }
    until('holdShort');
    if(ident==='06')assert.match(g.document.body.textContent,/S1 · 2[.]3\d\d m kullanılabilir/);
    permit('holdShort','lineUp');until('ready');
    assert.ok(f.parkingBrake && Math.abs(across(t.departure,f.position))<2);
    if(ident==='06')assert.match(g.document.body.textContent,/S1 · 2[.]3\d\d m kullanılabilir/);
    permit('ready','depart');
    assert.ok(!ops.active && !g.state.owner);
    let distance;
    if(ident==='06') {
      const origin=along(t.departure,f.position);
      for(let i=0;i<70*30 && f.agl<10.67;i++){
        g.lever.throttle=1;
        g.lever.pitch=f.ias>=f.vSpeeds.vr && f.pitch<11 ? .85 : 0;
        g.step(1/30);
        assert.ok(!f.tailStrike);
      }
      distance=along(t.departure,f.position)-origin;
      assert.ok(f.agl>=10.67 && distance>500 && distance<t.lane.intersection.usable,
        'insufficient runway to reach 35 ft: '+distance);
    }
    assert.equal(f.resets,resets);
    console.log('PASS',spec.id,'E20 to',ident,Math.round(t.lane.length),'m',
      ...(distance?['35 ft after',Math.round(distance),'of',t.lane.intersection.usable,'m']:[]));
  } finally {g.dispose();}
}
async function arrive(spec,ident) {
  const g=groundGame('EHAM',{record,make,spec});
  const {ops,gate,f,permit,until}=g;
  try {
    await gate.prepareTaxi();
    await land(g,ident);
    const t=ops.active,resets=f.resets;
    g.press('planIn');until('vacate');
    assert.equal(t.stop.ref,'E20');
    if(ident==='36R')assert.deepEqual(t.lane.legs[0].via,[]);
    for(const leg of t.lane.legs) {
      until(leg.phase);
      assert.equal(t.atc.role,leg.phase==='inbound'?'Ground':'Tower');
      permit(leg.phase,'autoIn');
    }
    until('parked');
    assert.ok(f.parkingBrake && t.guide.distance<1);
    assert.equal(f.resets,resets);
    console.log('PASS',spec.id,ident,'to E20',t.guide.distance.toFixed(2),'m');
  } finally {g.dispose();}
}
for(const spec of all?[jet,narrow,boeing]:[jet]){
  await depart(spec,'06',true);
  for(const id of all?['06','24','09','27','18C','36C','18L','36L']:['06'])await depart(spec,id);
  for(const id of all?['06','24','09','27','18C','36C','18R','36R']:['36R'])await arrive(spec,id);
}

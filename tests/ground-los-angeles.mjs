// node tests/ground-los-angeles.mjs --chart=path/to/taxi [--wasm]
// Real centre lines, ground controls and flight dynamics on both ends
// of LAX's outer northern runway. Never advance a phase without readback.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createWorldAirports} from '../src/maps/world-airports/index.js';
import {across,clearance} from '../src/ground/taxi-graph.js';
import {groundGame,models} from './ground-game.mjs';
import {loadTaxiCharts} from './ground-charts.mjs';

const chart=process.argv.find(v=>v.startsWith('--chart='))?.slice(8);
const make=models[+process.argv.includes('--wasm')];
assert.ok(chart && make,'provide --chart=path/to/taxi and build WASM for --wasm');
assert.ok((await loadTaxiCharts(chart)).has('KLAX'));
const db=createWorldAirports({baseURL:'.cache/world-airports',loadJSON:f=>JSON.parse(readFileSync(f))});
const record=await db.get('KLAX');

for (const ident of ['6L','24R']) {
  const g=groundGame('KLAX',{record,make});
  const {f,gate,ops,press,until,permit,world}=g;
  try {
    assert.equal(gate.id,'156');
    await gate.prepareTaxi();
    assert.ok(gate.chartPaths()?.length);
    world.departureRunway={airport:'KLAX',ident};
    assert.ok(g.request());
    const t=ops.active,resets=f.resets;
    press('next');until('connect');press('skip');permit('push','next');
    until('start');press('next');until('route');
    assert.equal(t.departure?.ident,ident);
    assert.deepEqual(t.lane.legs.map(l=>l.phase),['route','cross']);
    const [ground,cross]=t.lane.legs;
    assert.equal(ground.short,cross.strip);
    assert.equal(cross.short.ident,ident);
    assert.equal(cross.goal,t.lane.hold);
    permit('route','autoTaxi');
    until('cross');
    assert.equal(t.atc.role,'Tower');
    assert.match(t.atc.instruction,new RegExp('cross runway '+cross.strip.ident+', hold short of runway '+ident,'i'));
    assert.ok(clearance(cross.strip,f.position)>90);
    permit('cross','autoIn');
    until('holdShort');
    assert.ok(f.parkingBrake && !world.isOnRunway(f.position.x,f.position.z));
    assert.ok(clearance(cross.strip,f.position)>cross.strip.width/2+f.spec.length/2);
    assert.ok(clearance(t.departure,f.position)>90);
    assert.equal(t.atc.role,'Tower');
    permit('holdShort','lineUp');until('ready');
    assert.ok(f.parkingBrake && Math.abs(across(t.departure,f.position))<2);
    assert.equal(f.resets,resets);
    permit('ready','depart');
    assert.ok(!ops.active && !g.state.owner);
    console.log('PASS KLAX 156 → cross',cross.strip.ident,'→ hold, line up and clear',ident);
  } finally { g.dispose(); }
}

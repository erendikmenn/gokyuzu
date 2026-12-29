// Rehearse actual ground physics against a candidate chart. No browser,
// device output, telemetry, graphics context or external network required.
// node tools/qa/stand-flight.mjs --map=cache/compact17/map.json --selected=screened.jsonl
// node tools/qa/stand-flight.mjs --map=... --aircraft=a350 --engine=js --ends=7L KLAX '["156",33.9394545,-118.4103558,83.35]'
// --installed requires the built gate, matching taxi slice and tested bridge state.
// --ends=all probes every compatible end. Arrival uses a physical final
// starting 1800 m out, not a reset on the runway. Departure ends on
// take-off clearance. These are ground trials, not gate-to-gate flights.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {spawnSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {standSource,standPosition} from './stand-source.mjs';
import {gatePositions} from '../../data/world/airfield-gates.js';
import {worldAirfieldPlan} from '../../src/maps/world/world-airfield-plans.js';
import {coverPlan} from '../../src/maps/world/cover.js';
import {isPavedSurface} from '../../src/maps/world-airports/runways.js';
import {airportRecord} from '../../src/maps/world/game-map.js';
import {freeGrid} from '../../src/maps/world/free-grid.js';
import {taxiStrips} from '../../src/ground/runways.js';
import {atStand} from '../../src/ground/stands.js';
import {across} from '../../src/ground/taxi-graph.js';
import {worldApron} from '../../src/ground/world-apron.js';
import {groundGame,models,land,wheelSurface} from '../../tests/ground-game.mjs';
import a350 from '../../src/aircraft/a350/spec.js';
import a320neo from '../../src/aircraft/a320neo/spec.js';
import b737 from '../../src/aircraft/b737/spec.js';

const str={type:'string'},flag={type:'boolean'};
const {values:opt,positionals:[code,input]}=parseArgs({allowPositionals:true,options:{
  map:str,files:str,dir:str,aircraft:str,engine:str,operation:str,ends:str,selected:str,contact:flag,installed:flag,
}});
const choices=(name,all,expected)=>{
  const arg=opt[name]||all;
  assert.ok(arg===all||expected.includes(arg),name+' must be one of '+[all,...expected]);
  return arg===all?expected:[arg];
};
const planes={a350,a320neo,b737};
const modelsToTest=choices('aircraft','all',Object.keys(planes));
const operations=choices('operation','both',['out','in']);
const engines=choices('engine','both',['js','wasm']);
assert.ok(opt.map,'provide --map=path/to/map.json');
assert.ok(!engines.includes('wasm') || models[1],'Set GK_FDM_WASM to the compiled flight model or select --engine=js');
const round=n=>Number.isFinite(n)?+n.toFixed(3):null;

// One airport/stand per OS process. WASM module memory, small-dom event
// targets and Three geometries are all reclaimed between rows. A failure
// is emitted for that row; malformed input cannot silently skip a trial.
if(opt.selected) {
  const args=process.argv.slice(2).filter((v,i,a)=>v!=='--selected'&&!v.startsWith('--selected=')&&a[i-1]!=='--selected');
  assert.ok(!code,'Do not combine --selected with a positional candidate');
  const selected=readFileSync(opt.selected==='-'?0:opt.selected,'utf8').split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s));
  let count=0;
  for(const row of selected) {
    if(row.pass===false)continue;
    count++;
    const child=spawnSync(process.execPath,[process.argv[1],...args,row.code,JSON.stringify(row)],{stdio:['ignore','inherit','inherit']});
    if(child.status!==0){
      process.exitCode=1;
      console.error('Incomplete candidate',row.code,row.candidate?.[0],child.status,child.signal,child.error?.message||'');
    }
  }
  assert.ok(count,'No candidate passed the initial screen');
} else {
  assert.ok(code&&input,'Specify an ICAO and candidate array or use --selected=FILE');
  const row=JSON.parse(input);
  await run(Array.isArray(row)?{code,candidate:row}:row);
}

async function run({candidate,departure,bridge}) {
  const source=await standSource(opt);
  const record=await source.record(code);
  const {airport}=airportRecord(record,freeGrid(record));
  const id=airport.icao;
  assert.equal(code,id,'Use the canonical ICAO code');
  assert.ok(!worldAirfieldPlan(id)&&!['LTFM','KSFO','LTFJ','LTBA','KOAK'].includes(id),
    'Resident airports require their native surface test');
  const pos=standPosition(candidate,opt.contact||!!bridge?.valid);
  const [ref,,lon,lat]=pos;
  const data=source.chart(id,lon,lat);
  assert.ok(data?.lines.length,'No source taxi paths');
  const bytes=Buffer.from(JSON.stringify(data));
  const chart=opt.installed ? source.installedChart(id) : gzipSync(bytes,{level:9});
  assert.ok(chart.length<=512*1024,'Oversize chart');
  const old=gatePositions[id], provider=globalThis.irtifaTaxi;
  if(opt.installed) {
    assert.deepEqual(old,pos,'Published stop or direction changed');
    assert.ok(gunzipSync(chart,{maxOutputLength:1_048_576}).equals(bytes),'Published taxi chart diverged');
  }
  const strips=taxiStrips(airport);
  const same=(a,b)=>a?.replace(/^0/,'')===b?.replace(/^0/,'');
  const requested=opt.ends&&opt.ends!=='all'?opt.ends.toUpperCase().split(','):null;
  try {
    if(!opt.installed)gatePositions[id]=pos;
    globalThis.irtifaTaxi=async name=>name===id?chart:null;
    for(const aircraft of modelsToTest)for(const operation of operations) {
      const spec=planes[aircraft];
      const allowed=strips.filter(s=>s.length>=2300 && s.width>=(aircraft==='a350'?45:35.8) &&
        isPavedSurface(s.surface)&&(operation==='out'?s.departure:s.landing)!==false);
      const primary=allowed.find(s=>same(s.ident,departure))||allowed[0];
      const selected=requested||((opt.ends==='all' ? allowed : [primary]).map(s=>s?.ident));
      const ends=selected.length?selected:[null];
      for(const name of ends)for(const engine of engines){
        const strip=allowed.find(s=>same(s.ident,name));
        const result={code,candidate,aircraft,engine,operation,end:strip?.ident||name||null,pass:false};
        try {
          assert.ok(strip,'no-compatible-runway');
          await trial({source,record,id,ref,lon,lat,spec,strip,operation,engine,result});
          if(opt.installed)assert.equal(result.bridge,pos[1],'Published terminal contact diverged');
          result.pass=true;
        } catch(e) {
          result.error=e.message.replace(/\s+/g,' ').slice(0,235);
          result.at=e.stack?.split('\n').find(s=>s.trim().startsWith('at '))?.trim().replaceAll(process.cwd()+'/','');
        }
        console.log(JSON.stringify(result));
      }
    }
  } finally {
    if(!opt.installed) {
      if(old)gatePositions[id]=old; else delete gatePositions[id];
    }
    if(provider)globalThis.irtifaTaxi=provider; else delete globalThis.irtifaTaxi;
  }
}

// Preserve the actual draped, indexed apron and taxiway triangles from
// successive 5x5 tile windows. Do not count the planner's synthetic pad,
// decorative markings, grass margins or texture as concrete.
function mount(g,source,lon,lat,result) {
  const {world,field,gate,airport,f}=g;
  const root=world.terrain.object, patches=new Map();
  const center={lon,lat};
  const outer=coverPlan(center,9).map(t=>({...t,slot:24}));
  const inner=coverPlan(center,5);
  for(const tile of [...outer,...inner]){
    const plan=source.planAt(tile.x,tile.y);
    field.install(tile,plan);
    const mesh=root.getObjectByName('aeroways-'+tile.key);
    if(mesh)patches.set(tile.key,mesh);
  }
  field.update(gate);
  const apron=worldApron(field,airport,root,f.spec);
  result.bridge=!!apron?.cab;
  result.surfaces=patches.size;
  const paths=[];
  for(const patch of patches.values())patch.traverse(o=>{
    if(!o.geometry?.index||!['taxiways','aprons'].includes(o.name))return;
    paths.push({name:o.name==='aprons'?'apt-apron':'apt-taxiway',geometry:o.geometry});
  });
  const paved=children=>wheelSurface(g,{meta:apron.meta,ground:{children}});
  const pads=[];
  root.traverseVisible(o=>{
    if(!['gate-apron','gate-underlay'].includes(o.name)||!o.geometry?.index)return;
    const {attributes:{position,detail},index}=o.geometry;
    if(o.name==='gate-underlay'&&!detail)return;
    const ix=[];
    for(let i=0;i<index.count;i+=3){
      if(!detail||detail.getZ(index.array[i])<3.5)ix.push(index.array[i],index.array[i+1],index.array[i+2]);
    }
    pads.push({name:'apt-apron',geometry:{attributes:{position},index:{array:ix}}});
  });
  const base=paved(paths),bay=paved(pads);
  const wheels=f.spec.contacts.filter(c=>['nose','main'].includes(c.kind));
  result.wheels=0; result.onPad=0; result.off=0;
  return function sample(){
    const t=g.ops.active;
    const pose={...f.position,h:f.heading};
    for(const {name,position:p} of wheels){
      result.wheels++;
      const q=atStand(pose,-p.z,p.x);
      if(base(q))continue;
      if(bay(q)){result.onPad++;continue;}
      result.off++;
      result.firstMiss??={name,phase:t?.phase,travelled:round(t?.driver?.travelled),
        x:round(q.x),z:round(q.z),heading:round(f.heading)};
    }
  };
}

async function trial({source,record,id,ref,lon,lat,spec,strip,operation,engine,result}) {
  const make=models[engine==='wasm'?1:0];
  const g=groundGame(id,{record,spec,make});
  const {f,gate,ops,world,press,permit,until}=g;
  try {
    assert.ok(gate.mapped && gate.id===ref,'unmapped-stand');
    await gate.prepareTaxi();
    result.lines=gate.chartPaths?.()?.length;
    assert.ok(result.lines,'missing-chart');
    const sample=mount(g,source,lon,lat,result);
    const ident=strip.ident;
    const departure=operation==='out';
    result.permits=[];
    result.frames=0;
    if(departure) {
      world.departureRunway={airport:id,ident};
      assert.ok(g.request(),'gate-request-refused');
    } else {
      await land(g,ident);
      result.touchdown=true;
    }
    const t=ops.active,resets=f.resets;
    assert.equal(t?.stop?.ref,ref,'stand-changed');
    function tick() {
      assert.ok(++result.frames<62000,'movement-timeout');
      g.step();
      sample();
      assert.ok(!t.driver?.blocked,t.driver?.reason||'driver-blocked');
    }
    function authorize(phase,action){
      permit(phase,action);
      result.permits.push(phase);
    }
    if(departure) {
      press('next');until('connect');press('skip');authorize('push','next');
      for(let i=0;t.phase!=='start'&&i<4800;i++)tick();
      assert.equal(t.phase,'start','pushback-failed');
      press('next');until('route');
      result.assigned=t.departure?.ident||null;
      assert.equal(result.assigned,ident,'assigned-alternate-or-manual');
    }else{
      press('planIn');
      for(let i=0;i<180&&t.phase!=='vacate';i++)g.step(.05);
      assert.equal(t.phase,'vacate','manual-arrival');
    }
    result.taxiM=round(t.lane.length);
    result.crossings=[];
    const legs=t.lane.legs||[{phase:'route'}];
    for(const leg of legs){
      if(leg.phase==='cross')result.crossings.push(leg.strip?.ident);
      authorize(leg.phase,leg.phase==='route'?'autoTaxi':'autoIn');
      while(t.phase==='taxiOut'||t.phase==='taxiIn')tick();
      assert.ok(f.parkingBrake,'stop-not-held');
    }
    if(departure) {
      authorize('holdShort','lineUp');
      while(t.phase==='lineUp')tick();
      assert.equal(t.phase,'ready','lineup-failed');
      const offset=Math.abs(across(t.departure,f.position));
      result.offsetM=round(offset);
      assert.ok(offset<5 && f.parkingBrake,'bad-lineup');
      authorize('ready','depart');
      assert.ok(!ops.active && !g.state.owner,'takeoff-control');
    }else {
      assert.equal(t.phase,'parked','gate-not-reached');
      result.offsetM=round(t.guide.distance);
      assert.ok(t.guide.ready&&f.parkingBrake,'bad-park');
    }
    assert.equal(f.resets,resets,'unexpected-position-reset');
    assert.ok(result.wheels>0 && result.off===0,'wheel-off-pavement');
    assert.ok(!opt.contact||result.bridge,'missing-physical-bridge');
  } finally {g.dispose();}
}

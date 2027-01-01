// Exercise the HUD buttons and the actual flight host, with no renderer,
// speech synthesis, network access or writes to the shared scenery.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Scene, Vector3 } from 'three';
import { setupPage } from './small-dom.mjs';
import { loadField } from './ground-field.mjs';
import { createInThreadHost } from '../src/sim/host.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { loadWasmFactories } from '../src/flight/wasm-load.js';
import { runwayEnds } from '../src/flight/fixedwing-autopilot.js';
import { gameAirfield } from '../src/maps/world/game-airfield.js';
import { worldAnchor } from '../src/maps/world/game-map.js';
import { regionalGrid } from '../src/maps/world/region-grid.js';
import { createGroundOps } from '../src/ground/runtime.js';
import { Colliders } from '../src/world-sf/colliders.js';
import { arrivalCab, reserveArrival, openTaxiPaths, parkBridges } from '../src/ground/stands.js';
import { pavement, regionalPavement } from '../src/ground/guidance.js';
import jet from '../src/aircraft/a350/spec.js';

const read = path => JSON.parse(readFileSync(new URL('../'+path,import.meta.url)));
const wasm = process.env.GK_FDM_WASM || new URL('../rust/target/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm',import.meta.url);
export const models = [createFixedWingModel];
if (existsSync(wasm)) models.push((await loadWasmFactories(readFileSync(wasm))).fixedWing);
// The lever of src/flight/input.js, without a keyboard: the game may put it
// somewhere or let it run back to idle until somebody moves it. The host
// writes the flown lever back after each step, which is nobody's move.
export function leverInput(lever) {
  let rate=0,last;
  return {
    setThrottle(v){lever.throttle=v;rate=0;},
    easeThrottle(v){rate=v;last=lever.throttle;},
    fly(v){if(rate && Math.abs(lever.throttle-last)>1e-9)rate=0;last=lever.throttle=v;},
    tick(dt){
      if(rate && Math.abs(lever.throttle-last)>1e-9)rate=0;
      if(!rate)return;
      last=lever.throttle=lever.brake>.05?0:Math.max(0,lever.throttle-rate*dt);
      if(!last)rate=0;
    },
  };
}
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

// Match fixedwing._buildGeometry and its ground probe. The contact point is
// in body space with the strut extended, so both pitch and bank change the
// pavement sample (about ten centimetres per degree on the A350).
export function wheelContact(view,offset,out=new Vector3()) {
  const extended=offset.y-(view.spec.gear.staticCompression??.2);
  return out.set(offset.x,extended,offset.z).applyQuaternion(view.quaternion).add(view.position);
}

// Local sections of actual draped mesh, excluding the HUD's synthetic
// lead-in. The same footprint test works on the regional and World grids.
export function wheelSurface(g,airport=g.loaded.apt,{meshOnly=false}={}) {
  const {meta,ground}=airport;
  const apt={meta,ground:{children:ground.children.filter(c=>!airport.gate || c.name!=='apt-pad')}};
  const cells=new Map();
  return p=>{
    if(!meshOnly && g.world.isOnRunway(p.x,p.z))return true;
    const x=Math.round(p.x/160)*160,z=Math.round(p.z/160)*160,key=x+','+z;
    if(!cells.has(key))cells.set(key,pavement(apt,{x,z},82,{includeRunway:meshOnly}));
    return cells.get(key)(p);
  };
}

export function groundPage() {
  const dom = setupPage({host:'127.0.0.1'});
  // Node's native CustomEvent otherwise gets copied into a non-cancelable
  // small-dom event, which loses the landing card's synchronous handshake.
  globalThis.CustomEvent=dom.Ev;
  const make = dom.document.createElement.bind(dom.document);
  dom.document.createElement = tag => {
    const elem = make(tag);
    if (tag==='canvas') elem.getContext = () => new Proxy({},{get:()=>()=>{}});
    return elem;
  };
  return dom;
}

export async function land(g,ident,{pedal=.65,onFrame,expectGate=true}={}) {
  const {createLandingCard}=await import('../src/ui/landing.js');
  const {world,f,ends,state,lever,ops,step,document}=g;
  const landing=state.landing=createLandingCard({getWorld:()=>world,gateLabel:id=>ops.label(id,true),
    hud:{showMessage:m=>g.messages.push(m)}});
  landing.attach(f,{id:f.spec.id,spec:f.spec});
  const r=ends.find(e=>e.ident===ident);
  let touchdown;
  f.on('touchdown',e=>touchdown=e);
  f.reset({x:r.x-r.dx*1800,z:r.z-r.dz*1800,heading:r.course,
    altitude:r.elevation+2100*r.gsTan},world,{approach:true});
  f.command('autopilot');
  lever.throttle=f.throttle;
  for(let i=0;i<7000 && !landing.ending;i++){
    if(f.onGround){lever.throttle=0;lever.brake=pedal;}
    step(1/45);
    landing.update(1/45,f);
    onFrame?.();
  }
  assert.ok(touchdown?.onRunway && !f.crashed && landing.ending);
  await Promise.resolve();
  const b=[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Kapıya ilerle'));
  assert.ok(b?.textContent.includes(g.gate.id));
  assert.equal(document.activeElement,b,'post-flight focus should lead to the allocated stand');
  const before={...f.position},resets=f.resets;
  const gateAction=b.textContent;
  b.click();
  lever.brake=0;
  assert.ok(!landing.ending);
  if(expectGate){
    assert.ok(ops.active && ops.active.stop.ref===g.gate.id);
    const meters=Math.round(ops.active.guide.distance).toLocaleString('tr-TR');
    assert.ok(gateAction.endsWith(' · '+meters+' m'),gateAction+' must match the nose-wheel guide ('+meters+' m)');
  } else assert.ok(!ops.active && !state.owner);
  assert.ok(distance(before,f.position)<.01 && f.resets===resets);
  return touchdown;
}

// Reuse Guarulhos runway endpoints with a synthetic ID. This fixture
// intentionally has no gate or taxi chart even when SBGR is installed.
function unmappedField() {
  const record = {id:'ZZGR',icao:'ZZGR',type:'large_airport',lat:-23.431274,lon:-46.469954,elevationM:750.113,
    runways:[
      ['10L','28R',-23.434059,-46.482548,-23.425043,-46.449203,3699.967],
      ['10R','28L',-23.438801,-46.487,-23.4312,-46.4589,3000.146],
    ].map(([aIdent,bIdent,lat,lon,y,x,lengthM])=>({aIdent,bIdent,a:{lat,lon},b:{lat:y,lon:x},
      lengthM,widthM:45.11,lengthSource:'reported',surface:'ASP',geometry:'precise'}))};
  return worldAnchor(record);
}

export function groundField(id,record,regional) {
  const region = record ? null : regional ?? (id==='KSFO' ? 'sf' : id==='ZZGR' ? null : 'ist');
  const grid = region && regionalGrid(read('data/'+region+'/region.json'));
  const {runways,utm} = region ? {runways:read('data/'+region+'/runways.json'),utm:{
    fwd(lon,lat) {const {x,z}=grid.position({lon,lat});return [x,-z];},
  }} : record ? worldAnchor(record) : unmappedField();
  const airport = runways.airports.find(a=>a.icao===id);
  const object = new Scene(), field = gameAirfield(object,{id,regional:region},[airport],utm);
  const gate = field.gate, stop = {...gate.stop,h:gate.headingDeg};
  const loaded = region && loadField(region,id,{paint:true,runways:true});
  const ground = () => airport.elevation;
  const colliders = new Colliders();
  if (loaded) {
    const {apt} = loaded;
    const wide=region==='tr';
    gate.paved = regionalPavement(apt,gate.stop,wide?520:260,{indexed:wide});
    gate.regionalPaint = {geometry:apt.ground.getObjectByName('apt-marks')?.geometry,
      origin:apt.meta.origin,signs:apt.meta.signs,position:p=>p};
    const contact=gate.label.startsWith('Kapı ');
    const layout=wide && contact ? parkBridges(apt.meta,stop) : apt.meta;
    const reserved = loaded.reserved = reserveArrival(layout,stop,gate.regionalTaxi);
    gate.regionalCab = contact && arrivalCab(reserved,stop);
    if(gate.chartPaths || gate.regionalTaxi)gate.openTaxi=(paths,span)=>openTaxiPaths(reserved,paths,p=>p,span);
    colliders.addAirport(reserved,{terrain:{getHeight:ground}});
  }
  const ends = runwayEnds({airports:[airport]});
  const world = {layers:[],runways,terrain:{object,fields:[field]},getGroundHeight:ground,
    isWater:()=>false,hitTest:(...args)=>colliders.hitTest(...args),
    isOnRunway:(x,z)=>ends.some(r=>{
      const u=(x-r.px)*r.dx+(z-r.pz)*r.dz;
      return u>=0 && u<=r.length && Math.abs((x-r.px)*r.dz-(z-r.pz)*r.dx)<r.width/2;
    })};
  return {airport,world,gate,ends,field,loaded};
}

export function groundGame(id,{make=models[0],spec=jet,record,spawn,configure,parkingBrake=true,assist=false,
    prepareField=groundField,observeMotion,hud={},
    loader={loadGLTF:async()=>({scene:new Scene()})}}={}) {
  const {document,window,Ev} = groundPage();
  const site = prepareField(id,record), {gate} = site;
  let {world} = site;
  const host = createInThreadHost({world}), f=host.attach(make(spec,{failureSeed:123}));
  const start = spawn?.(site,spec) || {x:gate.x,z:gate.z,heading:gate.heading,gate:true,airport:id};
  const state = {view:f,world,readyAt:1,def:{id:spec.id},navMap:{},spawn:start,settings:{},audio:{muted:true}};
  configure?.(state,site,next=>{
    site.world=state.world=world=next;
    host.setWorld(next);
  });
  // Bind both airports before the first reset. The WASM host caches the
  // bound world's runway objects, including the one used by the approach.
  f.reset(state.spawn,world,state.gateLoad?.initial ?? {parkingBrake,...state.dispatch});
  state.gateLoad?.shutDownAtGate(f);
  const lever = {throttle:0,yaw:0,pitch:0,roll:0,brake:0};
  if(!state.gateLoad)for(let i=0;i<15;i++){host.step(.1,lever);host.frame();}
  if(assist)f.setAssist(true);
  const messages=[],dismissed=[],phases=[],input=leverInput(lever);
  const scene=new Scene();
  const ops=createGroundOps({state,scene,loader,
    hud:Object.assign(hud,{mountLayer:e=>document.body.appendChild(e),showMessage:m=>messages.push(m),dismissMessage:m=>dismissed.push(m)}),
    input,useControls:o=>state.owner=o,onService:p=>phases.push(p)});
  const request=()=>{
    const e=new Ev('irtifa:gate-request',{cancelable:true,detail:{icao:id,aircraft:spec.id}});
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const button=op=>[...document.querySelectorAll('button')].find(b=>b.dataset.op===op && !b.hidden && !b.disabled && !b.parentNode?.hidden);
  const press=op=>{
    const b=button(op);
    assert.ok(b,id+' '+ops.active?.phase+' / '+op+' / '+document.body.textContent);
    b.click();
  };
  let tick=0;
  const step=(dt=[.05,.1,.125,.08,.18][tick++%5])=>{
    // control() can finish a leg before the last physics tick.
    input.tick(dt);
    const trip=observeMotion && ops.active, phase=trip?.phase;
    const cmd=state.owner?.control(lever,dt) || lever;
    host.step(dt,cmd);
    input.fly(cmd.throttle);
    // Publish and sync the physics pose before measuring that tick.
    const visual=host.frame();
    if(trip)observeMotion(trip,f,phase);
    ops.frame(visual,dt);
    assert.ok(!f.crashed && !f.ditched,id+' '+f.crashReason);
  };
  const until=(phase,check=()=>true)=>{
    for(let n=0;n<22000;n++){
      if(ops.active?.phase===phase && check())return;
      if(!ops.active || (ops.active.driver?.blocked && phase!=='taxiStop'))break;
      step();
    }
    assert.fail(id+' '+ops.active?.phase+' → '+phase+' '+(ops.active?.driver?.reason || messages.at(-1) || ''));
  };
  const permit=(phase,action)=>{
    until(phase);
    assert.equal(ops.active.atc?.stage,'idle');
    assert.ok(!button(action));
    press('atc');
    until(phase,()=>button('atc-readback'));
    assert.ok(!button(action));
    press('atc-readback');
    until(phase,()=>button(action));
    assert.ok(f.parkingBrake && f.groundSpeed<.12);
    press(action);
  };
  const dispose=()=>{ops.reset();site.field.dispose();host.model.dispose?.();};
  return {...site,ops,f,state,lever,request,button,press,step,until,permit,dispose,phases,messages,dismissed,document,window,Ev,host,scene};
}

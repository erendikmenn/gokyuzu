import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Box3, Color, Group, Matrix4, Vector3 } from 'three';
import { glbJson, nodePositions } from '../tools/assets/lib/glb-contacts.mjs';
import { airportFiles } from '../src/world-sf/airports_ground.js';
import { createRig } from '../src/aircraft/a350/model.js';
import { createFlightState, readFlight } from '../src/avionics/core.js';
import { airframe } from './ground-airframe.mjs';
import { groundGame, models } from './ground-game.mjs';
import { loadProps } from './ground-vehicles.mjs';

// Use real apron vehicles when present. A missing external library still
// permits the door interlock and cancellation checks on small stand-ins.
const props=new URL('../'+airportFiles.props,import.meta.url);
const library=existsSync(props) ? await loadProps(props) : new Group();
if(!library.children.length){
  console.log('SKIP real vehicle bodies, using stand-ins');
  for(const name of ['stairs_truck','baggage_tractor','baggage_cart','tug','fuel_truck']){
    const model=new Group();model.name=name;library.add(model);
  }
}
const loader={loadGLTF:async()=>({scene:library})};
// Bind the GLB's own sill, cargo roller, fuel receptacle and tow eye
// to the live flight pose. Measure the emitted geometry in world space.
const file=new URL('../assets/aircraft/a350/a350.glb',import.meta.url);
const points=existsSync(file) && nodePositions(glbJson(readFileSync(file)),/^service_/);
if(!points)console.log('SKIP A350 GLB contact measurements');
const model=points && airframe(file);
// Restore aircraft coordinates before applying the host's world transform.
if(model)model.root.position.setScalar(0);
const rig=model && createRig(model.root);
function distance(g,p,tint,end){
  const mesh=g.scene.getObjectByName(end==null?'service-equipment':'hoses-and-hitches');
  mesh.updateWorldMatrix(true,false);
  const m=new Matrix4(),c=new Color(),q=new Vector3();
  const unit=new Box3(new Vector3(-.5,-.5,-.5),new Vector3(.5,.5,.5));
  let gap=Infinity;
  for(let i=0;i<mesh.count;i++){
    mesh.getColorAt(i,c);
    if(c.getHex()!==tint)continue;
    mesh.getMatrixAt(i,m);
    m.premultiply(mesh.matrixWorld);
    if(end==null)unit.clampPoint(q.copy(p).applyMatrix4(m.clone().invert()),q);
    else q.set(0,0,end);
    gap=Math.min(gap,q.applyMatrix4(m).distanceTo(p));
  }
  return gap;
}
function contact(g,name,tint,end){
  if(!points)return;
  const p=new Vector3().fromArray(points['service_'+name]).applyQuaternion(g.f.quaternion).add(g.f.position);
  const gap=distance(g,p,tint,end);
  const message=[g.gate.id,name,'contact',gap.toFixed(3),'m'].join(' ');
  assert.ok(gap<.04,message);
  console.log('PASS',message);
}
for(const taxi of [false,true])for(const id of ['LTFM','KSFO']){
  if (id === 'KSFO' && !hasAirportMesh(id)) continue;
  const g=groundGame(id,{loader,make:taxi?models.at(-1):models[0],spawn:taxi?({ends})=>{
    const [ident,s]=id==='LTFM'?['36',1350]:['28L',1850];
    const r=ends.find(e=>e.ident===ident);
    return {x:r.px+s*r.dx,z:r.pz+s*r.dz,heading:r.course};
  }:undefined});
  const {f,gate,scene,press,until,step,document}=g;
  const caption=()=>document.querySelector('.gk-apron').textContent;
  const door=()=>f.visual.doors['1L'];
  const stairs=()=>scene.getObjectByName('stairs_truck');
  assert.ok(g.request());
  await g.ops.prepareBay();
  const resets=f.resets;
  if(taxi){
    press('planIn');until('vacate');
    for(const leg of g.ops.active.lane.legs)g.permit(leg.phase,'autoIn');
    until('parked');
    assert.ok(g.ops.active.guide.ready && g.ops.active.guide.distance<1.2);
  }
  press('next');
  assert.match(caption(),/N1.*%5/);
  assert.ok(!g.button('next') && !g.button('skip'));
  until('connect');
  assert.match(caption(),/Motorlar kapalı/);
  assert.match(g.button('next').textContent,id==='KSFO'?/Köprü/:/Merdiven/);
  press('next');until('docking',()=>g.ops.active.dock>.2);
  assert.match(caption(),/1L kapısı kapalı/);
  assert.ok(!g.button('next') && !g.button('atc'));
  until('unload');
  assert.equal(door(),1);
  assert.equal(f.visual.doors.AFT,1);
  assert.match(caption(),/1L kapısı açık.*Bagaj kapağı açık/);
  assert.ok(f.parkingBrake && f.engines.every(e=>e.out));
  contact(g,'1L',id==='KSFO'?0x181e26:0x212832);
  contact(g,'AFT',0x79838a,0);
  if(id==='KSFO'){
    assert.ok(!stairs() && /Köprü bağlandı/.test(caption()));
    const head=gate.regionalCab;
    gate.regionalCab=null;
    step(.15);step(.15);
    assert.equal(door(),0,'close the passenger door when the terminal disappears');
    assert.ok(stairs() && !/bağlandı/.test(caption()));
    assert.match(caption(),/Merdiven yanaşıyor.*1L kapısı kapalı/);
    gate.regionalCab=head;
    for(let i=0;i<100;i++){step(.1);assert.ok(stairs() && !door());}
    for(let i=0;i<25;i++)step(.1);
  }
  assert.ok(stairs() && door() && /Merdiven bağlandı/.test(caption()));
  // Sample the frame of each transfer, even between scheduled HUD refreshes.
  const transfer=(phase,end)=>{
    press('next');
    until(phase);
    let changes=0;
    for(let i=0;i<1600 && g.ops.active.phase===phase;i++){
      const before=g.ops.active.bags;
      step(.047);
      const t=g.ops.active;
      if(t.bags===before)continue;
      changes++;
      if(t.phase!==phase)continue;
      assert.ok(caption().includes('Uçakta '+t.bags+' / '+t.count+' bagaj'),phase+' '+t.bags);
      const left=phase==='loading'?t.count-t.bags:t.bags;
      assert.ok(caption().includes('· '+left+' bagaj kaldı'));
    }
    assert.equal(g.ops.active.phase,end);
    assert.equal(changes,g.ops.active.count);
  };
  transfer('unloading','empty');press('next');until('refuel',()=>g.ops.active.tanker===1);
  until('refuel',()=>caption().includes('Hortum bağlı'));
  assert.ok(!g.button('next'));
  contact(g,'fuel_R',0xf6b430,-.5);
  until('load');step(.15);step(.15);
  assert.match(caption(),/Tanker ayrıldı/);
  transfer('loading','loaded');
  assert.ok(!g.button('skip'),'only one way to send the vehicles away');
  press('next');step();
  assert.equal(door(),0);
  assert.equal(f.visual.doors.AFT,0);
  assert.match(caption(),/Kapılar kapanıyor/);
  assert.ok(!g.button('next') && !g.button('atc'));
  until('hook');
  assert.match(caption(),/Kapılar kapalı/);
  assert.ok(!g.button('atc'));
  until('push');
  assert.match(caption(),/Çekici bağlı/);
  assert.match(caption(),/Yer ekibi hazır/);
  contact(g,'tow',0xf6b430,.5);
  assert.ok(!door() && f.parkingBrake && f.resets===resets);
  g.permit('push','next');
  until('towing',()=>g.ops.active.towSpeed>1);
  const instruments=createFlightState();
  readFlight(instruments,f,g.world,.03);
  assert.ok(Math.abs(instruments.gs-g.ops.active.towSpeed*1.943844)<.001);
  if(rig){
    // The eye sits ahead of the axle. A fixed contact marker is inaccurate
    // by several decimetres when the truck steers through the turn.
    let peak=0, turn=0;
    const eye=new Vector3();
    for(let i=0;i<2000 && g.ops.active.phase==='towing';i++){
      rig.object.position.copy(f.position);
      rig.object.quaternion.copy(f.quaternion);
      rig.update(.1,f.visual);
      rig.object.updateMatrixWorld(true);
      rig.service.tow.getWorldPosition(eye);
      turn=Math.max(turn,Math.abs(g.ops.active.towAngle));
      peak=Math.max(peak,distance(g,eye,0xf6b430,.5));
      step(.1);
    }
    assert.equal(g.ops.active.phase,'unhook');
    assert.ok(turn>.5 && peak<.02,id+' turn '+turn+' rad, live tow eye '+peak+' m');
    console.log('PASS',id,'live tow eye',peak.toFixed(4),'m at up to',turn.toFixed(3),'rad');
  }
  until('start');
  assert.match(caption(),/Çekici ayrıldı/);
  readFlight(instruments,f,g.world,.03);
  assert.ok(instruments.gs<.1 && f.parkingBrake);
  g.dispose();
  console.log('PASS',id,taxi?'taxi-in':'initial park','door interlock, real stand contact and stairs');
}
if(model)model.dispose();

// A partially loaded prop library must not expose an open hold above
// an invisible belt. Loss of visuals must not strand the aircraft either.
{
  const partial=library.clone();
  partial.getObjectByName('baggage_cart').removeFromParent();
  const g=groundGame('LTFM',{loader:{loadGLTF:async()=>({scene:partial})}});
  assert.ok(g.request());
  await Promise.resolve();
  g.press('next');g.until('connect');g.press('next');g.until('unload');
  assert.equal(g.f.visual.doors['1L'],1);
  assert.equal(g.f.visual.doors.AFT,0);
  assert.match(g.document.body.textContent,/Bagaj kapağı kapalı/);
  assert.doesNotMatch(g.document.body.textContent,/Bagaj kapağı açık/);
  g.press('next');g.until('empty');
  assert.equal(g.ops.active.bags,0);
  g.press('noFuel');g.until('load');g.press('next');g.until('loaded');
  assert.doesNotMatch(g.document.body.textContent,/Tanker ayrıldı/);
  assert.ok(g.ops.active.bags>0 && !g.f.visual.doors.AFT);
  g.press('next');g.until('push');
  assert.ok(g.f.parkingBrake && g.button('atc'));
  g.dispose();
  console.log('PASS unavailable baggage belt leaves hold closed and service usable');
}

// A button left over from the preceding display update must also check
// the brake and the current equipment, even if a click is already queued.
{
  const g=groundGame('LTFM',{loader});
  assert.ok(g.request());
  await g.ops.prepareBay();
  const t=g.ops.active;
  g.press('next');g.until('connect');
  const call=g.button('next');
  g.f.command('ground',{op:'brake',value:0});
  call.click();
  assert.ok(t.phase==='connect' && !g.button('next') && !g.button('skip'));
  assert.match(g.document.body.textContent,/Park frenini çek/);
  g.f.command('ground',{op:'brake',value:1});
  g.until('connect',()=>g.button('next'));
  g.press('next');g.until('unload');
  t.carts=.8;
  g.button('next').click();
  assert.ok(t.phase==='unload' && !g.button('next'));
  t.carts=1;
  g.until('unload',()=>g.button('next'));
  g.press('skip');g.until('push');
  t.tug=.8;
  g.button('atc').click();
  assert.ok(t.atc.stage==='idle' && !g.button('atc') && g.f.parkingBrake);
  t.tug=1;
  g.until('push',()=>g.button('atc'));
  g.permit('push','next');g.until('start');
  t.tug=.1;
  g.button('next').click();
  assert.ok(t.phase==='start' && !g.button('next') && g.f.engines.every(e=>e.out));
  g.dispose();
  console.log('PASS service controls recheck the brake, baggage train and tug at the click');
}

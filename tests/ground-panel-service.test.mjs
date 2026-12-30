// CPU only. Press the actual panel buttons against the gate manifest and
// turnaround state machine. The ramp supplies the door and access signals.
import assert from 'node:assert/strict';
import { setupPage } from './small-dom.mjs';
import spec from '../src/aircraft/a350/spec.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';
import { BAG, gateLoad, transferSeconds } from '../src/ground/gate-load.js';
import { createGroundPanel } from '../src/ground/panel.js';
import { atStand } from '../src/ground/stands.js';
import { turnaround } from '../src/ground/turnaround.js';

const {document, Ev} = setupPage();
const world = {getGroundHeight:()=>3, isOnRunway:()=>false, isWater:()=>false, hitTest:()=>null};
const stop = {x:0, z:0, h:286, ref:'25', nose:-spec.contacts.find(c=>c.kind==='nose').position.z};
const apt = {meta:{icao:'LTBS'}, gate:{label:'Kapı 25'}};
const hud = {mountLayer:e=>document.body.appendChild(e)};

function gate({planned=true,unlimited=false}={}) {
  document.body.replaceChildren();
  const load = planned ? gateLoad(spec,undefined,unlimited) : undefined;
  const f = createFixedWingModel(spec, {failureSeed:123});
  f.reset({...atStand(stop,-stop.nose), heading:stop.h*Math.PI/180},world,load?.initial);
  if (unlimited) f.command('unlimitedFuel');
  f.visual = {doors:{'1L':0,AFT:0}};
  load?.shutDownAtGate(f);
  const t = turnaround(f,stop,{load,unlimited,canTow:()=>true});
  const update = () => panel.update(t,f);
  const actions = [];
  let watching = false;
  const panel = createGroundPanel(hud,op=>{
    actions.push(op);
    if (op==='watch') return panel.watching(watching=!watching);
    t.act(op);
    update();
  },world);
  function until(phase, check=()=>true) {
    const limit = ['empty','loaded','loading','unloading'].includes(phase) ? 550 : 400;
    for (let i=0; i<limit; i++) {
      if (t.phase===phase && check()) return;
      f.step(.1,t.control({},.1),world);
      assert.notEqual(t.phase,'done',t.reason);
      update();
    }
    assert.fail(t.phase+' → '+phase);
  }
  t.act('next');
  t.act('next');
  panel.begin(apt,stop,true);
  update();
  until('connect');
  const card = document.querySelector('article');
  const button = op => card.querySelectorAll('button').find(b=>b.dataset.op===op && !b.hidden && !b.parentNode.hidden);
  const title = () => card.querySelector('strong').textContent;
  const line = () => card.querySelector('.gk-ground-data').textContent;
  const note = () => card.querySelector('p').textContent;
  return {t,f,actions,update,until,card,title,line,note,button};
}

{
  const {t,f,actions,update,until,card,title,line,note,button} = gate();
  assert.match(card.textContent,/LTBS · Kapı 25/);
  assert.match(card.textContent,/Ekip çağrılmadı/);
  assert.match(note(),/30\.000 kg yakıt.*60 bagaj/);
  assert.match(button('skip').textContent,/Hızlı yükle.*çekici/);
  assert.ok(card.classList.contains('service'));
  assert.equal(button('watch').textContent,'Hizmet kamerasını aç');
  button('watch').click();
  assert.equal(t.phase,'connect');
  assert.equal(button('watch').getAttribute('aria-pressed'),'true');
  assert.equal(button('watch').textContent,'Uçuş kamerasına dön');
  assert.match(button('next').textContent,/Köprü ve bagaj aracı çağır/);
  const call = button('next');
  call.click();
  call.click();
  assert.deepEqual(actions,['watch','next']);
  assert.equal(title(),'Ekip çağrıldı');
  assert.match(note(),/Bagaj aracı yanaşıyor/);
  assert.ok(!button('next') && !button('skip'));
  assert.equal(card.querySelector('.track').hidden,false,'feedback before the first control tick');
  until('docking',()=>t.dock===1);
  t.access='bridge';
  f.visual.doors={'1L':1,AFT:1};
  update();
  assert.match(card.textContent,/Köprü bağlandı.*1L kapısı açılıyor/);
  until('empty');
  assert.match(card.textContent,/1L kapısı açık.*Bagaj kapağı açık/);
  assert.match(button('next').textContent,/Yakıt al · \+7\.500 kg/);
  button('next').click();
  assert.equal(title(),'Tanker yanaşıyor');
  assert.equal(f.fuel,22500);
  until('refuel',()=>f.fuel>25000);
  assert.equal(title(),'Yakıt alınıyor');
  assert.match(note(),/Hortum bağlı/);
  assert.match(note(),/Sırada bagaj yükleme/);
  assert.match(line(),/25\.\d{3} kg \/ 30\.000 kg/);
  const remaining = Number(note().match(/([\d.]+) kg kaldı/)[1].replaceAll('.',''));
  assert.equal(Math.round(f.fuel)+remaining,t.fuelTarget);
  until('refuel',()=>t.progress>.7);
  assert.equal(f.fuel,30000);
  assert.equal(title(),'Tanker ayrılıyor');
  assert.match(note(),/Tanker ayrılınca bagaj yüklemeyi başlat/);
  assert.ok(!button('next'));
  until('load');
  assert.match(title(),/Yakıt ikmali tamam/);
  assert.match(note(),/Tanker ayrıldı.*60 bagaj/);
  assert.match(note(),/Yaklaşık 52 sn/);
  button('next').click();
  assert.equal(title(),'Bagaj yükleniyor');
  until('loading',()=>t.bags>=24);
  assert.equal(note(),'Araç → uçak · '+(t.count-t.bags)+' bagaj kaldı');
  assert.equal(line(),'Uçakta '+t.bags+' / 60 bagaj');
  assert.ok(!button('next') && !button('skip'));
  until('loaded');
  assert.equal(f.mass,205000);
  assert.match(line(),/30\.000 kg.*205\.000/);
  assert.match(note(),/60 \/ 60 bagaj uçakta/);
  assert.match(note(),/kapılar otomatik kapanır/);
  assert.match(button('cancel').textContent,/Yük kalır.*çekici gelmez/);
  const send = button('next');
  send.click();
  send.click();
  assert.equal(title(),'Kapılar kapanıyor');
  assert.doesNotMatch(card.textContent,/kapısı açık|kapağı açık/);
  assert.ok(!button('next'));
  f.visual.doors={'1L':0,AFT:0};
  until('disconnect',()=>t.carts<1);
  assert.equal(title(),'Araçlar ayrılıyor');
  until('hook');
  assert.equal(title(),'Çekici bağlanıyor');
  assert.ok(f.parkingBrake);
}

{
  const {t,f,until,card,button} = gate();
  button('skip').click();
  assert.equal(t.phase,'disconnect');
  assert.doesNotMatch(card.textContent,/Kapılar kapanıyor|Araçlar ayrılıyor/);
  until('hook');
  assert.equal(f.fuel,30000);
  assert.equal(f.mass,205000);
  assert.match(card.textContent,/60 \/ 60 bagaj/);
}

{
  const {t,until,note,button} = gate({unlimited:true});
  button('next').click();
  until('empty');
  assert.match(note(),/ikmali gerekmiyor/);
  const next=button('next');
  next.dispatchEvent(new Ev('click',{detail:1}));
  assert.equal(button('next'),next);
  next.dispatchEvent(new Ev('click',{detail:2}));
  assert.equal(t.phase,'load','a double click must not skip the baggage decision');
  assert.doesNotMatch(note(),/Tanker ayrıldı/);
}

{
  const {t,f,until,title,line,note,button} = gate({planned:false});
  button('next').click();
  until('unload');
  button('next').click();
  until('unloading',()=>t.bags<40);
  assert.equal(note(),'Uçak → araç · '+t.bags+' bagaj kaldı');
  assert.equal(line(),'Uçakta '+t.bags+' / 60 bagaj');
  assert.equal(t.progress,(60-t.bags)/60);
  until('empty');
  button('noFuel').click();
  assert.match(note(),/ikmali atlandı/);
  button('next').click();
  until('loaded');
  const mass = f.mass;
  button('cancel').click();
  assert.match(note(),/İptal/);
  until('start');
  assert.equal(f.mass,mass);
  assert.equal(t.tug,0);
  assert.match(title(),/iptal edildi/);
}
// Drive the actual panel and model. A five-second transfer used to be over
// before the service camera got its first close-up of the moving belt.
assert.equal(transferSeconds(0),0);
assert.equal(transferSeconds(1),8);
assert.ok(transferSeconds(20)<transferSeconds(60));
assert.equal(transferSeconds(60),52.25);
for (const cancel of [false,true]) {
  const {t,f,until,button,update,card} = gate({unlimited:true});
  const bar=card.querySelector('.track').querySelector('i');
  button('next').click(); until('empty');
  button('next').click(); until('load');
  const base=f.mass, fuel=f.fuel;
  button('next').click();
  let moved=0, seconds=0;
  const dt=[.016,.05,.125,.24,.1];
  for (let i=0; t.phase==='loading' && i<560; i++) {
    const step=dt[i%dt.length];
    f.step(step,t.control({},step),world);
    seconds+=step;
    update();
    assert.ok(t.bags===moved || t.bags===moved+1);
    assert.equal(f.mass,base+BAG*t.bags);
    assert.equal(f.fuel,fuel);
    moved=t.bags;
    // The first case is still on the apron after five seconds. Neither
    // the panel bar nor the dispatch weight can run ahead of the belt.
    if(t.phase==='loading')assert.equal(bar.style.transform,'scaleX('+(moved/60)+')');
    if(seconds<=7.35)assert.equal(moved,0);
    if(seconds>=7.36 && seconds<=8.1)assert.equal(moved,1);
    if(seconds>=26.15 && seconds<26.88)assert.equal(moved,26);
    if(cancel && moved===31 && !t.aborting)button('cancel').click();
    if(t.aborting) {
      assert.equal(moved,31);
      assert.ok(!button('cancel') && f.parkingBrake);
      if(t.phase==='loading')assert.equal(t.carts,1,'return the belt queue before folding');
    }
  }
  assert.equal(t.phase,cancel?'disconnect':'loaded');
  if(cancel) {
    until('start');
    assert.equal(f.mass,base+31*BAG);
    assert.equal(t.tug,0);
  } else {
    assert.ok(seconds>=52.25 && seconds<52.50);
    assert.equal(moved,60);
  }
}
console.log('PASS gate panel, camera, loading, fuel, fast service and cancellation');

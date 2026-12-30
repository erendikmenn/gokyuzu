// Device changes should update the visible controls without changing the trip.
import assert from 'node:assert/strict';
import { setupPage, SmallNode } from './small-dom.mjs';
import { Ctx } from './strict-canvas.mjs';
import { createInput } from '../src/flight/input.js';
import { createGroundPanel } from '../src/ground/panel.js';
import { straightTow } from '../src/ground/tow-path.js';
import { keySet } from '../src/ui/tutorial-keys.js';

const {document,window,Ev}=setupPage();
SmallNode.prototype.getContext=function(){return this.ctx ??= new Ctx(this);};
let device='kb', step, display;
const actions=[];
const hud={mountLayer:e=>document.body.appendChild(e),setGroundInfo:(_,s)=>step=s,
  onGroundDisplay:fn=>display=fn};
const panel=createGroundPanel(hud,op=>actions.push(op),{},undefined,()=>keySet(device));
const stop={x:0,z:0,h:286,ref:'25'};
const apt={meta:{icao:'LTBS',origin:[0,0],stands:[]},ground:{children:[]}};
const f={spec:{id:'a350'},parkingBrake:true,engines:[{out:true,n1:0}],
  mass:196300,fuel:22500,groundSpeed:0,throttle:0};
const t={stop,guide:{p:stop,distance:0},phase:'connect',planned:true,progress:0,
  count:60,bags:0,fuelTarget:30000};
const render=kind=>{device=kind;panel.update(t,f);};
const card=document.querySelector('article');
const button=op=>card.querySelectorAll('button').find(b=>b.dataset.op===op && !b.hidden && !b.parentNode.hidden);
const keys=card.querySelector('.shortcuts'), status=card.querySelector('.status');
const call=document.querySelector('.gk-apron button');
panel.reset(true);
assert.equal(call.getAttribute('aria-keyshortcuts'),'F8');
device='touch';display(f);
assert.ok(call.querySelector('span').hidden && !call.hasAttribute('aria-keyshortcuts'));
panel.begin(apt,stop,true,{name:'TEST 01'});
render('kb');
assert.ok(!keys.hidden);
assert.equal(button('next').getAttribute('aria-keyshortcuts'),'F7');
assert.match(keys.textContent,/F8 Paneli gizle.*P Duraklat/);
const input=createInput(window);
let pauses=0;
input.on('pause',()=>pauses++);
window.dispatchEvent(new Ev('keydown',{code:'KeyP',key:'p'}));
window.dispatchEvent(new Ev('keyup',{code:'KeyP',key:'p'}));
assert.equal(pauses,1);
assert.deepEqual(actions,[]);
panel.toggle();
render('kb');
assert.match(step,/Panel F8/);
panel.toggle();
for(const kind of ['pad','touch']){
  render(kind);
  assert.ok(keys.hidden);
  assert.ok(!button('next').hasAttribute('aria-keyshortcuts'));
  assert.ok(!panel.service());
}

// A systems sample can arrive between two panel ticks. The remaining fuel
// must agree with the displayed amount, even when speed updates more often.
Object.assign(t,{phase:'refuel',tanker:1,dock:1,carts:1,progress:.49});
render('kb');
display({...f,fuel:25950,mass:199750},'systems');
const hint=card.querySelector('p');
assert.match(card.querySelector('.gk-ground-data').textContent,/25\.950 kg \/ 30\.000 kg.*199\.750 kg/);
assert.equal(hint.textContent,'Hortum bağlı · 4.050 kg kaldı · Sırada bagaj yükleme');
display({...f,fuel:25980},'speed');
render('kb');
assert.equal(hint.textContent,'Hortum bağlı · 4.050 kg kaldı · Sırada bagaj yükleme');
display({...f,fuel:29999.8},'systems');
assert.match(hint.textContent,/1 kg’dan az kaldı/);
display({...f,fuel:30000},'systems');
assert.equal(hint.textContent,'Hortum bağlı · İkmal tamam · Sırada bagaj yükleme');
f.parkingBrake=false;
render('kb');
display(f,'systems');
assert.equal(hint.textContent,'Park frenini çek.');
f.parkingBrake=true;
Object.assign(t,{tanker:0,dock:0,carts:0,progress:0});

Object.assign(t,{phase:'push',path:straightTow(stop,28,52),moved:0,tug:1,
  atc:{stage:'idle',role:'Ground',action:'Geri itme izni iste',request:'Request pushback'}});
render('kb');
const send=button('atc'), shortcut=send.querySelector('kbd');
assert.ok(card.classList.contains('push') && !card.classList.contains('service'));
assert.equal(send.getAttribute('aria-keyshortcuts'),'F9');
assert.ok(!shortcut.hidden && !button('next'));
for(const kind of ['pad','touch']){
  render(kind);
  assert.ok(shortcut.hidden && !send.hasAttribute('aria-keyshortcuts') && !send.disabled);
}
send.click();
assert.deepEqual(actions,['atc']);
t.atc.stage='calling';
render('kb');
assert.ok(shortcut.hidden && !panel.transmit());
t.atc.stage='reply';
render('kb');
assert.ok(!shortcut.hidden && panel.transmit());
assert.deepEqual(actions,['atc','atc-readback']);
Object.assign(t.atc,{stage:'clear',cleared:true,readback:'Approved'});
render('kb');
assert.ok(!panel.transmit() && !button('next').hasAttribute('aria-keyshortcuts'));
assert.equal(button('next').textContent,'Freni bırak ve geri it');
assert.ok(f.parkingBrake && !button('manual'));

Object.assign(t,{phase:'route',atc:null,tug:0});
for(const [kind,steer,brake] of [['kb','Q / E','B'],['pad','LB / RB','A'],['touch','Çubuk','FREN']]){
  render(kind);
  const free=button('next');
  assert.ok(!card.classList.contains('service'));
  assert.ok(free.classList.contains('primary') && !button('cancel'));
  assert.equal(free.textContent,'Serbest taksiye geç');
  assert.equal(button('route').textContent,'TEST 01 rotasını kur');
  assert.ok(status.textContent.includes(steer) && status.textContent.includes(brake+' ile dur'));
  assert.equal(card.querySelector('p').textContent.includes('3 ile hareket et'),kind==='kb');
  free.click();
  assert.equal(actions.at(-1),'next');
}
assert.ok(card.querySelector('canvas').hidden);

const lane={length:300,hold:200,points:[0,300].map(s=>({s,x:s,z:0}))};
Object.assign(t,{lane,driver:{travelled:0},remaining:200,departure:{ident:'01'},
  atc:{stage:'idle',role:'Ground',action:'Taksi izni iste'}});
render('kb');
assert.match(status.textContent,/Turuncu hat.*plan/);
assert.ok(button('manual') && !button('autoTaxi'));
Object.assign(t.atc,{stage:'clear',cleared:true});
render('kb');
assert.ok(button('autoTaxi'));
assert.match(status.textContent,/Yeşil hat.*İzinli/);
Object.assign(t,{phase:'taxiOut',atc:null});
f.parkingBrake=false;
render('kb');
assert.match(status.textContent,/Q \/ E.*B ile.*devral/);
render('touch');
assert.match(status.textContent,/Çubuk.*FREN ile.*devral/);
assert.ok(button('stop') && button('manual'));
t.phase='brakeIn';
render('touch');
assert.doesNotMatch(button('manual').title,/fren/i);
assert.ok(status.hidden);
console.log('PASS keyboard and touch hints, radio shortcuts, manual release and control takeover');

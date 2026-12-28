import assert from 'node:assert/strict';
import { groundGame, land, models } from './ground-game.mjs';

const spoken=[];
globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
globalThis.speechSynthesis={
  getVoices:()=>[{lang:'en-US',localService:true}],
  speak(u){spoken.push(u.text);u.onend();},cancel(){},
};

for(const make of models) {
  const g=groundGame('LTFM',{make});
  const {state,ops,f,document,press,permit,until,step,lever}=g;
  const silent=make!==models[0];
  state.audio.muted=silent;
  const captions=[];
  const capture=()=>{
    const el=document.querySelector('.gk-flight-atc');
    if(el && !el.hidden && captions.at(-1)!==el.textContent)captions.push(el.textContent);
  };
  spoken.length=0;
  const impact=await land(g,'36',{onFrame:capture});
  assert.equal(captions.filter(s=>/TOWER.*runway 36/.test(s)).length,1);
  assert.ok(captions.some(s=>s.includes('PILOT') && s.includes('Turkish 350 Heavy')));
  assert.ok(captions.some(s=>/yavaşla|frenle/.test(s)));
  assert.equal(spoken.length,silent?0:2);
  const resets=f.resets;
  press('planIn');permit('vacate','autoIn');
  const landing=f.spec.landingFlapIndex;
  until('inbound');
  assert.equal(f.flapsIndex,landing,'do not clean up while still on the runway');
  assert.ok(!f.autobrake && f.parkingBrake);
  let setting=landing;
  for(let i=0;i<320 && setting;i++){
    step(.05);
    if(f.flapsIndex===setting)continue;
    assert.equal(f.flapsIndex,--setting);
    assert.ok(f.parkingBrake && !f.autobrake && f.flaps>0);
  }
  assert.equal(setting,0);
  permit('inbound','autoIn');
  until('parked');assert.equal(f.flaps,0);press('next');until('connect');press('skip');permit('push','next');
  until('start');press('next');permit('route','autoTaxi');permit('holdShort','lineUp');
  const departure=ops.active.departure.ident;
  permit('ready','depart');
  assert.ok(f.parkingBrake && !ops.active && !state.owner);
  assert.equal(f.flapsIndex,f.spec.takeoffFlapIndex,'automatic taxi should prepare the next departure');
  lever.throttle=1;
  let airborne=false;
  f.on('takeoff',()=>airborne=true);
  const before=spoken.length;
  captions.length=0;
  for(let i=0;i<3200 && f.agl<350;i++){
    if(!airborne && f.ias>=f.vSpeeds.vr)lever.pitch=Math.min(.95,lever.pitch+.03);
    if(f.pitch>10 || airborne)lever.pitch=0;
    step(1/45);capture();
  }
  assert.ok(airborne && !f.onGround && f.resets===resets);
  assert.equal(captions.filter(s=>s.includes('airborne') && s.includes('runway '+departure)).length,1);
  assert.ok(captions.some(s=>s.includes('TOWER') && s.includes('Departure')));
  assert.equal(spoken.length-before,silent?0:2);
  if(!silent)assert.ok(spoken.some(s=>/Istanbul Tower.*runway three six/i.test(s)));
  ops.reset();
  assert.ok(document.querySelector('.gk-flight-atc').hidden);
  g.dispose();
  console.log('PASS LTFM landing',impact.verticalSpeed.toFixed(2),'m/s → card → D16 →',departure,
    '→ airborne without reset,',silent?'muted captions':spoken.length+' mock calls');
}

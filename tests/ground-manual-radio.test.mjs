// The landing card keeps manual control when there is no taxi graph.
// Observe the actual runway exit, including the tail, using only mock audio.
import { hasAirportMesh } from './ground-field.mjs';
import assert from 'node:assert/strict';
import { groundGame, land, models } from './ground-game.mjs';
import { parkAtSabiha } from './ground-keyboard.mjs';
import { clearance } from '../src/ground/taxi-graph.js';

const spoken=[];
globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
globalThis.speechSynthesis={
  getVoices:()=>[{lang:'en-US',localService:true}],
  speak(u){spoken.push(u.text);u.onend();},cancel(){},
};

async function observe(make,change){
  const g=groundGame('LTFJ',{make,assist:true});
  const {f,state,document,ops,ends,step}=g;
  const silent=make!==models[0];
  state.audio.muted=silent;
  await land(g,'06L');
  spoken.length=0;
  assert.equal(ops.active.stop.ref,'14');
  const caption=document.querySelector('.gk-flight-atc'),rows=[];
  const strip=ends.find(r=>r.ident==='06L');
  const radius=Math.max(f.spec.length,f.spec.span)/2;
  let overhang=0;
  g.step=dt=>{
    step(dt);
    const space=clearance(strip,f.position)-strip.width/2;
    if(space>1 && space<radius)overhang++;
    if(!caption.hidden){
      assert.ok(space>radius,'rear of aircraft still over runway');
      assert.ok(!ops.active.atc && !ops.active.driver);
      assert.doesNotMatch(caption.textContent,/cleared|cross runway|taxi to/i);
      if(rows.at(-1)!==caption.textContent)rows.push(caption.textContent);
    }
  };
  if(change)change(g);
  parkAtSabiha(g,{from06L:true});
  assert.ok(overhang>20 && caption.hidden && f.parkingBrake);
  if(change){
    assert.deepEqual(rows,[]);
    assert.deepEqual(spoken,[]);
  }else{
    assert.equal(rows.length,2,JSON.stringify(rows));
    assert.match(rows[0],/PILOT.*Sabiha Ground.*clear of runway 06L/i);
    assert.match(rows[1],/GROUND.*Turkish 350 Heavy.*14.*hold short/i);
    assert.match(rows[1],/elle|piste|pistlere/i);
    if(silent)assert.deepEqual(spoken,[]);
    else{
      assert.equal(spoken.length,2);
      assert.match(spoken[0],/runway zero six left/i);
      assert.match(spoken[1],/one four/i);
    }
  }
  console.log('PASS manual 06L → 14',overhang,'overhang frames,',rows.length,'captions,',spoken.length,'mock calls');
  g.dispose();
}
if (!hasAirportMesh('LTFJ')) process.exit(0);
for(const make of models)await observe(make);
await observe(models[0],g=>{g.airport.runways=[];});

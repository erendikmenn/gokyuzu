// Follow each spoken handoff, clearance and pilot readback from touchdown to the stand.
import assert from 'node:assert/strict';
import { speakable } from '../src/audio/atc-radio.js';
import { groundGame, land } from './ground-game.mjs';

const voices=['Pilot','Ground','Tower'].map(role=>({role,lang:'en-US',localService:true}));
const heard=[];
globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
globalThis.speechSynthesis={
  getVoices:()=>voices,
  speak(u){u.onstart();heard.push([u.voice.role,u.text]);u.onend();},
  cancel(){heard.push(['cancel']);},
};

for(const [id,ident,tower,stand,crossings] of [
  ['KSFO','28R','San Francisco','A7',['28L']],
  ['KSFO','28L','San Francisco','A7',[]],
  ['LTFM','34L','Istanbul','D16',['34R','35L','35R']],
  ['LTFM','16R','Istanbul','D16',['34R','35L','35R']],
]){
  const g=groundGame(id);
  try{
    g.state.audio.muted=false;
    await land(g,ident);
    assert.deepEqual(heard.splice(0),[
      ['Tower',speakable('Turkish 350 Heavy, runway '+ident+', slow to taxi speed. Report ready to vacate.')],
      ['Pilot',speakable('Wilco, '+tower+' Tower, Turkish 350 Heavy.')],
    ]);
    g.press('planIn');g.until('vacate');
    const trip=g.ops.active,{legs}=trip.lane;
    assert.deepEqual(legs.filter(l=>l.phase==='cross').map(l=>l.strip.ident),crossings);
    for(const leg of legs){
      g.until(leg.phase);
      const {request,instruction,readback}=trip.atc;
      const role=leg.phase==='inbound'?'Ground':'Tower';
      assert.ok(request.startsWith(tower+' '+role+', '));
      for(const runway of leg.via||[])assert.ok(readback.includes('cross runway '+runway.ident));
      if(leg.short)assert.ok(readback.includes('hold short of runway '+leg.short.ident));
      if(leg.phase==='cross')assert.ok(readback.includes('runway '+leg.strip.ident));
      // The real panel withholds autoIn through both pilot actions.
      g.permit(leg.phase,'autoIn');
      assert.deepEqual(heard.splice(0),[
        ['Pilot',speakable(request)],[role,speakable(instruction)],['Pilot',speakable(readback)],
      ]);
    }
    g.until('parked');
    assert.equal(trip.stop.ref,stand);
    assert.equal(heard.length,0,'no further clearance after the last readback');
    console.log('PASS',id,ident,'to',stand,2+3*legs.length,'mock radio calls');
  }finally{g.dispose();}
}

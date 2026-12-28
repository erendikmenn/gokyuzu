import { createATCRadio } from '../audio/atc-radio.js';

// Simplified game exchanges, not operational clearances. No invented
// frequencies, taxiway names, crossing permissions or real traffic service.
const airports={LTFM:'Istanbul',LTBA:'Ataturk',LTFJ:'Sabiha',KSFO:'San Francisco',
  KOAK:'Oakland',KJFK:'Kennedy',LFPG:'De Gaulle',EGLL:'Heathrow',SBGR:'Guarulhos'};
const aircraft={a350:'Turkish 350 Heavy',a320neo:'Irtifa 320',b737:'Irtifa 737'};
const gates={push:'next',route:'autoTaxi',holdShort:'lineUp',ready:'depart',vacate:'autoIn',inbound:'autoIn'};
const directions=['north','northeast','east','southeast','south','southwest','west','northwest'];

function exchange(trip,state){
  const id=state.def?.id||state.view?.spec?.id;
  const {phase,stop,path,lane}=trip;
  const runwayEnd=lane?.inbound ? lane.end : trip.departure;
  const call=aircraft[id]||'Irtifa 1';
  const code=runwayEnd?.airport||trip.icao;
  const station=airports[code]||code||'';
  const tower=phase==='holdShort'||phase==='ready'||phase==='vacate';
  const role=tower?'Tower':'Ground';
  const address=(station+' '+role).trim()+', '+call;
  const runway='runway '+runwayEnd?.ident;
  const make=(action,request,instruction,readback)=>({
    role,action,request:address+', '+request+'.',
    instruction:call+', '+instruction+'.',readback:readback+', '+call+'.',
    phase,stage:'idle',cleared:false,
  });
  switch(phase){
    case 'vacate':
      return make('Pisti terk izni iste','on '+runway+', request exit',
        'turn '+lane.turn+', vacate '+runway+', hold clear and contact Ground',
        'Turning '+lane.turn+', vacating '+runway+', holding clear');
    case 'inbound': {
      const stand='stand '+stop.ref;
      return make('Kapıya taksi izni iste',(runwayEnd?'clear of '+runway+', ':'')+'request taxi to '+stand,
        'taxi to '+stand,'Taxi to '+stand);
    }
    case 'push': {
      const {x,z,h}=path.exit;
      const offset=state.world?.runways?.headingOffset?.(x,z)||0;
      const face=', face '+directions[(Math.round((h+offset)/45)%8+8)%8];
      const gate=stop?.ref?'stand '+stop.ref+', ':'';
      return make('Geri itme izni iste',gate+'request pushback','pushback approved'+face,'Pushback approved'+face);
    }
    case 'route':
      return make('Taksi izni iste','ready to taxi','taxi to and hold short of '+runway,
        'Taxi to and hold short of '+runway);
    case 'holdShort':
      return make('Piste giriş izni iste','holding short of '+runway+', ready for departure',
        runway+', line up and wait','Line up and wait, '+runway);
    case 'ready':
      return make('Kalkış izni iste','lined up on '+runway,
        runway+', cleared for takeoff','Cleared for takeoff, '+runway);
  }
}

export function createGroundATC(state,radio=createATCRadio(state)) {
  let owner,atc,exit,heading,runway,airport,stand,turn,elapsed=0;
  function reset(){
    radio.stop();
    if(owner)owner.atc=null;
    owner=atc=null;
  }
  function sync(t){
    const arriving=t.lane?.inbound;
    const strip=arriving ? t.lane.end : t.departure;
    const valid=t.phase==='push' ? Number.isFinite(t.path?.exit?.h) :
      t.phase==='inbound' ? arriving && t.stop?.ref :
      t.phase==='vacate' ? arriving && strip?.ident && ['left','right'].includes(t.lane.turn) : strip?.ident;
    if(!gates[t.phase] || t.aborting || !valid){
      if(owner)reset();
      return;
    }
    const end=t.phase==='push'?t.path?.exit:null;
    const ident=strip?.ident,code=strip?.airport||t.icao;
    if(t===owner && atc.phase===t.phase && end===exit && end?.h===heading && ident===runway && code===airport &&
        stand===t.stop?.ref && turn===t.lane?.turn)return;
    reset();
    owner=t;exit=end;heading=end?.h;runway=ident;airport=code;
    stand=t.stop?.ref;turn=t.lane?.turn;
    atc=t.atc=exchange(t,state);
  }
  function send(stage,role,line){
    atc.stage=stage;
    elapsed=0;
    radio.play(role,line);
  }
  function intercept(t,action){
    sync(t);
    if(action==='atc' || action==='atc-readback'){
      if(!atc || state.paused || state.halted || state.leaving)return true;
      if(action==='atc' && atc.stage==='idle'){
        if(t.phase==='push' && state.audio?.context && !state.audio.muted){
          atc.stage='standby';elapsed=0;
        } else send('calling','Pilot',atc.request);
      }
      if(action==='atc-readback' && atc.stage==='reply')send('reading','Pilot',atc.readback);
      return true;
    }
    // Only the pilot's separate motion action may start a manoeuvre.
    // Invalid runway data must never cause an implicit runway clearance.
    // With no preview, 'next' only asks turnaround to replan a blocked
    // tow. A different exit must get its own approval before brake release.
    if(t.phase==='push' && !t.path?.exit)return false;
    return action===gates[t.phase] && !atc?.cleared;
  }
  function rampSpeaking(){
    const audio=state.audio;
    if(!audio?.context || audio.muted)return false;
    const last=audio.trace?.findLast?.(e=>e.kind==='apron-voice');
    return last?.id==='ready' && audio.context.currentTime-last.t<2.65;
  }
  function update(t,dt){
    sync(t);
    if(!atc)return;
    if(state.paused || state.halted || state.leaving){radio.stop();return;}
    if(!(dt>0))return;
    if(atc.stage==='standby'){
      elapsed+=dt;
      // A pin click delays the existing tug operator's clip by 240 ms.
      // A suspended AudioContext must not leave the channel blocked.
      if(elapsed>=3.4 || (elapsed>=.45 && !rampSpeaking()))send('calling','Pilot',atc.request);
      return;
    }
    if(atc.stage==='idle' || atc.stage==='reply' || atc.cleared)return;
    elapsed+=dt;
    // Give captions minimum reading time even with no local English voice.
    // A stuck platform utterance cannot block a phase indefinitely.
    if(radio.busy() && elapsed<10)return;
    if(elapsed<(atc.stage==='calling'?1.9:1.3))return;
    radio.stop();
    if(atc.stage==='calling')send('receiving',atc.role,atc.instruction);
    else if(atc.stage==='receiving')atc.stage='reply';
    else if(atc.stage==='reading'){atc.stage='clear';atc.cleared=true;}
  }
  return {update,intercept,reset};
}

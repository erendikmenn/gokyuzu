import { apronSpeaking, createATCRadio, radioStartSeconds, speakable } from '../audio/atc-radio.js';
import { apronVoicePending } from '../audio/apron.js';
import { createFinalWatch } from './final-call.js';
import { contactStrip } from './runways.js';
import { occupies } from './taxi-graph.js';
import { $t } from '../i18n/index.js';

// Simplified game exchanges, not operational clearances. No invented
// frequencies, taxiway names or real traffic service. Crossings refer only
// to identified strips intersected by a validated taxi route.
const airports={LTFM:'Istanbul',LTBA:'Ataturk',LTFJ:'Sabiha',KSFO:'San Francisco',
  KOAK:'Oakland',KJFK:'Kennedy',LFPG:'De Gaulle',EGLL:'Heathrow',SBGR:'Guarulhos',
  LFPO:'Orly',SBGL:'Galeao',RJTT:'Haneda',KLAX:'Los Angeles',FAOR:'Johannesburg',YSSY:'Sydney'};
const aircraft={a350:'Turkish 350 Heavy',a320neo:'Irtifa 320',b737:'Irtifa 737'};
const gates={push:'next',route:'autoTaxi',holdShort:'lineUp',ready:'depart',vacate:'autoIn',inbound:'autoIn',cross:'autoIn'};
const directions=['north','northeast','east','southeast','south','southwest','west','northwest'];
const captionSeconds=3.4;

function exchange(trip,state){
  const id=state.def?.id||state.view?.spec?.id;
  const {phase,stop,path,lane,leg}=trip;
  const runwayEnd=leg?.strip || (lane?.inbound ? leg?.clearOf || lane.end : trip.departure);
  const call=aircraft[id]||'Irtifa 1';
  const code=runwayEnd?.airport||trip.icao;
  const station=airports[code]||code||'';
  const tower=phase==='holdShort'||phase==='ready'||phase==='vacate'||phase==='cross';
  const role=tower?'Tower':'Ground';
  const address=(station+' '+role).trim()+', '+call;
  const runway='runway '+runwayEnd?.ident;
  const short=leg?.short && 'hold short of runway '+leg.short.ident;
  const after=short || 'hold clear and contact Ground';
  const make=(action,request,instruction,readback)=>({
    role,action,request:address+', '+request+'.',
    instruction:call+', '+instruction+'.',readback:readback+', '+call+'.',
    phase,stage:'idle',cleared:false,
  });
  switch(phase){
    case 'vacate': {
      const via=leg?.via?.map(r=>'cross runway '+r.ident+', ').join('') || '';
      return make($t('Pisti terk izni iste'),'on '+runway+', request exit',
        via+'turn '+lane.turn+', vacate '+runway+', '+after,
        via+'turn '+lane.turn+', vacate '+runway+', '+(short||'hold clear'));
    }
    case 'cross':
      return make($t('Pisti geçme izni iste'),'holding short of '+runway+', request crossing',
        'cross '+runway+', '+after,'Cross '+runway+', '+(short||'hold clear'));
    case 'inbound': {
      const stand='stand '+stop.ref;
      const taxi=short?'taxi toward '+stand+', '+short:'taxi to '+stand;
      return make($t('Kapıya taksi izni iste'),(runwayEnd?'clear of '+runway+', ':'')+'request taxi to '+stand,
        taxi,taxi[0].toUpperCase()+taxi.slice(1));
    }
    case 'push': {
      const {x,z,h}=path.exit;
      const offset=state.world?.runways?.headingOffset?.(x,z)||0;
      const face=', face '+directions[(Math.round((h+offset)/45)%8+8)%8];
      const gate=stop?.ref?'stand '+stop.ref+', ':'';
      return make($t('Geri itme izni iste'),gate+'request pushback','pushback approved'+face,'Pushback approved'+face);
    }
    case 'route': {
      const taxi=short?'taxi toward '+runway+', '+short:'taxi to and hold short of '+runway;
      const request=leg?.clearOf?'clear of runway '+leg.clearOf.ident+', ready to continue taxi':'ready to taxi';
      return make($t('Taksi izni iste'),request,taxi,taxi[0].toUpperCase()+taxi.slice(1));
    }
    case 'holdShort':
      return make($t('Piste giriş izni iste'),'holding short of '+runway+', ready for departure',
        runway+', line up and wait','Line up and wait, '+runway);
    case 'ready':
      return make($t('Kalkış izni iste'),'lined up on '+runway,
        runway+', cleared for takeoff','Cleared for takeoff, '+runway);
  }
}

// Resolve the actual runway at contact. A changed flight plan, diversion
// or an event over water must never speak the original destination.
function handoff(state,landing,info) {
  const f=state.view;
  if(landing && (!info?.onRunway || info.belly || info.water))return;
  const p=Number.isFinite(info?.x+info?.z) ? info : f.position;
  const strip=contactStrip(state.world.runways,p,f.heading);
  if(!strip)return;
  const call=aircraft[f.spec.id]||'Irtifa 1';
  const tower=(airports[strip.airport]||strip.airport)+' Tower';
  const runway='runway '+strip.ident;
  const hint=landing ? $t('B ile yavaşla. İniş kartında kapı seçeneğini kontrol et.') :
    $t('Kalkış tamamlandı. Yükselişi ve rotanı takip et.');
  const rows=landing ? [
    {role:'Tower',line:call+', '+runway+', slow to taxi speed. Report ready to vacate.',hint},
    {role:'Pilot',line:'Wilco, '+tower+', '+call+'.',hint},
  ] : [
    {role:'Pilot',line:tower+', '+call+', airborne, '+runway+'.',hint},
    {role:'Tower',line:call+', contact Departure. Good day.',hint},
  ];
  return {rows,strip,landing,resets:f.resets,index:-1,time:0};
}

function approachExchange(f,{kind,strip,from=0}) {
  const call=aircraft[f.spec.id]||'Irtifa 1';
  const tower=(airports[strip.airport]||strip.airport)+' Tower';
  const runway='runway '+strip.ident;
  const address=tower+', '+call+', ';
  const hint=kind==='missed' ? $t('Pas geçildi. Yeni yaklaşma için tekrar izin alınır.') :
    $t`${strip.name} · Son yaklaşma. Hızı ve süzülüşü izle.`;
  const rows=kind==='missed' ? [
    {role:'Pilot',line:address+'going around.',hint},
    {role:'Tower',line:call+', roger.',hint},
  ] : [
    {role:'Pilot',line:address+'on final, '+runway+'.',hint},
    {role:'Tower',line:call+', '+runway+', cleared to land.',hint},
    {role:'Pilot',line:'Cleared to land, '+runway+', '+call+'.',hint},
  ];
  return {kind,from,rows:rows.slice(from),strip,landing:false,resets:f.resets,index:-1,time:0};
}

export function createGroundATC(state,radio=createATCRadio(state),caption=()=>{}) {
  let owner,atc,exit,heading,runway,airport,stand,turn,leg,elapsed=0;
  let goal,short,via,clearOf;
  let flight,standbyClock,voiceLimit;
  const watch=createFinalWatch(state);
  function waitingForCrew(time){
    const audio=state.audio;
    if(!audio?.context || audio.muted)return false;
    // 'remain' and 'ready' can start up to 4 s after being queued.
    // Allow the 3.4 s voice guard plus two frames of clock skew.
    const frozen=audio.context.currentTime===standbyClock;
    return time<(frozen?3.4:7.6) && (apronVoicePending(audio.context) || apronSpeaking(audio));
  }
  function reset(){
    watch.reset();
    clearTransmission();
  }
  function clearTransmission(){
    radio.stop();
    if(flight){flight=null;caption(null);}
    if(owner)owner.atc=null;
    owner=atc=null;
  }
  function announce(landing,info){
    reset();
    flight=handoff(state,landing,info);
    if(flight)for(const row of flight.rows)radio.warm?.(row.role,row.line);
    if(landing && flight)return {strip:flight.strip,resets:flight.resets};
  }
  // Only after an observed landing without a taxi network. This is a
  // position report, never a movement approval or a step in the panel.
  function observeExit(trip,arrival,strips,current){
    const f=state.view,{strip,resets}=arrival;
    if(trip.phase!=='taxi' || resets!==f.resets || strip.airport!==trip.icao ||
        !trip.stop?.ref || !occupies(strip,f.position,f.spec) ||
        !strips.some(r=>r.ident===strip.ident && r.px===strip.px && r.pz===strip.pz))return;
    const call=aircraft[f.spec.id]||'Irtifa 1',station=airports[trip.icao]||trip.icao;
    const ref=trip.stop.ref;
    const hint=$t`${ref} park yeri ayrıldı. Çizgileri elle izle. Pistlere girmeden dur.`;
    const rows=[
      {role:'Pilot',line:station+' Ground, '+call+', clear of runway '+strip.ident+'.',hint},
      {role:'Ground',line:call+', parking position '+ref+' assigned. Hold short of all runways.',hint},
    ];
    flight={trip,strips,current,ref,rows,landing:true,resets,index:-1,time:0};
    standbyClock=state.audio?.context?.currentTime;
  }
  function showFinalCaption(){
    const row=flight?.pendingCaption;
    if(!row || flight.cancelled)return;
    flight.readUntil=flight.time+captionSeconds;
    flight.pendingCaption=null;
    caption(row);
  }
  function startFinalVoice(){
    watch.resetSilence();
    showFinalCaption();
  }
  function updateFlight(dt){
    // A cancellation can occur between frames, including during a lazy
    // decode. Resume only the unfinished turn on the same runway.
    const final=flight?.kind==='final' && flight;
    const pending=final && radio.pending?.();
    // Sample playback before busy() can cut it on this frame's alert.
    const wasSpeaking=final && radio.speaking?.();
    const radioBusy=final && radio.busy();
    const cancelled=final && (final.cancelled || (pending && !radioBusy));
    const finished=final && !cancelled && !radioBusy && final.index===final.rows.length-1;
    const step=final ? final.from+Math.max(0,final.index+(cancelled || radioBusy ? 0 : 1)) : 0;
    const event=watch.update(dt,!!flight && !finished,step,cancelled,wasSpeaking ?? radioBusy);
    if(event){
      if(flight?.kind==='final')clearTransmission();
      if(event.strip && !flight){
        flight=approachExchange(state.view,event);
        for(const row of flight.rows)radio.warm?.(row.role,row.line);
      }
    }
    if(!flight)return;
    const f=state.view;
    if(state.leaving || f.resets!==flight.resets || f.crashed || f.ditched || state.landing?.ending)return reset();
    if(state.paused || state.halted){radio.stop();return;}
    if(!(dt>0))return;
    if(f.onGround!==flight.landing){
      if(flight.index>=0)return reset();
      flight.time=0;
      return;
    }
    flight.time+=dt;
    // A silent engine can accept speech without ever firing onstart.
    // End the wait as a caption-only turn once the startup budget is spent.
    if(flight===final && final.pendingCaption && (!radioBusy || flight.time>radioStartSeconds)){
      if(radioBusy)radio.stop(false);
      showFinalCaption();
    }
    // Let the bounce window and the existing lift-off message pass.
    if(flight.index<0) {
      if(flight.time<(flight.landing?2.6:1.6))return;
      if(flight.trip && waitingForCrew(flight.time))return;
    } else if(((flight===final?radioBusy:radio.busy()) && flight.time<20) ||
        flight.time<(flight.readUntil??captionSeconds))return;
    if(flight.kind && (state.audio?.alertActive || waitingForCrew(flight.time)))return;
    const row=flight.rows[++flight.index];
    if(!row)return clearTransmission();
    if(flight.kind==='final' && !watch.canStart(flight.from+flight.index))return clearTransmission();
    flight.time=0;
    radio.stop();
    if(flight.kind==='final'){
      // An interrupted decode never aired. Publish its caption on actual
      // start, even if an alert cuts the source on the very next frame.
      const exchange=flight;
      exchange.pendingCaption=row;
      const accepted=radio.play(row.role,row.line,watch.addressed,()=>{exchange.cancelled=true;},
        startFinalVoice,watch.voiceEnded);
      if(!accepted && !watch.addressed())exchange.cancelled=true;
      if(!radio.pending?.() || radio.speaking?.()!==false)showFinalCaption();
    }else{
      caption(row);
      radio.play(row.role,row.line);
    }
  }
  function sync(t){
    if(!gates[t.phase] || t.aborting){
      if(owner)reset();
      return;
    }
    const arriving=t.lane?.inbound;
    const strip=t.leg?.strip || (arriving ? t.leg?.clearOf || t.lane.end : t.departure);
    const valid=t.phase==='push' ? Number.isFinite(t.path?.exit?.h) :
      t.phase==='inbound' ? arriving && t.stop?.ref :
      t.phase==='cross' ? t.leg?.phase==='cross' && t.leg.strip?.ident :
      t.phase==='vacate' ? arriving && strip?.ident && ['left','right'].includes(t.lane.turn) : strip?.ident;
    const segment=t.leg;
    if(!valid || (segment?.short && !segment.short.ident) || (segment?.clearOf && !segment.clearOf.ident) ||
        segment?.via?.some(r=>!r?.ident)){
      if(owner)reset();
      return;
    }
    // A navigation refresh can change an intermediate runway or move
    // the stop point without replacing the enclosing leg object.
    const crossings=segment?.via?.map(r=>r.ident).join(',');
    const end=t.phase==='push'?t.path?.exit:null;
    const ident=strip?.ident,code=strip?.airport||t.icao;
    if(t===owner && atc.phase===t.phase && end===exit && end?.h===heading && ident===runway && code===airport &&
        stand===t.stop?.ref && turn===t.lane?.turn && leg===segment && goal===segment?.goal &&
        short===segment?.short?.ident && via===crossings && clearOf===segment?.clearOf?.ident)return;
    reset();
    owner=t;exit=end;heading=end?.h;runway=ident;airport=code;
    stand=t.stop?.ref;turn=t.lane?.turn;leg=segment;
    goal=segment?.goal;short=segment?.short?.ident;via=crossings;clearOf=segment?.clearOf?.ident;
    atc=t.atc=exchange(t,state);
    radio.warm?.('Pilot',atc.request+' '+atc.readback);
    radio.warm?.(atc.role,atc.instruction);
  }
  function cancelTurn(started){
    // Keep silent captions usable. After a cut the pilot must explicitly
    // request the clearance again or repeat the interrupted readback.
    if(started && atc)atc.stage=atc.stage==='reading'?'reply':'idle';
  }
  function send(stage,role,line){
    atc.stage=stage;
    elapsed=0;
    // Count the spoken digits and phonetic letters. Multiple crossings
    // can take longer than ten seconds at 120 words per minute. Never
    // wait for this limit if the voice ended or only captions are active.
    voiceLimit=Math.min(18,Math.max(10,1+speakable(line).split(/\s+/).length/2));
    radio.play(role,line,undefined,cancelTurn);
  }
  function intercept(t,action){
    sync(t);
    if(action==='atc' || action==='atc-readback'){
      if(!atc || state.paused || state.halted || state.leaving)return true;
      if(action==='atc' && atc.stage==='idle'){
        if((t.phase==='push' && state.audio?.context && !state.audio.muted) || waitingForCrew(0)){
          atc.stage='standby';elapsed=0;
          standbyClock=state.audio.context?.currentTime;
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
  function update(t,dt){
    if(!t)return updateFlight(dt);
    if(flight?.trip===t){
      const f=state.view;
      if(t.phase!=='taxi' || t.aborting || t.stop?.ref!==flight.ref || !flight.current())reset();
      else if(flight.strips.some(r=>occupies(r,f.position,f.spec))){
        if(flight.index>=0)reset();
        else flight.time=0;
        return;
      }else return updateFlight(dt);
    }
    if(flight)reset();
    sync(t);
    if(!atc)return;
    if(state.paused || state.halted || state.leaving){radio.stop();return;}
    if(!(dt>0))return;
    if(atc.stage==='standby'){
      elapsed+=dt;
      // Allow for the pin delay even if the button preceded the first audio frame.
      if(elapsed>=.45 && !waitingForCrew(elapsed))send('calling','Pilot',atc.request);
      return;
    }
    if(atc.stage==='idle' || atc.stage==='reply' || atc.cleared)return;
    elapsed+=dt;
    // Give captions minimum reading time even with no local English voice.
    // A stuck platform utterance cannot block a phase indefinitely.
    if(radio.busy()){
      if(elapsed<Math.max(voiceLimit,radio.grace?.()||0))return;
      // Any interrupted voice, including the pilot's initial request,
      // needs the same retry as a speech error. Captions can time out.
      if(radio.speaking?.())return radio.stop();
    }
    if(elapsed<(atc.stage==='calling'?1.9:1.3))return;
    radio.stop(false);
    if(atc.stage==='calling')send('receiving',atc.role,atc.instruction);
    else if(atc.stage==='receiving')atc.stage='reply';
    else if(atc.stage==='reading'){atc.stage='clear';atc.cleared=true;}
  }
  return {update,intercept,reset,announce,observeExit,goAround:watch.goAround};
}

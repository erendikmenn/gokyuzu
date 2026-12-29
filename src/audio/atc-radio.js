import { assembleSpeech, loadBank, transmit } from './atc-bank.js';

const fallbackMs=1700,lateDecodeMs=650;
export const radioStartSeconds=(fallbackMs+lateDecodeMs)/1000;
const defaultVolumes={master:1,voice:1};

// Local voices only. An unavailable, blocked or silent speech engine must
// never hold the aircraft or send flight information to a remote service.
const alphabet='Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
const digits='zero one two three four five six seven eight niner'.split(' ');
const spell=s=>[...s].map(c=>digits[c] || alphabet[c.charCodeAt(0)-65]).join(' ');
export function speakable(text) {
  return text.replace(/\brunway (\d{1,2})([LRC]?)\b/gi,(_,n,side)=>
    'runway '+spell(n)+({L:' left',R:' right',C:' center'}[side.toUpperCase()]||''))
    // Separate identifier groups (stand K-1) before spelling produces X-ray.
    .replace(/([A-Z0-9])-(?=[A-Z0-9])/g,'$1 ')
    .replace(/\b[A-Z0-9]{1,8}\b/g,spell);
}

// Keep the ICAO on the caption and chart. Where a full spoken pilot
// address is available, load only the relevant side of the exchange.
// A missing optional take falls back to spelling the entire identifier.
export const spokenStations={
  EDDF:'Frankfurt', EGKK:'Gatwick', EDDH:'Hamburg', EDDM:'Munich',
  LTBS:'Dalaman', LTAI:'Antalya', LTAC:'Ankara', LTBJ:'Izmir',
  KEWR:'Newark', KORD:'O\'Hare', KSEA:'Seattle', KATL:'Atlanta',
  KIAD:'Dulles', KMCI:'Kansas City', LEMD:'Madrid', LEBL:'Barcelona',
  LOWW:'Vienna', LSZH:'Zurich', EHAM:'Schiphol', OMDB:'Dubai',
  WSSS:'Changi', VHHH:'Hong Kong',
};
export function stationFor(role,text) {
  if(role!=='Pilot')return;
  const m=/(?:^|[,.]\s*)([A-Z]{4}) (Ground|Tower)(?=[,.]|$)/.exec(text);
  if(m && Object.hasOwn(spokenStations,m[1]))return m[2];
}

// The longest voice in the lazy apron bank is 3.14 s. Keep a short guard
// for PTT tails without importing the sound bank before the first service.
const apronVoice=e=>e.kind==='apron-voice';
export function apronSpeaking(audio) {
  if(!audio?.context || audio.muted)return false;
  const last=audio.trace?.findLast?.(apronVoice);
  return !!last && audio.context.currentTime-last.t<3.4;
}

function volume(state,env) {
  const audio=state.audio;
  if(!audio || audio.muted || state.userMuted || state.paused || state.halted || state.leaving ||
    env.document?.hidden || (audio.context?.state && audio.context.state!=='running') ||
    audio.alertActive || apronSpeaking(audio))return 0;
  const gain=audio.radioVoiceGain;
  if(gain!=null)return .85*gain;
  if((audio.alertPrefs?.voice||'all')!=='all')return 0;
  const {master=1,voice=1}=audio.volumes||defaultVolumes;
  return .85 * (master*voice)**2;
}

// A stale decode or onend signal never releases the next taxi plan.
// With incomplete records, speak the complete text via a local voice.
export function createATCRadio(state,env=globalThis,readBank=loadBank) {
  const takes=new Map();
  let current=null;
  function release(call,cancelled=false){
    if(current!==call)return;
    // A late timeout or synthesis error can race an alert before the next
    // update. Only a still-valid silent turn may fall back to a caption.
    if(!cancelled && !call.started && !valid(call))cancelled=true;
    current=null;
    if(call.timer)env.clearTimeout(call.timer);
    if(call.utterance)call.utterance.onstart=call.utterance.onend=call.utterance.onerror=null;
    env.document?.removeEventListener?.('visibilitychange',stop);
    env.removeEventListener?.('pagehide',stop);
    // A cut ends the voice now. A late onended cannot extend a buffer
    // past its last sample. A cancelled decode never occupied airtime.
    if(call.started && call.clock)call.onStop?.(call.clock,Math.min(call.clock.currentTime,call.endsAt));
    if(cancelled)call.onCancel?.(call.started);
  }
  function stop(cancelled=true){
    const call=current;
    if(!call)return;
    release(call,cancelled);
    try { call.cancel?.(); } catch { /* browser may already be closing */ }
  }
  function valid(call){
    return state.audio===call.audio && volume(state,env)===call.level && (!call.guard || call.guard());
  }
  function started(call,duration=Infinity){
    if(current!==call || call.started)return;
    call.started=true;
    call.clock=call.audio.context;
    if(call.clock)call.endsAt=call.clock.currentTime+duration;
    call.onStart?.();
  }
  function local(call,waiting=false){
    if(current!==call)return false;
    if(call.timer)env.clearTimeout(call.timer);
    call.timer=null;
    if(!valid(call)){stop();return false;}
    const synth=env.speechSynthesis;
    try {
      if(synth && !synth.speaking && !synth.pending && !synth.paused) {
        const voices=synth.getVoices().filter(v=>v.localService && /^en(?:[-_]|$)/i.test(v.lang));
        if(voices.length) {
          const u=call.utterance=new env.SpeechSynthesisUtterance(call.spoken);
          const index=call.role==='Pilot'?0:call.role==='Ground'?1:2;
          const voice=voices[index]||voices[1]||voices[0];
          u.voice=voice;u.lang=voice.lang;u.volume=call.level;
          u.rate=1.03;u.pitch=[.92,1.06,1][index];
          u.onstart=()=>{
            if(current!==call)return;
            if(!valid(call))return stop();
            started(call);
          };
          u.onend=()=>release(call);
          // A failed startup can use the caption. A partial clearance
          // must be heard again before the pilot can acknowledge it.
          u.onerror=()=>release(call,call.started);
          call.cancel=()=>synth.cancel();
          synth.speak(u);
          return true;
        }
      }
    } catch { /* captions still work */ }
    // If no local English voice can speak, allow an already in-flight
    // recording a final bounded interval, with the same cancellation guard.
    if(waiting && current===call && valid(call)){
      call.timer=env.setTimeout(()=>release(call),lateDecodeMs);
      return true;
    }
    // Missing audio is a caption-only turn. It must not re-queue itself.
    release(call);
    return false;
  }
  function canRecord(){
    const a=state.audio;
    return !!(a?.input && a.context?.createBuffer && env.OfflineAudioContext && env.atob && env.setTimeout);
  }
  function warm(role,text=''){
    if(canRecord() && volume(state,env))void readBank(role,env,speakable(text),stationFor(role,text));
  }
  function play(role,text,guard,onCancel,onStart,onStop) {
    const level=volume(state,env);
    if(!level || current || (guard && !guard()))return false;
    const call=current={role,guard,onCancel,onStart,onStop,started:false,spoken:speakable(text),level,audio:state.audio};
    env.document?.addEventListener?.('visibilitychange',stop);
    env.addEventListener?.('pagehide',stop);
    if(!canRecord())return local(call);
    call.timer=env.setTimeout(()=>local(call,true),fallbackMs);
    readBank(role,env,call.spoken,stationFor(role,text)).then(bank=>{
      if(current!==call || !call.timer)return;
      env.clearTimeout(call.timer);
      call.timer=null;
      if(!busy())return;
      const take=takes.get(role)??0;
      const buffer=assembleSpeech(call.audio.context,call.spoken,bank,take);
      if(!buffer)return local(call);
      // Recheck both the deadline and channel priority after PCM assembly.
      if(current!==call)return;
      if(!valid(call))return stop();
      takes.set(role,(take+1)%3);
      call.grace=buffer.duration+2.2;
      call.cancel=transmit(call.audio,role,buffer,()=>release(call));
      started(call,buffer.duration);
    }).catch(()=>{
      // The timeout may already have handed the line to the local engine.
      if(!call.utterance && !call.started)local(call);
    });
    return true;
  }
  function busy(){
    if(current && !valid(current))stop();
    return !!current;
  }
  const grace=()=>current?.utterance?18:current?.grace||0;
  // A pending decode or queued utterance owns the channel but is still silent.
  return {play,stop,busy,warm,grace,pending:()=>!!current,speaking:()=>!!current?.started};
}

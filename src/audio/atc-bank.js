import { loadCode } from '../core/load-code.js';
import { createAirband } from './airband.js';

const loaders = {
  Pilot: () => loadCode(() => import('./atc-pilot-bank.js')),
  Ground: () => loadCode(() => import('./atc-ground-bank.js')),
  Tower: () => loadCode(() => import('./atc-tower-bank.js')),
  PilotSide: () => loadCode(() => import('./atc-pilot-parallel-bank.js')),
  GroundSide: () => loadCode(() => import('./atc-ground-parallel-bank.js')),
  TowerSide: () => loadCode(() => import('./atc-tower-parallel-bank.js')),
  PilotTower: () => loadCode(() => import('./atc-pilot-tower-stations.js')),
  PilotGround: () => loadCode(() => import('./atc-pilot-ground-stations.js')),
  PilotLanding: () => loadCode(() => import('./atc-pilot-landing-bank.js')),
  TowerLanding: () => loadCode(() => import('./atc-tower-landing-bank.js'))
};
const rate=24000;
const banks=new Map();

// The clock for a cue is always the recorded mono sample clock, even on
// 96 kHz devices. Keep the decoded banks in this smaller representation.
async function decode(role,env) {
  const load=loaders[role];
  if(!Object.hasOwn(loaders,role))return null;
  const {mp3,cues}=await load();
  const u=env.atob(mp3),bytes=new Uint8Array(u.length);
  for(let i=0;i<u.length;i++)bytes[i]=u.charCodeAt(i);
  const ctx=new env.OfflineAudioContext(1,1,rate);
  const buffer=await ctx.decodeAudioData(bytes.buffer);
  if(buffer.sampleRate!==rate || buffer.numberOfChannels!==1)throw Error('Radio format');
  const pcm=buffer.getChannelData(0);
  // Browsers differ on whether MP3 encoder delay is removed. Align the
  // hidden calibration pulse (sample 1200), never include it in a call.
  let first=0;
  while(first<3500 && Math.abs(pcm[first])<.13)first++;
  const offset=first-1201;
  if(first===3500 || offset< -20 || Object.values(cues).some(([p,n])=>p+offset<3800 || p+n+offset>pcm.length))
    throw Error('Incomplete radio bank');
  return {cues,pcm,offset};
}

function read(role,env) {
  if(!banks.has(role))banks.set(role,decode(role,env).catch(()=>{
    banks.delete(role);
    return null;
  }));
  return banks.get(role);
}

// One natural take per parallel runway. Keep the extra recordings out
// of startup and unsuffixed calls. The core bank can speak each word if
// the additional module is unavailable or still loading over a slow link.
export async function loadBank(role,env=globalThis,spoken='',address) {
  const base=read(role,env);
  const side=/\brunway\s+\w+\s+\w+\s+(left|right|center)\b/i.test(spoken) && read(role+'Side',env);
  // Landing phrases are required for the whole call. Never play a
  // fragment such as a callsign and runway without its clearance.
  const final=/\b(on final|cleared to land|going around|roger)\b/i.test(spoken);
  const speech=final && read(role+'Landing',env);
  const station=role==='Pilot' && (address==='Tower'||address==='Ground') && read(role+address,env);
  if(!side && !speech && !station)return base;
  // Optional voices must not extend a slow mandatory decode. Start
  // their shared budget at request time, alongside the core and landing
  // tracks. Keep either if it finishes before we have to speak.
  let extra,named;
  if(side || station){
    let timer;
    const optional=Promise.all([
      side && side.then(value=>{extra=value;}),
      station && station.then(value=>{named=value;}),
    ]);
    await Promise.race([optional,new Promise(ok=>{timer=env.setTimeout(ok,420);})]);
    env.clearTimeout(timer);
  }
  const landing=await speech, core=await base;
  if(!core || (final && !landing))return null;
  return {...core,landing,extra,named};
}

// Longest matching phrases keep the pilot's cadence intact. A clearance
// is atomic — one unknown token discards the whole recorded line.
export function planSpeech(spoken,cues,parallel,take=0,approach,stations) {
  const parts=[];
  let gap=.052;
  for(const clause of spoken.toLowerCase().split(/[,.]/)) {
    // Only replace an entire address clause. Never substitute phonetic
    // letters inside a stand, crossing, callsign or readback.
    if(stations && Object.hasOwn(stations,clause.trim())){
      const [p,n]=stations[clause.trim()];
      parts.push({p,n,named:true,space:Math.round(gap*rate)});
      gap=.098;
      continue;
    }
    const words=clause.trim().split(/\s+/).filter(Boolean);
    for(let i=0;i<words.length;) {
      let count=Math.min(10,words.length-i),key,extra=false,landing=false;
      while(count) {
        key=words.slice(i,i+count).join(' ');
        if(parallel && Object.hasOwn(parallel,key)){extra=true;break;}
        if(approach && Object.hasOwn(approach,key)){landing=true;break;}
        if(Object.hasOwn(cues,key))break;
        count--;
      }
      if(!count)return null;
      const sheet=extra?parallel:landing?approach:cues;
      // Alternate complete callsigns, never a runway, direction or digit.
      const alt=key+'@'+take;
      const [p,n]=sheet[take && Object.hasOwn(sheet,alt)?alt:key];
      parts.push({p,n,extra,landing,space:Math.round(gap*rate)});
      gap=.012;
      i+=count;
    }
    gap=.098;
  }
  if(!parts.length)return null;
  const length=parts.reduce((v,s)=>v+s.n+s.space,Math.round(.112*rate));
  return length>rate*19 ? null : {length,parts};
}

export function assembleSpeech(ctx,spoken,bank,take=0) {
  if(!bank)return null;
  const plan=planSpeech(spoken,bank.cues,bank.extra?.cues,take,bank.landing?.cues,bank.named?.cues);
  if(!plan)return null;
  const buffer=ctx.createBuffer(1,plan.length,rate),out=buffer.getChannelData(0);
  let cursor=0;
  for(const {p,n,space,extra,landing,named} of plan.parts) {
    const source=named?bank.named:extra?bank.extra:landing?bank.landing:bank;
    const first=p+source.offset;
    cursor+=space;
    out.set(source.pcm.subarray(first,first+n),cursor);
    cursor+=n;
  }
  return buffer;
}

const receivers=new WeakMap();
export function transmit(audio,role,buffer,done) {
  const ctx=audio.context;
  if(!receivers.has(ctx))receivers.set(ctx,createAirband(ctx));
  const {filter,radio}=receivers.get(ctx);
  const pilot=role==='Pilot';
  const hp=filter('highpass',pilot?290:405),lp=filter('lowpass',pilot?3840:3210);
  const source=ctx.createBufferSource(), level=ctx.createGain();
  const track={source,level};
  source.buffer=buffer;
  level.gain.value=.81*(audio.volumes?.voice??1)**2;
  source.connect(hp);
  radio(track,hp,lp,buffer.duration,!pilot);
  lp.connect(level).connect(audio.input);
  let closed=false;
  function finish(cut) {
    if(closed)return;
    closed=true;
    source.onended=null;
    if(cut) {
      try {source.stop();} catch {}
      try {track.radio.squelch.stop();} catch {}
    }
    for(const node of [source,level,hp,lp,...track.radio.nodes])node.disconnect();
    audio.radioEvent?.(role,{cut});
    done();
  }
  source.onended=()=>finish(false);
  try {
    source.start();
    audio.radioEvent?.(role,{duration:buffer.duration});
  } catch(e) {finish(true);throw e;}
  return ()=>finish(true);
}

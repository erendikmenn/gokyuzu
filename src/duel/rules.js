// Local, score-based aerial tag. Positions are in the game's existing world frame.
// No calls to the player's flight model: a duel can observe flight but never apply damage.
import { $t } from '../i18n/index.js';
export const AIRFRAMES = { f16: 'F-16C', f22: 'F-22A', nf5: 'NF-5A', kaan: 'KAAN', f35: 'F-35A', f4: 'F-4E 2020' };
export const PILOTS = {
  easy:   { name:'Lodos', level:$t('Çaylak'), turn:.56, pace:.94, arc:17, charge:.47, danger:2.25, breakTime:4.4, grace:6 },
  normal: { name:'Poyraz', level:'Pilot', turn:.78, pace:1.04, arc:13, charge:.62, danger:1.6, breakTime:3.4, grace:4.8 },
  hard:   { name:'Bora', level:$t('As'), turn:1.02, pace:1.15, arc:10, charge:.74, danger:1.18, breakTime:2.8, grace:3.5 }
};
export const LIMIT=120, GOAL=5, STEP=1/60, RANGE=1100, SHIELD_REST=24;
export const RECOVERY=1.8, EXTRA=30;
export const DEG=Math.PI/180;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const relative=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Pick a pattern by pass, not by global RNG state. Taking a shield or a
// detour doesn't change what the following pass will look like on replay.
const patterns = [
  { weave:1,   tempo:1,    duration:1,    lane:1 },
  { weave:.82, tempo:1.18, duration:.93,  lane:1.15 },
  { weave:.92, tempo:.87,  duration:1.08, lane:.94 },
  { weave:.74, tempo:1.1,  duration:1.04, lane:1.23 },
  { weave:.95, tempo:1.07, duration:.98,  lane:.84 }
];
const laneWidth={ easy:30, normal:78, hard:124 };
function pattern(seed, pass) {
  let n = Math.imul(seed,0x9e3779b1) ^ Math.imul(pass,0x85ebca77);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return patterns[((n ^ (n >>> 16)) >>> 0) % patterns.length];
}
export function roundNumber(value) {
  const n=Number(value);
  return Number.isInteger(n) && n>=1 && n<=9999 ? n : 1;
}
export function newRound(current, random = Math.random()) {
  const index=roundNumber(current);
  // Sample all other round numbers with one draw, even at the wrap.
  const pick=1+Math.floor(random*9998);
  return pick>=index ? pick+1 : pick;
}

export function duelChoice(map, aircraft, difficulty) {
  const ist=map!=='sf';
  const jet=Object.hasOwn(AIRFRAMES,aircraft)?aircraft:'f16';
  const level=Object.hasOwn(PILOTS,difficulty)?difficulty:'normal';
  const spawn=ist
    ? {id:'IST-DUEL',name:$t('İstanbul Boğazı'),x:1550,z:1340,heading:46*DEG,altitude:1150}
    : {id:'SF-DUEL',name:$t('San Francisco Körfezi'),x:1240,z:-15800,heading:330*DEG,altitude:1150};
  return {map:ist?'ist':'sf',aircraftId:jet,spawnId:spawn.id,spawn,level};
}

export function createMatch(level='normal',seed=1) {
  if (!Object.hasOwn(PILOTS,level)) level='normal';
  const pilot=PILOTS[level];
  seed=roundNumber(seed);
  return {pilot, level, seed, tick:0, pass:0, pattern:pattern(seed,0), elapsed:0, score:0, rivalScore:0, playerMeter:0, rivalMeter:0,
    evades:0, escaped:false, cue:'', serial:0, pendingTime:0, floor:0,
    cooldown:0, shield:0, rest:0, saves:0, distance:0, inRing:false, threatened:false, phase:'pass', age:0, side:seed%2?1:-1,
    course:0, altitude:0, event:0, last:'', result:null, combo:0, bestCombo:0, bonusTime:false,
    bot:{x:0,y:0,z:0,heading:0,pitch:0,roll:0,speed:175}};
}

export function launchMatch(s,p) {
  const a=p.heading, b=s.bot;
  s.course=a;
  s.altitude=p.y;
  // Leave enough of the opening circle visible to score at both spawn speeds.
  const offset=Math.min(21,s.pilot.arc*1.4)*s.side;
  b.x=p.x+Math.sin(a)*206+Math.cos(a)*offset;
  b.y=p.y+21;
  b.z=p.z-Math.cos(a)*206+Math.sin(a)*offset;
  b.heading=a; b.speed=clamp(p.speed,150,210);
}

function change(s,phase) {
  s.phase=phase; s.age=0;
  if (phase==='break') {s.side*=-1; s.course=s.bot.heading; }
  if (phase==='pass') s.pattern=pattern(s.seed,++s.pass);
}

// Bounded steering, with a visible change in bank before each reversal. The pilot
// alternates a crossing pass, a breakaway, a return to the arena and a chase.
// Positions are integrated continuously, including when the player changes camera.
function steer(s,p,dt,floor) {
  const b=s.bot, cfg=s.pilot;
  const dx=p.x-b.x, dz=p.z-b.z, gap=Math.hypot(dx,dz);
  s.age+=dt;
  const sh=Math.sin(p.heading), ch=Math.cos(p.heading);
  const ahead=dz*ch-dx*sh;
  if (gap>1650 && s.phase!=='return') change(s,'return');
  if (s.phase==='return' && gap<820) change(s,ahead>0?'pass':'chase');
  if (s.phase==='pass' && (s.age>cfg.grace || (s.last==='you' && s.cooldown>1.1))) change(s,'break');
  if (s.phase==='break' && s.age>cfg.breakTime*s.pattern.duration) change(s,'chase');
  if (s.phase==='chase' && (s.age>8.8 || gap<85 || (s.last==='bot' && s.cooldown>1.1))) change(s,'cross');
  if (s.phase==='cross' && (ahead>194 || s.age>12)) change(s,'pass');
  const t=s.age;
  const playerSpeed=clamp(p.speed,110,350);
  let yaw, speed, height;
  if (s.phase==='pass') {
    const {weave,tempo}=s.pattern;
    yaw=p.heading + s.side*(.145*weave*Math.sin(t*1.5*tempo)+.028);
    speed=playerSpeed*(gap<210?1.08:.94);
    height=p.y+25+Math.sin(t*1.35*tempo)*24*weave*Math.min(1,cfg.arc/13);
  } else if (s.phase==='cross') {
    // After a chase, sweep back through the player's field of view. No teleporting.
    const lead=445, side=s.side*laneWidth[s.level]*s.pattern.lane;
    yaw=Math.atan2(dx+sh*lead+ch*side,-dz+ch*lead-sh*side);
    speed=clamp(playerSpeed*1.76,260,465);
    height=p.y+42;
  } else if (s.phase==='break') {
    yaw=s.course + s.side*Math.min(2.2,t*cfg.turn*1.12+.2);
    speed=playerSpeed*.94; height=s.altitude+Math.sin(t*.9)*110;
  } else {
    yaw=Math.atan2(dx,-dz);
    height=p.y+Math.sin(t*1.4+s.side)*(s.phase==='return'?18:32);
    speed=s.phase==='return' ? Math.max(260,playerSpeed*1.24) :
      clamp(playerSpeed*cfg.pace+(gap-275)*.17,113,345);
  }
  height=clamp(height,Math.max(365,floor+180),6400);
  const rate=s.phase==='return'||s.phase==='cross' ? 1.04 : cfg.turn;
  const turn=clamp(relative(yaw-b.heading)*2.6,-rate,rate);
  b.heading=relative(b.heading+turn*dt);
  b.roll+=(-turn*1.15-b.roll)*(1-Math.exp(-4*dt));
  b.pitch+=(clamp((height-b.y)*.004,-.42,.42)-b.pitch)*(1-Math.exp(-2.8*dt));
  b.speed+=(speed-b.speed)*(1-Math.exp(-1.6*dt));
  const d=b.speed*dt, spread=d*Math.cos(b.pitch);
  b.x+=Math.sin(b.heading)*spread;
  b.z-=Math.cos(b.heading)*spread;
  b.y+=Math.sin(b.pitch)*d;
}

function cue(s,kind) { s.serial++; s.cue=kind; }

function end(s,reason) {
  const winner=reason==='crash'?'bot':s.score>s.rivalScore?'you':s.score<s.rivalScore?'bot':'draw';
  s.result={winner,reason,score:s.score,rivalScore:s.rivalScore,seconds:s.elapsed,bestCombo:s.bestCombo,
    evades:s.evades,saves:s.saves,seed:s.seed};
  s.inRing=s.threatened=false;
}

export function tag(s,by) {
  if (s.cooldown>0 || s.result) return;
  if (by==='you') { s.score++; s.combo++; s.bestCombo=Math.max(s.bestCombo,s.combo); }
  else {s.rivalScore++;s.combo=0;}
  s.playerMeter=s.rivalMeter=0; s.event++;s.last=by;
  cue(s,'point');
  s.cooldown=RECOVERY; s.inRing=s.threatened=false;
  s.altitude=s.bot.y;
  if (s.score===GOAL || s.rivalScore===GOAL || s.bonusTime) end(s,s.bonusTime?'golden':'points');
}

// This is a pure game power-up. Using it at the right moment also earns a save.
export function shield(s) {
  if (s.rest>0 || s.result) return false;
  if (s.rivalMeter>.2) {s.saves++;cue(s,'save');}
  s.rivalMeter=0; s.shield=2.4; s.rest=SHIELD_REST;
  if(s.phase==='chase') change(s,'cross');
  return true;
}

// A game of light tags. The forward vector is the aircraft's, independent of free look.
// A full meter earns one point. The shared recovery window also clears both meters.
export function stepMatch(s,p,pressed,dt=STEP,floor=0) {
  if (s.result) return;
  if (p.crashed) {end(s,'crash');return;}
  s.tick++;
  s.elapsed+=dt;
  s.cooldown=Math.max(0,s.cooldown-dt);
  s.shield=Math.max(0,s.shield-dt);
  s.rest=Math.max(0,s.rest-dt);
  steer(s,p,dt,floor);
  const b=s.bot, dx=b.x-p.x, dy=b.y-p.y, dz=b.z-p.z;
  const distance=s.distance=Math.hypot(dx,dy,dz);
  const near=distance>26 && distance<=RANGE && s.cooldown<=0;
  const along=dx*p.fx+dy*p.fy+dz*p.fz;
  const facing=(dz*Math.cos(b.heading)-dx*Math.sin(b.heading))*Math.cos(b.pitch)-dy*Math.sin(b.pitch);
  s.inRing=near && along>distance*Math.cos(s.pilot.arc*DEG);
  const previous=s.threatened;
  s.threatened=near && !s.shield && s.phase==='chase' && facing>distance*Math.cos(16*DEG);
  // Recognise breaking a sustained streak once. Phase changes, a shield
  // and recovery after a point cannot earn the same accolade.
  if (previous && !s.threatened && s.phase==='chase' && near && !s.shield && s.rivalMeter>=.5) {
    s.escaped=true;
  }
  s.playerMeter=clamp(s.playerMeter+(pressed && s.inRing?dt/s.pilot.charge:-dt*1.7),0,1);
  s.rivalMeter=clamp(s.rivalMeter+(s.threatened?dt/s.pilot.danger:-dt*1.25),0,1);
  if (s.escaped) {
    if (s.threatened || s.shield || s.phase!=='chase' || !near) s.escaped=false;
    else if (s.rivalMeter<.15) { s.escaped=false; s.evades++; cue(s,'evade'); }
  }
  if(s.playerMeter>=1) tag(s,'you');
  else if(s.rivalMeter>=1) tag(s,'bot');
  if (!s.result && s.elapsed+1e-6>=LIMIT) {
    if(s.score!==s.rivalScore) end(s,'time');
    else if(s.elapsed+1e-6>=LIMIT+EXTRA) end(s,'tie');
    else if (!s.bonusTime) {s.bonusTime=true;cue(s,'golden');}
  }
}

// Use simulation ticks for both the rival and terrain reads. No frame-rate
// dependent timer drift and no catch-up after switching tabs.
export function stepFrame(s, dt, readPlayer, pressed, sampleFloor) {
  if (s.result || !(dt>0)) return;
  s.pendingTime=Math.min(.15,s.pendingTime+dt);
  while (s.pendingTime+1e-9>=STEP && !s.result) {
    if (s.tick%15===0) s.floor=sampleFloor(s.bot);
    stepMatch(s,readPlayer(s.elapsed),pressed(s.elapsed),STEP,s.floor);
    s.pendingTime=Math.max(0,s.pendingTime-STEP);
  }
}

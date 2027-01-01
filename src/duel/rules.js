// Local duel in world coordinates. Combat never mutates the player's flight model.
import { station, tickStation, track, ready, launch, dispense, flyShot, RANGE, MIN_RANGE, HEALTH, IR_DAMAGE, cannon } from './engagement.js';
import { $t } from '../i18n/index.js';
export const AIRFRAMES = { f16: 'F-16C', f22: 'F-22A', kaan: 'KAAN', f35: 'F-35A', f4: 'F-4E 2020' };
export const PILOTS = {
  easy:   { name:'Lodos', level:$t('Çaylak'), turn:.56, pace:.94, arc:17, charge:.47, danger:2.25, breakTime:4.4, grace:6 },
  normal: { name:'Poyraz', level:'Pilot', turn:.78, pace:1.04, arc:13, charge:.62, danger:1.6, breakTime:3.4, grace:4.8 },
  hard:   { name:'Bora', level:$t('As'), turn:1.02, pace:1.15, arc:10, charge:.74, danger:1.18, breakTime:2.8, grace:3.5 }
};
export const STEP=1/60;
export const DEG=Math.PI/180;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const relative=a=>Math.atan2(Math.sin(a),Math.cos(a));

// Pick a pattern by pass, not by global RNG state. Using a flare or a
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

export function createMatch(level='normal',seed=1,ammo='limited') {
  if (!Object.hasOwn(PILOTS,level)) level='normal';
  const pilot=PILOTS[level];
  seed=roundNumber(seed);
  const unlimited=ammo==='unlimited';
  return {pilot, level, seed, unlimited, tick:0, pass:0, pattern:pattern(seed,0), elapsed:0,
    you:station(unlimited), enemy:station(unlimited), launchIn:0, cue:'', serial:0, pendingTime:0, floor:0,
    get score(){return HEALTH-this.enemy.hp;}, get rivalScore(){return HEALTH-this.you.hp;},
    distance:0, inScan:false, threatened:false, phase:'pass', age:0, side:seed%2?1:-1,
    course:0, altitude:0, result:null, combo:0, bestCombo:0,
    bot:{x:0,y:0,z:0,heading:0,pitch:0,roll:0,speed:175}};
}

export function launchMatch(s,p) {
  const a=p.heading, b=s.bot;
  s.course=a;
  s.altitude=p.y;
  // A clear initial radar contact, with time to read the HUD before the break.
  const offset=Math.min(21,s.pilot.arc*1.4)*s.side;
  b.x=p.x+Math.sin(a)*520+Math.cos(a)*offset;
  b.y=p.y+21;
  b.z=p.z-Math.cos(a)*520+Math.sin(a)*offset;
  b.heading=a; b.speed=clamp(p.speed,150,210);
  s.distance=Math.hypot(b.x-p.x,b.y-p.y,b.z-p.z);
}

function change(s,phase) {
  s.phase=phase; s.age=0;
  if (phase==='break') {s.side*=-1; s.course=s.bot.heading; s.altitude=s.bot.y; }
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
  if (s.phase==='pass' && s.age>cfg.grace) change(s,'break');
  if (s.phase==='break' && s.age>cfg.breakTime*s.pattern.duration) change(s,'chase');
  const pursuit=!s.enemy.missiles || p.speed<150 ? 13.5 : 8.8;
  if (s.phase==='chase' && (s.age>pursuit || gap<45)) change(s,'cross');
  if (s.phase==='cross' && (ahead>194 || s.age>12)) change(s,'pass');
  const t=s.age;
  const playerSpeed=Math.max(110,p.speed);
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
    speed=clamp(playerSpeed*1.76,260,Math.max(465,playerSpeed+105));
    height=p.y+42;
  } else if (s.phase==='break') {
    yaw=s.course + s.side*Math.min(2.2,t*cfg.turn*1.12+.2);
    speed=playerSpeed*.94; height=s.altitude+Math.sin(t*.9)*110;
  } else {
    yaw=Math.atan2(dx,-dz);
    // A dry rack means a committed gun pass. Settle on the target
    // instead of weaving the muzzle above and below it on every burst.
    const returning=s.phase==='return';
    height=p.y+Math.sin(t*1.4+s.side)*(returning?18:s.enemy.missiles?32:5);
    // Fixed speed caps used to strand the rival outside cannon range
    // when the player flew straight at high throttle.
    speed=returning ? Math.max(260,playerSpeed*1.24) :
      clamp(playerSpeed*Math.max(cfg.pace,.99)+(gap-275)*.17,113,Math.max(345,playerSpeed+85));
  }
  // Reduce the look-ahead clearance for a low pass instead of holding
  // a fixed altitude above sea level far above the target.
  const clearance=clamp((p.y-floor)*.6,30,180);
  height=Math.max(floor+clearance,height);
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
  const winner=reason==='empty' || (!s.you.hp && !s.enemy.hp) ? 'draw' : !s.you.hp ? 'bot' : 'you';
  s.result={winner,reason,score:s.score,rivalScore:s.rivalScore,seconds:s.elapsed,bestCombo:s.bestCombo,
    evades:s.you.evades,saves:s.you.saves,shots:s.you.fired,rounds:s.you.spent,strikes:s.you.strikes,seed:s.seed};
  s.inScan=s.threatened=false;
  s.you.shot=s.enemy.shot=null;
  s.you.trigger=s.enemy.trigger=false;
}

export function trigger(s,down) {
  if (s.result) return;
  if (down && !s.you.trigger) s.you.tap=true;
  s.you.trigger=down;
}

export function fire(s,p) {
  if (s.result || !launch(s.you,p,s.bot,s.distance)) return false;
  cue(s,'launch');
  return true;
}

export function flare(s,p) {
  const before=s.you.saves;
  if (s.result || !dispense(s.you,s.enemy.shot,p)) return false;
  cue(s,s.you.saves>before?'save':'flare');
  return true;
}

function engage(s,p,dt) {
  const {you,enemy,bot:b}=s;
  tickStation(you,dt); tickStation(enemy,dt);
  const dx=b.x-p.x, dy=b.y-p.y, dz=b.z-p.z;
  const distance=s.distance=Math.hypot(dx,dy,dz);
  const near=distance>=MIN_RANGE && distance<=RANGE;
  const along=dx*p.fx+dy*p.fy+dz*p.fz;
  const facing=(dz*Math.cos(b.heading)-dx*Math.sin(b.heading))*Math.cos(b.pitch)-dy*Math.sin(b.pitch);
  // Capture close to the nose. Once tracking, allow a wider turn
  // before dropping the contact and returning to search.
  const arc=s.pilot.arc * (you.lock===1 ? 1.5 : .65);
  s.inScan=near && along>distance*Math.cos(arc*DEG);
  s.threatened=near && s.phase==='chase' && facing>distance*Math.cos(18*DEG);
  const previous=enemy.lock;
  track(you,s.inScan,dt,s.pilot.charge);
  track(enemy,s.threatened,dt,s.pilot.danger);
  if (previous>.6 && !enemy.lock && s.phase==='chase' && !enemy.shot) {
    you.evades++; cue(s,'evade');
  }
  // The warning has a second, hard-lock stage. Turning away before launch
  // cancels the countdown. The first incoming seeker never appears unannounced.
  s.launchIn=ready(enemy)?s.launchIn+dt:0;
  if (s.launchIn>=.8) {
    launch(enemy,b,p,distance);
    s.launchIn=0;
    cue(s,'incoming');
  }
  // Seeded pilot discipline. Lodos saves his dispensers, Poyraz and Bora
  // can defeat one of three or two shots. Both must wait between salvos.
  const every=s.level==='hard'?2:3;
  if (you.shot && !you.shot.diverted && !you.shot.lost && you.shot.age>.9 &&
      s.level!=='easy' && (you.fired+s.seed)%every===0 && dispense(enemy,you.shot,b)) cue(s,'decoy');
  const out=flyShot(you,b,dt), incoming=flyShot(enemy,p,dt);
  if (out==='miss') cue(s,'miss');
  if (incoming==='miss') {you.evades++;cue(s,'evade');}
  // The rival fires short aimed bursts after its first missile pass, or
  // uses the gun alone at close range when its missile rack runs dry.
  const burstTime=s.level==='hard' ? .4 : s.level==='normal' ? .3 : .2;
  const gunPass=s.age>5.6 || !enemy.missiles || distance<MIN_RANGE;
  enemy.trigger=s.phase==='chase' && gunPass && distance<780 &&
    facing>distance*.992 && s.age%1.4<burstTime;
  const cp=Math.cos(b.pitch);
  const given=cannon(you,p,p.fx,p.fy,p.fz,b)+(out==='hit'?IR_DAMAGE:0);
  const taken=cannon(enemy,b,Math.sin(b.heading)*cp,Math.sin(b.pitch),-Math.cos(b.heading)*cp,p)+
    (incoming==='hit'?IR_DAMAGE:0);
  if (given) {
    enemy.hp=Math.max(0,enemy.hp-given);
    s.combo++;s.bestCombo=Math.max(s.bestCombo,s.combo);
    if (out==='hit') cue(s,'hit');
  }
  if (taken) {
    you.hp=Math.max(0,you.hp-taken);
    s.combo=0;
    if (incoming==='hit') cue(s,'damage');
  }
  // Resolve both weapons for both pilots before deciding a simultaneous loss.
  if (!you.hp || !enemy.hp) end(s,'down');
  else if (!you.rounds && !enemy.rounds && !you.missiles && !enemy.missiles && !you.shot && !enemy.shot) end(s,'empty');
}

export function stepMatch(s,p,dt=STEP,floor=0) {
  if (s.result) return;
  if (p.crashed) {s.you.hp=0;end(s,'crash');return;}
  s.tick++;
  s.elapsed+=dt;
  steer(s,p,dt,floor);
  engage(s,p,dt);
}

// Use simulation ticks for both the rival and terrain reads. No frame-rate
// dependent timer drift and no catch-up after switching tabs.
export function stepFrame(s, dt, readPlayer, sampleFloor) {
  if (s.result || !(dt>0)) return;
  s.pendingTime=Math.min(.15,s.pendingTime+dt);
  while (s.pendingTime+1e-9>=STEP && !s.result) {
    if (s.tick%15===0) s.floor=sampleFloor(s.bot);
    const fraction=clamp(1-(s.pendingTime-STEP)/dt,0,1);
    stepMatch(s,readPlayer(s.elapsed,fraction),STEP,s.floor);
    s.pendingTime=Math.max(0,s.pendingTime-STEP);
  }
}

// The dogfight as the game runs it (src/duel/runtime.js, overlay.js, lobby.js): cards, countdown, keys, pause, crash, rematch, new round, the kept
// record, the statistics, and random key presses. The rules alone: tests/duel.test.mjs.
// Run: node tests/duel-runtime.test.mjs
import * as THREE from 'three';
import { setupPage, Ev } from './small-dom.mjs';
import { readMarkup } from './small-html.mjs';

const page = setupPage();
readMarkup();
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, screen: { width: 1280, height: 720 } });
const sent = [];
globalThis.fetch = (u) => { sent.push(new URLSearchParams(String(u).split('?')[1])); return Promise.resolve(); };
const { createDuel } = await import('../src/duel/runtime.js');
const { chooseMatch } = await import('../src/duel/lobby.js');
const { arenaChoice } = await import('../src/duel/areas.js');
const { HEALTH, IR_DAMAGE } = await import('../src/duel/engagement.js');

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok && !detail ? '' : `  ${detail}`}`); };
const settle = () => new Promise((r) => setTimeout(r, 0));

/** A flight and a page around one duel. `steer(p, bot, dt)` flies the player: p = { x, y, z, heading, pitch, speed }. */
function game({ level = 'normal', round = 7, touch = false, autoStart = false, ammo, webgl=false, steer = () => {}, store } = {}) {
  for (const n of [...document.body.children]) n.remove();
  page.window._l = [];
  if (store !== undefined) page.store.set(`gokyuzu.duel.v1.${level}`, store);
  const spawn = arenaChoice('ist', 'f16', level).spawn;
  const p = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, speed: 180 };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 60000);
  const g = { p, sounds: [], cameraView: null, menu: 0, resets: 0, bindings: null, pausedAudio: null };
  const view = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), quaternion: new THREE.Quaternion(), heading: 0, crashed: false,
    reset(s) { Object.assign(p, { x: s.x, y: s.altitude, z: s.z, heading: s.heading, pitch: 0, speed: s.speed }); this.crashed = false; g.sync(); }, setAssist() {} };
  g.sync = () => {
    view.position.set(p.x, p.y, p.z);
    view.quaternion.setFromEuler(new THREE.Euler(p.pitch, -p.heading, 0, 'YXZ'));
    view.velocity.set(0, 0, -p.speed).applyQuaternion(view.quaternion);
    view.heading = THREE.MathUtils.radToDeg(p.heading);
    camera.position.copy(view.position); camera.quaternion.copy(view.quaternion);
  };
  const state = g.state = { view, spawn, paused: false, helpVisible: false, navMap: { isOpen: false }, world: { terrain: { getHeight: () => 40 } }, settings: { assist: true },
    def: { id: 'f16', spec: { spawnSpeed: 180 } }, choice: { aircraftId: 'f16', round, duelAmmo:ammo }, simHost: { afterSync: (f) => f() }, cameraRig: { view: 'chase', select(v) { g.cameraView = v; } } };
  view.reset({ ...spawn, speed: 180 });
  const duel = g.duel = createDuel({ state, scene: new THREE.Scene(), camera, input: { setExtraBindings(b) { g.bindings = b; } }, touch, level, webgl, map: 'ist', autoStart,
    audio: { setPaused(v) { g.pausedAudio = v; }, play(n) { g.sounds.push(n); } }, goToMenu() { g.menu++; }, resetFlight() { g.resets++; duel.resetFlight(); } });
  g.frame = (dt = 1 / 60) => {   // as main.js: a held flight stands still, the duel comes after the flight's step
    if (!state.paused && !duel.hold) { steer(p, duel.match.bot, dt, g); p.x += Math.sin(p.heading) * Math.cos(p.pitch) * p.speed * dt; p.z -= Math.cos(p.heading) * Math.cos(p.pitch) * p.speed * dt; p.y += Math.sin(p.pitch) * p.speed * dt; g.sync(); }
    duel.update(dt, { paused: state.paused });
  };
  g.fly = (sec, dt = 1 / 60) => { for (let t = 0; t < sec && duel.phase !== 'result'; t += dt) g.frame(dt); };
  g.key = (code, type = 'keydown', more = {}) => { const e = new Ev(type, { code, repeat: false, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...more }); (more.target || document.body).dispatchEvent(e); return e; };
  g.el = (s) => document.body.querySelector(s);
  duel.resetFlight();   // (main.js: the flight is reset once while it loads)
  return g;
}
/** Turns the nose onto the rival. */
const hunter = (p, b, dt) => {
  const dx = b.x - p.x, dy = b.y - p.y, dz = b.z - p.z, turn = Math.atan2(Math.sin(Math.atan2(dx, -dz) - p.heading), Math.cos(Math.atan2(dx, -dz) - p.heading));
  p.heading += Math.max(-0.6 * dt, Math.min(0.6 * dt, turn)); p.pitch += Math.max(-0.4 * dt, Math.min(0.4 * dt, Math.atan2(dy, Math.hypot(dx, dz)) - p.pitch));
};

// ---- the first card, the countdown, the round ---------------------------------------------------------------------------
{
  const g = game({ steer: hunter });
  check('while it loads the flight is held', g.duel.hold && g.duel.phase === 'loading');
  g.duel.begin();
  check('the first card: rival, round, held flight, silent flight sounds', g.duel.phase === 'brief' && g.duel.hold && g.pausedAudio === true && !g.el('.gd-cover').hidden && /Poyraz/.test(g.el('.gd-card').textContent) && /TUR 0007/.test(g.el('.gd-kicker').textContent));
  check('the keys are named', g.bindings.length === 3 && g.bindings.every((b) => b.keys && b.touch && b.label));
  const x = g.p.x; g.fly(3);
  check('nothing moves behind the card', g.p.x === x && g.duel.match.elapsed === 0);
  const e = g.key('Enter');
  check('Enter starts the countdown and goes no further', g.duel.phase === 'countdown' && e.defaultPrevented && e._s && g.el('.gd-cover').hidden && g.el('.gd-count').textContent === '3' && g.cameraView === 'chase');
  g.key('Space'); g.key('F8'); g.key('Backspace'); g.key('Enter'); g.fly(2.65);
  check('the flight is held through the countdown', g.duel.phase === 'countdown' && g.duel.hold && g.p.x === x && g.el('.gd-count').textContent === '1');
  g.fly(0.1);
  check('no commands leak from the countdown', g.duel.phase === 'run' && !g.duel.hold && g.pausedAudio === false && g.duel.status().flares===6 && !g.el('.gd-flight').hidden);
  g.key('Space');g.key('Backspace');
  check('the automatic seeker must acquire before firing',!g.duel.status().locked && !g.duel.match.you.fired);
  g.fly(1);
  check('automatic track without light tag or radar prompts',g.duel.status().locked && !g.el('.gd-radar') && !g.el('.gd-status') && !g.duel.match.you.fired && !g.duel.match.score);
  g.key('Backspace','keydown',{repeat:true});
  check('no auto-fire',g.duel.status().locked && !g.duel.match.you.fired);
  g.key('Backspace');g.fly(2.4);
  check('one missile damages an intact target',g.duel.status().rivalHealth===HEALTH-IR_DAMAGE && g.duel.phase==='run');
  g.key('Digit1');
  g.fly(5);
  const r = g.duel.match.result;
  check('mixed weapons down a tracked aircraft', g.duel.phase === 'result' && r.winner === 'you' && r.score === HEALTH, JSON.stringify(r));
  check('the result card says it and the flight is held', g.duel.hold && g.pausedAudio === true && /kazandın/.test(g.el('#gd-title').textContent) && g.el('.gd-match b').textContent === `${g.duel.match.you.hp}% – 0%` && /1 maç · 1 galibiyet/.test(g.el('.gd-brief').textContent) && !g.el('.gd-new').hidden);
  const kept = JSON.parse(page.store.get('gokyuzu.duel.v1.normal'));
  check('the record is kept', kept.played === 1 && kept.wins === 1, JSON.stringify(kept));
  g.fly(5); check('a finished round counts once', JSON.parse(page.store.get('gokyuzu.duel.v1.normal')).played === 1);
  // rematch, a new round
  g.key('Enter');
  check('Enter on the result: the same round again, straight to the countdown', g.resets === 1 && g.duel.phase === 'countdown' && g.duel.match.seed === 7 && g.duel.match.score === 0);
  g.state.view.crashed=true;g.fly(4);
  g.el('.gd-new').click();
  check('"Yeni tur": another round', g.duel.phase === 'countdown' && g.duel.match.seed !== 7);
  g.state.view.crashed=true;g.fly(4); g.key('Escape');
  check('Escape on the result: the menu', g.menu === 1);
}

// No sticky trigger on pause, blur, release or rematch.
{
  const g=game({autoStart:true,steer:hunter,ammo:'unlimited'});
  g.duel.begin();g.fly(3);
  const {you,enemy}=g.duel.match;
  g.key('Digit1');g.fly(.25);
  check('both pilots have unlimited ammo',you.unlimited && enemy.unlimited && you.rounds===480 && you.spent>0);
  g.state.paused=true;g.fly(.1);g.state.paused=false;
  const n=you.spent;g.fly(.2);
  check('no resumption of a held gun',you.spent===n);
  g.key('Digit1');g.fly(.1);page.window.dispatchEvent(new Ev('blur'));g.fly(.2);
  check('focus loss releases the trigger',!you.trigger && !you.burst);
  g.key('Digit1');g.key('Digit1','keyup');g.fly(.1);
  check('tap fires a pulse and releases',!you.trigger && you.spent>n);
  g.key('Digit1');g.fly(5);
  check('gun-only win',g.duel.match.result?.winner==='you' && !you.fired && you.rounds===480);
  g.key('Enter');
  check('rematch resets health and keeps mode',g.duel.match.enemy.hp===HEALTH && g.duel.match.enemy.unlimited && !g.duel.match.you.spent);
  page.window.dispatchEvent(new Ev("pagehide"));
}

// ---- pause, the map, another tab, R -------------------------------------------------------------------------------------
{
  const g = game({ level: 'hard', autoStart: true, store: '{broken' });
  g.duel.begin();
  check('from the lobby it starts by itself (a broken record is no obstacle)', g.duel.phase === 'countdown');
  g.fly(5);
  for (const [name, on, off] of [['pause', () => { g.state.paused = true; }, () => { g.state.paused = false; }], ['help', () => { g.state.helpVisible = true; }, () => { g.state.helpVisible = false; }],
    ['map', () => { g.state.navMap.isOpen = true; }, () => { g.state.navMap.isOpen = false; }], ['another tab', () => { document.hidden = true; }, () => { document.hidden = false; }]]) {
    on(); const t = g.duel.match.elapsed; g.fly(4); const still = g.duel.match.elapsed === t && g.duel.hold && g.el('.gd').hidden;
    g.key('Enter');g.key('F8');g.key('Backspace');
    const blocked = g.duel.status().flares===6 && !g.duel.match.you.fired;
    off(); g.fly(.5);
    check(`${name}: time and combat controls pause together`,still && blocked && Math.abs(g.duel.match.elapsed-t-.5)<.05 && !g.el('.gd').hidden);
  }
  const e=g.key('Enter','keydown',{ctrlKey:true});
  check('Mac throttle modifier does not suppress flares',e.defaultPrevented && e._s && g.duel.status().flares===5);
  g.key('Enter');g.key('Enter','keydown',{repeat:true});g.fly(.2);
  check('one salvo per press, no save for an early release',g.duel.status().flares===5 && !g.duel.match.you.saves && g.sounds.includes('flare'));
  g.duel.resetFlight();
  check('R in the round: the first card again, nothing counted', g.duel.phase === 'brief' && g.duel.match.elapsed === 0 && JSON.parse(page.store.get('gokyuzu.duel.v1.hard').replace('{broken', '{}')).played === undefined);
}

// ---- the crash, touch ---------------------------------------------------------------------------------------------------
{
  const g = game({ level: 'easy', touch: true, autoStart: true });
  g.duel.begin();g.fly(3);
  g.fly(1);
  check('touch radar and lock',g.duel.status().locked && g.el('.gd').classList.contains('gd-active'));
  g.el('.gd-fire').click();g.fly(.4);
  check('touch launch in flight',g.duel.match.you.shot && !g.duel.match.score && g.duel.status().missiles===3);
  g.el('.gd-flare').click();g.fly(2);
  check('touch salvo and impact',g.duel.status().flares===5 && g.duel.match.score===IR_DAMAGE);
  g.state.view.crashed = true; g.frame();
  check('a crash loses the round, and the crash card of free flight stays away', g.duel.phase === 'result' && g.duel.match.result.winner === 'bot' && g.duel.match.result.reason === 'crash' && g.duel.claimCrash() === true);
}

// Leaving or restarting during the last explosion cannot erase a kill.
{
  const g=game({level:'easy',autoStart:true,steer:hunter,webgl:true,store:'{}'});
  g.duel.begin();g.fly(3);
  g.key('Digit1');
  for(let i=0;i<360 && g.duel.phase==='run';i++) g.frame();
  const saved=()=>JSON.parse(page.store.get('gokyuzu.duel.v1.easy'));
  check('the shootdown is credited before the result card',g.duel.phase==='impact' && saved()?.wins===1);
  page.window.dispatchEvent(new Ev('pagehide'));
  g.duel.resetFlight();
  check('reset during impact retains the single win',saved()?.played===1 && saved()?.wins===1);
}

// ---- the statistics ------------------------------------------------------------------------------------------------------
{
  const g = game({ autoStart: true });
  g.duel.begin(); g.fly(10); page.window.dispatchEvent(new Ev('pagehide'));
  const { startTelemetry } = await import('../src/core/telemetry.js');
  startTelemetry({ build: 'test', state: () => ({}) });   // (what waited for the version leaves now)
  const mine = sent.filter((q) => q.get('t') === 'duel').map((q) => q.get('st'));
  const n = (k) => mine.filter((x) => x === k).length;
  check('statistics: every round started ends once: won, lost, drawn or given up', mine.length >= 8 && n('start') === n('win') + n('lose') + n('draw') + n('quit') && n('quit') >= 2, mine.join(' '));
  check('statistics: rival, place and aircraft are told', sent.filter((q) => q.get('t') === 'duel').every((q) => q.get('lv') && q.get('ar') === 'ist' && q.get('ac') === 'f16'));
}

// ---- random keys, pauses and frame lengths -------------------------------------------------------------------------------
{
  let seed = 20261223; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bad = []; let rounds = 0, longest = 0; const phases = new Set(), winners = new Set();
  for (let k = 0; k < 24; k++) {
    const level = ['easy', 'normal', 'hard'][k % 3]; page.store.delete(`gokyuzu.duel.v1.${level}`);
    let lean = 0, chase = rnd() < 0.5;
    const g = game({ level, round: 1 + Math.floor(rnd() * 9999), touch: k % 4 === 0, autoStart: rnd() < 0.5, steer: (p, b, dt) => { if (chase) hunter(p, b, dt); else { p.heading += lean * dt; p.pitch = Math.max(-0.3, Math.min(0.3, p.pitch + (1200 - p.y) * 2e-5)); } } });
    g.duel.begin(); let finished = 0, was = g.duel.phase;
    // Recover after a random restart or pause. A few pilots actively
    // pursue a win; uncoordinated key presses alone cannot fly the duel.
    for (let i = 0; i < 26000 && !finished; i++) {
      if (g.duel.phase==='brief') g.key('Enter');
      const x = rnd();
      if(k%4===0 || i>14000) {
        g.state.paused=false;
        chase=k%4===0;
        if (chase && g.duel.status().locked) g.key('Backspace');
        if (chase && g.duel.match.you.aligned) g.key('Digit1');
        else g.key('Digit1','keyup');
        if (i===25000) g.state.view.crashed=true;
      }
      else if (x < 0.02) g.key(['F8', 'Enter', 'Backspace', 'Tab', 'KeyA', 'Space'][Math.floor(rnd() * 6)], rnd() < 0.6 ? 'keydown' : 'keyup', { repeat: rnd() < 0.2 });
      else if (x < 0.022) g.state.paused = !g.state.paused;
      else if (x < 0.0225) g.duel.resetFlight();
      else if (x < 0.0226) g.state.view.crashed = true;
      else if (x < 0.03) { lean = (rnd() - 0.5) * 1.4; chase = rnd() < 0.5; }
      else if (x < 0.032) page.window.dispatchEvent(new Ev('blur'));
      g.frame(rnd() < 0.01 ? 0.25 : [1 / 144, 1 / 60, 1 / 30][Math.floor(rnd() * 3)]);
      const m = g.duel.match, s = g.duel.status(), now = g.duel.phase; phases.add(now);
      if (now === 'result' && was !== 'result') { finished++; rounds++; winners.add(m.result.winner); longest = Math.max(longest, m.result.seconds); const kept = JSON.parse(page.store.get(`gokyuzu.duel.v1.${level}`)); if (kept.played !== finished || kept.wins > kept.played) bad.push(`game ${k}: ${finished} rounds, kept ${JSON.stringify(kept)}`); }
      was = now;
      if (![m.bot.x, m.bot.y, m.bot.z, m.bot.heading, m.bot.pitch, m.bot.roll, m.bot.speed, m.you.lock, m.enemy.lock].every(Number.isFinite)) { bad.push(`game ${k}: not a number at ${i}`); break; }
      if (s.score > HEALTH || s.rival > HEALTH || s.health<0 || s.rivalHealth<0 || (now !== 'run' && !g.duel.hold) || m.bot.y < 200) { bad.push(`game ${k}: ${JSON.stringify(s)} y ${m.bot.y.toFixed(0)}`); break; }
    }
  }
  check('24 games of random keys, pauses, restarts, crashes and frame lengths: single result per shootdown or crash and bounded hp', !bad.length && rounds >= 24 && winners.size >= 2, `${rounds} rounds, longest ${longest.toFixed(1)} s, ${[...winners].join('/')} ${bad.slice(0, 3).join(' | ')}`);
}

// Each video frame supplies only one position to the production adapter.
// A fast pilot flying straight without decoys must be vulnerable at low FPS too.
for(const level of ['easy','normal','hard']) {
  let endTick;
  for(const fps of [24,60,144]) {
    const g=game({level,round:1,autoStart:true});
    g.p.speed=280;g.sync();g.duel.begin();g.fly(155,1/fps);
    endTick??=g.duel.match.tick;
    check(`straight target at 280 m/s, ${level}, ${fps} fps`,g.duel.match.rivalScore===HEALTH && g.duel.match.tick===endTick,JSON.stringify(g.duel.match.result));
  }
}
// ---- the lobby -----------------------------------------------------------------------------------------------------------
{
  const open = (o) => { for (const n of [...document.body.children]) n.remove(); const P = Object.getPrototypeOf(document.body); P.showModal ??= function () { this.open = true; }; P.close ??= function () { this.open = false; }; const p = chooseMatch({ map: 'ist', city: '', aircraft: 'f16', night: true, touch: false, ...o }); return { p, d: document.body.querySelector('dialog') }; };
  const pick = (d, g, id) => d.querySelector(`[data-group=${g}]`).children.find((b) => b.dataset.id === id).click();
  {
    const { p, d } = open({}); pick(d, 'ammo', 'unlimited'); pick(d, 'jet', 'kaan'); pick(d, 'level', 'hard'); pick(d, 'area', 'sf'); d.querySelector('.gkd-submit').click(); const c = await p;
    check('the lobby: aircraft, rival and place as chosen; San Francisco by day only', c.duelAmmo === 'unlimited' && c.aircraftId === 'kaan' && c.level === 'hard' && c.map === 'sf' && c.night === false && c.fromLobby && !d.isConnected, JSON.stringify(c));
  }
  { const { p, d } = open({}); pick(d, 'area', 'izm'); d.querySelector('.gkd-submit').click(); const c = await p; check('İzmir: on the map of Türkiye, at night too', c.duelAmmo === 'limited' && c.map === 'tr' && c.spawnId === 'TR-AIR-IZM' && c.night === true, JSON.stringify(c)); }
  { const { p, d } = open({ aircraft: 'a320neo' }); const on = d.querySelector('[data-group=jet]').children.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.id); d.dispatchEvent(new Ev('cancel')); check('an airliner is no fighter: F-16; Escape: no duel', on.join() === 'f16' && (await p) === null && !d.isConnected); }
}
await settle();
console.log(failed ? `duel-runtime: ${failed} FAILED` : 'duel-runtime: passed');
process.exit(failed ? 1 : 0);

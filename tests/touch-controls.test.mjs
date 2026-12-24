// The on-screen controls of phones and tablets (src/ui/touch.js) with real fingers on them: where every button is on 22 screens, the stick, the
// throttle with its MIL and reverse gates, the pedals, the brake, what happens when a call comes in or the phone is turned, and random hands.
// The controls and the input source behind them (src/flight/input.js) are the shipped code; the page is small-dom.mjs (its boxes are where the
// controls put them), the aircraft a stand-in that takes the same commands.
// Run: node tests/touch-controls.test.mjs
import { setupPage, Ev, SmallNode } from './small-dom.mjs';
import { rng } from '../src/missions/util.js';

let clock = 1000;
performance.now = () => clock;
const page = setupPage({ search: '?touch=1' }), w = page.window;
let inset = { t: 0, r: 0, b: 0, l: 0 };
globalThis.getComputedStyle = w.getComputedStyle = () => ({ getPropertyValue: () => '', paddingTop: `${inset.t}px`, paddingRight: `${inset.r}px`, paddingBottom: `${inset.b}px`, paddingLeft: `${inset.l}px` });
let B = 48;
SmallNode.prototype.getBoundingClientRect = function () {   // the box the controls gave it (a button: B × B)
  const px = (v) => (v === undefined || v === '' ? NaN : parseFloat(v)), s = this.style, btn = this.classList.contains('gkx-btn');
  const left = px(s.left) || 0, top = px(s.top) || 0, width = btn ? B : px(s.width) || 0, height = btn ? B : px(s.height) || 0;
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
};
const { createInput } = await import('../src/flight/input.js');
const { createTouchControls } = await import('../src/ui/touch.js');
const { shared } = await import('../src/ui/shared.js');

let failed = 0, count = 0;
const check = (name, ok, detail = '') => { count++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && (!ok || detail.length < 60) ? `  ${detail}` : ''}`); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const CRAFT = {
  f16: { spec: { category: 'fighter', abDetent: 0.9 } },
  a320neo: { spec: { category: 'airliner', abDetent: null }, hasReverser: true },
  uh60: { spec: { category: 'helicopter', abDetent: null } },
};
/** The controls on a screen, with an aircraft that takes the commands. */
function open(ac, { W = 844, H = 390, safe = [0, 0, 0, 0], smoke = false, flares = false, tilt = false, full = false } = {}) {
  for (const n of [...document.body.children]) n.remove();
  w._l = []; document._l = []; document.hidden = false; document.fullscreenEnabled = full; document.documentElement.requestFullscreen = full ? () => Promise.resolve() : undefined;
  Object.assign(w, { innerWidth: W, innerHeight: H }); Object.assign(globalThis, { innerWidth: W, innerHeight: H });
  inset = { t: safe[0], r: safe[1], b: safe[2], l: safe[3] };
  localStorage.setItem('gokyuzu.settings', JSON.stringify({ tilt }));
  shared.tutorialChips = ''; shared.cameraMode = '';
  const hudRoot = document.createElement('div'), canvas = document.createElement('canvas'); document.body.append(canvas, hudRoot);
  const input = createInput({ addEventListener() {} });
  const f = { ...CRAFT[ac], gear: 1, gearHandleDown: true, flapsLabel: '1', speedbrake: 0, onGround: true, crashed: false, parkingBrake: false, reverserCmd: false, autopilot: { on: false }, failures: { active: new Set() } };
  if (input.setAircraft) input.setAircraft(f);
  const g = { f, input, fired: [], state: { flying: true, paused: false, mapOpen: false }, layoutGiven: null };
  for (const a of ['pause', 'map', 'camera', 'view', 'autopilot', 'speedbrake', 'flapsUp', 'flapsDown', 'gear', 'reverser', 'emergency']) input.on(a, () => {
    g.fired.push(a);
    if (a === 'pause') g.state.paused = !g.state.paused;
    if (a === 'reverser' && f.hasReverser) { if (f.reverserCmd) f.reverserCmd = false; else if (f.onGround) f.reverserCmd = true; }
  });
  const t = g.t = createTouchControls(hudRoot, { input, hud: { setTouchLayout(o) { g.layoutGiven = o; }, showMessage() {} }, getState: () => g.state });
  g.frame = (dt = 1 / 60) => { clock += dt * 1000; t.sample(); input.update(dt); t.update(dt, f, { view: 'chase' }); B = t.debug().B ?? B; };
  g.frame();
  t.setSmoke(smoke); t.setFlares(flares); if (flares) t.setFlareState(true, '6');
  if (ac !== 'uh60') f.failures.active.add('engine');   // (ACİL shows: the fullest row)
  g.frame(); t.layout(); g.frame();
  g.$ = (s) => hudRoot.querySelector(s);
  g.btn = (id) => hudRoot.querySelectorAll('.gkx-btn').find((b) => b.dataset.id === id);
  const at = (n, type, id, x, y, more) => { const e = new Ev(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, button: 0, target: n, timeStamp: clock, ...more }); n.dispatchEvent(e); return e; };
  g.down = (n, id, x, y) => { const r = n.getBoundingClientRect(); return at(n, 'pointerdown', id, x ?? r.left + r.width / 2, y ?? r.top + r.height / 2); };
  g.move = (n, id, x, y) => at(n, 'pointermove', id, x, y);
  g.up = (n, id, type = 'pointerup') => at(n, type, id, 0, 0);
  g.stick = g.$('.gkx-zone'); g.thr = g.$('.gkx-thr'); g.ped = g.$('.gkx-ped');
  g.travel = (() => { const r = g.thr.getBoundingClientRect(), u = t.debug().u; return Math.max(60, r.height - 26 * u - 10 * u); })();
  return g;
}

// ---- where everything is, on the screens people have ---------------------------------------------------------------------------------------------
{
  const SCREENS = [
    ['iPhone SE 1', 568, 320], ['iPhone SE', 667, 375], ['iPhone 13 mini', 812, 375, [0, 50, 21, 50]], ['iPhone 14', 844, 390, [0, 47, 21, 47]], ['iPhone 15 Pro', 852, 393, [0, 59, 21, 59]], ['iPhone 16 Pro Max', 956, 440, [0, 62, 21, 62]],
    ['iPhone 14, Safari bars', 750, 331, [0, 47, 21, 47]], ['small Android', 640, 360], ['Android 20:9', 800, 360], ['Galaxy S', 780, 360, [0, 0, 0, 30]], ['Pixel', 915, 412], ['Android, bars', 740, 320], ['Fold, closed', 882, 344], ['Fold, open', 1104, 884],
    ['Fold, open, upright', 884, 1104], ['iPad mini', 1133, 744], ['iPad', 1180, 820], ['iPad Pro', 1366, 1024], ['iPad upright', 820, 1180], ['iPad mini upright', 744, 1133], ['Android tablet', 1280, 800], ['touch laptop', 1536, 864],
  ];
  const no = [];
  let boxes = 0, least = 99;
  for (const [name, W, H, safe = [0, 0, 0, 0]] of SCREENS) for (const ac of Object.keys(CRAFT)) for (const extra of [{}, { smoke: true, flares: true, tilt: true, full: true }]) {
    const o = ac === 'f16' ? extra : { ...extra, smoke: false, flares: false }, g = open(ac, { W, H, safe, ...o }), bad = [];
    const css = (k) => parseFloat(document.documentElement.style[k]);
    const box = (n, what) => { const r = n.getBoundingClientRect(); return { what, l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const list = [...document.body.querySelectorAll('.gkx-btn').filter((b) => b.style.display !== 'none').map((b) => box(b, b.dataset.id)), box(g.thr, 'slider'), ...(ac === 'uh60' ? [box(g.ped, 'pedals')] : [])];
    if (list.length < (ac === 'uh60' ? 7 : 11)) bad.push(`only ${list.map((b) => b.what)}`);
    const slot = { what: 'GÖREV', l: css('--gkx-slot-l'), t: css('--gkx-slot-t'), r: css('--gkx-slot-l') + B, b: css('--gkx-slot-t') + B };
    for (const a of [...list, slot]) {
      boxes++;
      if (![a.l, a.t, a.r, a.b].every(Number.isFinite)) bad.push(`${a.what}: no place`);
      if (a.l < safe[3] || a.t < safe[0] || a.r > W - safe[1] || a.b > H - safe[2]) bad.push(`${a.what} outside (${Math.round(a.l)}, ${Math.round(a.t)}, ${Math.round(a.r)}, ${Math.round(a.b)})`);
      least = Math.min(least, a.r - a.l, a.b - a.t);
      for (const b of list) if (a !== b && list.indexOf(a) < list.indexOf(b) | (a === slot) && a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5) bad.push(`${a.what} on ${b.what}`);
    }
    const z = box(g.stick, 'zone');
    if (z.r - z.l < 150 || z.b - z.t < 120) bad.push(`little room for the stick: ${Math.round(z.r - z.l)} × ${Math.round(z.b - z.t)}`);
    for (const b of list) if (z.l < b.r - 1 && z.r > b.l + 1 && z.t < b.b - 1 && z.b > b.t + 1) bad.push(`the stick's zone under ${b.what}`);
    const d = g.t.debug().stick; if (d.x || d.y) bad.push('the stick is not in the middle');
    if (bad.length) no.push(`${name} ${ac}${extra.full ? ' +' : ''}: ${bad.slice(0, 4).join(', ')}`);
  }
  check('22 screens, three kinds of aircraft: every control is on the glass, none on another, none under the notch', !no.length, no.length ? `${no.length}: ${no.slice(0, 12).join('\n      ')}` : `${boxes} boxes, least ${least} px`);
}

// ---- the stick -----------------------------------------------------------------------------------------------------------------------------------
{
  const g = open('f16'), no = [], say = (what, ok) => { if (!ok) no.push(what); }, ax = () => [g.input.state.pitch, g.input.state.roll], R = 0.16 * 390;
  g.down(g.stick, 1, 150, 250); g.frame(); say('a finger put down moves nothing', ax().every((v) => v === 0));
  g.move(g.stick, 1, 150 + R * 0.05, 250); g.frame(); say('nor a trembling one', ax()[1] === 0);
  g.move(g.stick, 1, 150 + R * 0.5, 250); g.frame(); const half = ax()[1];
  g.move(g.stick, 1, 150 + R * 3, 250); g.frame(); say(`right: roll right, half way less than half (${half})`, near(ax()[1], 1, 1e-3) && half > 0.1 && half < 0.4 && ax()[0] === 0);
  g.move(g.stick, 1, 150, 250 + R); g.frame(); say(`back (down on the glass): ${ax()}`, near(Math.abs(ax()[0]), 1, 1e-3) && Math.abs(ax()[1]) < 1e-9);
  const back = ax()[0]; g.move(g.stick, 1, 150, 250 - R); g.frame(); say('forward: the other way', near(ax()[0], -back, 1e-3));
  g.down(g.stick, 2, 60, 330); g.move(g.stick, 2, 200, 330); g.frame(); say('a second finger on it does nothing', near(ax()[0], -back, 1e-3));
  g.up(g.stick, 2); g.frame(); say('nor lifting it', near(ax()[0], -back, 1e-3));
  g.f.onGround = false; g.move(g.stick, 1, 150 + R, 250); g.frame(); const air = g.input.state.yaw; g.f.onGround = true; g.frame();
  say('sideways steers on the ground only', air === 0 && near(g.input.state.yaw, 1, 1e-3));
  g.up(window, 1); g.frame(); say('let go: centred', ax().every((v) => v === 0) && g.input.state.yaw === 0 && !g.$('.gkx-stick').classList.contains('live'));
  g.down(g.stick, 3, 150, 250); g.move(g.stick, 3, 250, 250); g.up(window, 3, 'pointercancel'); g.frame(); say('taken away by the system: centred', ax()[1] === 0);
  g.down(g.stick, 4, 2, 388); g.move(g.stick, 4, 2 + R * 1.7, 388); g.frame(); say('from the very corner it reaches the right end', ax()[1] > 0.7); g.up(window, 4);
  check('the stick: dead zone, ends, a second finger, ground steering, letting go', !no.length, no.join(' · '));
}

// ---- the throttle -------------------------------------------------------------------------------------------------------------------------------------
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); };
  let g = open('f16'); const lev = () => g.input.state.throttle;
  /** The finger goes `part` of the slider's travel up, in small steps `ms` apart. */
  let y = 0;
  const drag = (part, ms = 16, n = 20) => { for (let k = 0; k < n; k++) { y -= (part * g.travel) / n; clock += ms; g.move(g.thr, 1, 800, y); } g.frame(); };
  const grab = () => { y = 200; g.down(g.thr, 1, 800, y); };
  g.input.setTouchLever(0); g.frame();
  grab(); g.frame(); say('a touch alone moves no lever', lev() === 0);
  drag(0.375); say(`half of the way to MIL: half of its power (${lev().toFixed(3)})`, near(lev(), 0.45, 0.01));
  drag(1.5, 5, 12); say(`however long the swipe: MIL (${lev()})`, near(lev(), 0.9, 1e-6));
  clock += 500; drag(0.03); say('a little more after a wait: still MIL', near(lev(), 0.9, 1e-6));
  drag(0.3); say(`a second push: afterburner (${lev()})`, lev() > 0.95 && g.thr.classList.contains('ab') && g.$('.gkx-thr-h').textContent === 'AB');
  drag(-1.5, 5, 12); say('back: MIL first', near(lev(), 0.9, 1e-6));
  g.up(window, 1); drag(0.5); say('a lifted finger moves nothing', near(lev(), 0.9, 1e-6));
  clock += 1000; grab(); drag(-2); say('then to idle', lev() === 0); g.up(window, 1);
  // keys or assisted flight move the lever while the thumb rests on it: the drag goes on from there
  grab(); drag(0.2); g.input.setTouchLever(0.6); g.frame(); const before = lev(); drag(0.0375); say(`moved by something else: goes on from there (${before} → ${lev()})`, near(lev(), 0.645, 0.01)); g.up(window, 1);

  g = open('a320neo'); g.input.setTouchLever(0.5); g.frame();
  grab(); drag(-1.2, 5, 12); say(`an airliner on the ground: IDLE first (${lev()})`, lev() === 0 && !g.f.reverserCmd);
  clock += 500; drag(-0.1); say(`a second pull: reversers (${g.fired})`, g.f.reverserCmd && g.fired.filter((a) => a === 'reverser').length === 1);
  drag(-0.2); say(`deeper: more of it (${lev()})`, lev() > 0.9 && g.$('.gkx-thr-h').textContent === 'REV');
  drag(0.6, 5, 12); say('forward: stowed, at IDLE, not thrown to power', !g.f.reverserCmd && lev() === 0 && g.fired.filter((a) => a === 'reverser').length === 2);
  clock += 500; drag(0.42); say(`the same finger later: still IDLE (${lev()})`, lev() === 0 && !g.f.reverserCmd);
  g.input.setTouchLever(0.6); g.frame(); drag(0.0375); say(`a new start under the resting finger: the lever stays with it (${lev()})`, lev() > 0.6 && lev() < 0.68); g.input.setTouchLever(0); g.frame();
  g.up(window, 1); grab(); drag(0.42); say(`a new touch: power again (${lev()})`, near(lev(), 0.5, 0.02)); g.up(window, 1);
  for (const ms of [2, 10, 40, 80]) {   // (0.04 to 1.6 s for the swipe)
    clock += 1000; g.input.setTouchLever(0); g.frame(); grab(); drag(-0.05); clock += 500; drag(-0.3); const on = g.f.reverserCmd; drag(0.6, ms); say(`stowed in ${ms * 20 / 1000} s: IDLE (${lev()})`, on && !g.f.reverserCmd && lev() === 0); g.up(window, 1);
  }
  g.f.onGround = false; clock += 500; grab(); drag(-1.5); clock += 500; drag(-1); say('in the air no reversers', !g.f.reverserCmd && lev() === 0 && g.fired.filter((a) => a === 'reverser').length === 10);

  g = open('uh60'); g.input.setTouchLever(0.3); g.frame(); grab(); drag(0.25); say(`the collective: 1 to 1 (${lev()})`, near(lev(), 0.55, 1e-6) && g.$('.gkx-thr-t').textContent === 'KOLEKTİF');
  drag(3); say('to its end', lev() === 1); drag(-4); say('and down', lev() === 0); g.up(window, 1);
  check('the throttle: MIL, afterburner, IDLE, reversers, the collective, a lever moved by others', !no.length, no.join(' · '));
}

// ---- buttons, pedals, calls, turning the phone ------------------------------------------------------------------------------------------------------------
{
  const no = [], say = (what, ok) => { if (!ok) no.push(what); };
  let g = open('f16', { smoke: true, flares: true });
  for (const [id, a] of [['map', 'map'], ['camera', 'camera'], ['view', 'view'], ['ap', 'autopilot'], ['speedbrake', 'speedbrake'], ['flapsUp', 'flapsUp'], ['flapsDown', 'flapsDown'], ['gear', 'gear'], ['smoke', 'reverser'], ['emergency', 'emergency']]) {
    g.fired.length = 0; g.down(g.btn(id), 5); g.down(g.btn(id), 6); g.up(window, 6); g.up(window, 5); g.btn(id).click();
    say(`${id}: once for a press (${g.fired})`, g.fired.join() === a);
  }
  g.down(g.btn('brake'), 5); g.frame(); say('the brake while it is held', g.input.state.brake === 1 && g.btn('brake').classList.contains('amber')); g.up(window, 5); g.frame(); say('...and no longer', g.input.state.brake === 0);
  g.down(g.btn('flare'), 5); g.up(window, 5); say('a flare tap shorter than a frame is not lost', g.input.touch.flareTap === true && g.input.touch.flare === false);
  g.t.setFlareState(false); say('on the ground no flare button', g.btn('flare').style.display === 'none');
  // a call comes in with everything held
  const hold = () => { g.down(g.stick, 1, 150, 250); g.move(g.stick, 1, 250, 200); g.down(g.btn('brake'), 2); g.down(g.thr, 3, 800, 200); g.frame(); };
  hold(); document.hidden = true; document.dispatchEvent(new Ev('visibilitychange')); document.hidden = false;
  say('leaving the page: paused, everything let go', g.state.paused && [g.input.touch.pitch, g.input.touch.roll, g.input.touch.yaw, g.input.touch.brake].every((v) => v === 0) && !g.t.debug().stick.live && !g.t.debug().slider.live);
  g.state.paused = false; const was = g.input.state.throttle; g.move(g.stick, 1, 300, 100); g.move(g.thr, 3, 800, 50); g.frame(); say('the fingers of before move nothing', g.input.state.roll === 0 && g.input.state.throttle === was);
  hold(); w.dispatchEvent(new Ev('blur')); g.frame(); say('another window in front: let go', g.input.state.roll === 0 && g.input.state.brake === 0);
  hold(); g.state.mapOpen = true; g.frame(); g.frame(); say('the map opens: let go, hidden', g.input.state.roll === 0 && g.input.state.brake === 0 && g.$('.gkx').classList.contains('gkx-off')); g.state.mapOpen = false; g.frame(); say('...and there again', !g.$('.gkx').classList.contains('gkx-off'));
  // upright
  const turn = (W, H) => { Object.assign(w, { innerWidth: W, innerHeight: H }); w.dispatchEvent(new Ev('resize')); g.frame(); };
  turn(390, 844); say('upright: paused behind "Telefonu yan çevir"', g.state.paused && document.body.querySelector('.gkx-rot').classList.contains('on'));
  turn(844, 390); say('turned back: goes on', !g.state.paused && !document.body.querySelector('.gkx-rot').classList.contains('on'));
  g.state.paused = true; turn(390, 844); turn(844, 390); say('paused by the player: stays paused', g.state.paused); g.state.paused = false;
  g.state.flying = false; turn(390, 844); say('upright while it loads: no pause yet', !g.state.paused); g.state.flying = true; g.frame(); say('...but as soon as it flies', g.state.paused); turn(844, 390); say('...and on when it is turned', !g.state.paused);
  // the pedals
  g = open('uh60'); const r = g.ped.getBoundingClientRect(), mid = r.left + r.width / 2;
  g.down(g.ped, 1, mid + 3, r.top + 5); g.frame(); say('pedals: a touch in the middle turns nothing', g.input.state.yaw === 0);
  g.move(g.ped, 1, mid + r.width, r.top); g.frame(); const right = g.input.state.yaw; g.move(g.ped, 1, mid - r.width, r.top); g.frame(); say('both ends', right === 1 && g.input.state.yaw === -1);
  g.up(window, 1); g.frame(); say('they spring back', g.input.state.yaw === 0);
  // what the tutorial names, pulses
  shared.tutorialChips = 'ÇUBUK|TAKIM'; g = open('a320neo'); shared.tutorialChips = 'ÇUBUK|TAKIM'; g.frame(); say('the tutorial\'s controls pulse', g.$('.gkx-stick').classList.contains('flash') && g.btn('gear').classList.contains('flash') && !g.btn('brake').classList.contains('flash'));
  const glows = () => [g.btn('gear'), g.$('.gkx-stick'), g.btn('ap')].map((e) => [...e.children].filter((c) => c.classList.contains('gkx-glow')).length).join('');
  say('one glow on each of them, none elsewhere', glows() === '110'); shared.tutorialChips = 'ÇUBUK|AP'; g.frame(); say('the glow moves on with the step', glows() === '011');
  shared.tutorialChips = ''; g.frame(); say('...and stop', !g.$('.gkx-stick').classList.contains('flash') && glows() === '000');
  check('buttons, brake, flares, pedals; a call, the map, turning the phone', !no.length, no.join(' · '));
}

// ---- random hands ------------------------------------------------------------------------------------------------------------------------------------------
{
  const R = rng(42), pick = (a) => a[Math.floor(R() * a.length)], no = [];
  let steps = 0, held = 0;
  for (let game = 0; game < 150 && no.length < 5; game++) {
    const ac = pick(Object.keys(CRAFT)), g = open(ac, { smoke: ac === 'f16' && R() < 0.5, flares: ac === 'f16' && R() < 0.5 }), fingers = new Map(), log = [];
    g.f.onGround = R() < 0.5;
    const btns = document.body.querySelectorAll('.gkx-btn').filter((b) => b.style.display !== 'none' && !['pause', 'full', 'tilt'].includes(b.dataset.id));
    for (let k = 0; k < 120; k++) {
      steps++;
      const a = pick(['down', 'down', 'move', 'move', 'move', 'move', 'up', 'up', 'cancel', 'frame', 'frame', 'blur', 'ground', 'wait']);
      log.push(a);
      if (a === 'down' && fingers.size < 5) {
        const id = Math.floor(R() * 1e6), n = pick([g.stick, g.thr, ...(ac === 'uh60' ? [g.ped] : []), pick(btns)]), r = n.getBoundingClientRect(), x = r.left + R() * r.width, y = r.top + R() * r.height;
        fingers.set(id, { n, x, y }); g.down(n, id, x, y);
      } else if (a === 'move' && fingers.size) { const [id, q] = pick([...fingers]); q.x += (R() - 0.5) * 160; q.y += (R() - 0.5) * 160; const l0 = g.input.state.throttle; g.move(q.n, id, q.x, q.y); if (q.n !== g.thr && g.input.state.throttle !== l0) no.push(`${ac}: a finger beside the slider moved the lever`); } else if ((a === 'up' || a === 'cancel') && fingers.size) { const id = pick([...fingers.keys()]); g.up(R() < 0.5 ? window : fingers.get(id).n, id, a === 'up' ? 'pointerup' : 'pointercancel'); fingers.delete(id); } else if (a === 'blur') { w.dispatchEvent(new Ev('blur')); } else if (a === 'ground') g.f.onGround = !g.f.onGround; else if (a === 'wait') clock += R() * 900;
      if (!g.f.onGround) g.f.reverserCmd = false;   // (as the model: none in the air)
      g.frame();
      const s = g.input.state, d = g.t.debug(), bad = [];
      if (![s.pitch, s.roll, s.yaw].every((v) => v >= -1 && v <= 1) || !(s.brake >= 0 && s.brake <= 1) || !(s.throttle >= 0 && s.throttle <= 1)) bad.push(`out of range: ${JSON.stringify([s.pitch, s.roll, s.yaw, s.brake, s.throttle])}`);
      if (d.stick.live) held++;
      if (!fingers.size) {
        if (s.pitch || s.roll || s.yaw || s.brake || g.input.touch.flare) bad.push(`no finger on the glass, but ${JSON.stringify([s.pitch, s.roll, s.yaw, s.brake, g.input.touch.flare])}`);
        if (document.body.querySelectorAll('.down').length || document.body.querySelectorAll('.live').length || d.stick.live || d.slider.live) bad.push('a control still looks held');
      }
      if (ac === 'a320neo' && !g.f.onGround && g.f.reverserCmd) bad.push('reversers in the air');
      if (bad.length) { no.push(`${ac}: ${bad.join(' · ')} after ${log.slice(-6)}`); break; }
    }
  }
  check('150 × 120 random touches with up to five fingers: nothing out of range, nothing left held', !no.length && held > 1000, no.length ? no.join('\n      ') : `${steps} steps, the stick held in ${held}`);
}

console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);

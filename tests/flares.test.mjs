// Display flares (src/app/flares.js, src/flight/input.js): salvo timing in the two modes, the refill, and the Space key
// (flares in the air on a fighter, the wheel brake on the ground; B always the brake). Run: node tests/flares.test.mjs
import { createFlareLogic, hasFlares, FLARE, dispenserPoints } from '../src/app/flares.js';
import { createInput } from '../src/flight/input.js';
import { displayRows, displayHelp, keyHintDue, DISPLAY_TEAMS } from '../src/app/display-tips.js';

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const DT = 1 / 30;
const run = (L, secs, held) => { let n = 0; for (let t = 0; t < secs - 1e-9; t += DT) n += L.update(DT, held); return n; };

// limited (default): one salvo a press, 10, then empty until 2 minutes after the first
{
  const L = createFlareLogic();
  check('default mode: limited, 10 salvos', L.mode === 'limited' && L.count === 10 && L.capacity === 10 && FLARE.refillSec === 120);
  let fired = 0;
  for (let i = 0; i < 10; i++) { fired += L.update(DT, true); fired += run(L, 0.5, true); fired += run(L, 0.2, false); }
  check('limited: ten presses (held 0.5 s each) = ten salvos', fired === 10 && L.count === 0, `${fired}, left ${L.count}`);
  const n = L.update(DT, true);
  check('limited: an eleventh press fires nothing and reports empty', n === 0 && L.empty, `n ${n} empty ${L.empty}`);
  L.update(DT, false);
  check('limited: empty only on the press frame', !L.empty);
  const left = L.refillLeft;
  check('limited: refill timer runs (counting from the first salvo)', left > 100 && left < 120, left.toFixed(1));
  run(L, left + 0.1, false);
  check('limited: full again after the refill time', L.count === 10 && L.refillLeft === 0, `${L.count} ${L.refillLeft}`);
}
// holding a key in limited mode is one salvo
{
  const L = createFlareLogic();
  const n = run(L, 5, true);
  check('limited: holding 5 s = one salvo', n === 1 && L.count === 9, `${n}`);
}
// unlimited: a salvo on the press, then every holdInterval while held; release + press fires at once
{
  const L = createFlareLogic({ mode: 'unlimited' });
  const n = run(L, 3, true);
  const want = 1 + Math.floor((3 - DT) / FLARE.holdInterval + 1e-6);
  check(`unlimited: held 3 s = ${want} salvos (every ${FLARE.holdInterval} s)`, Math.abs(n - want) <= 1, `${n}`);
  check('unlimited: interval between 0.5 and 1 s', FLARE.holdInterval >= 0.5 && FLARE.holdInterval <= 1);
  check('unlimited: no count, no refill timer', L.refillLeft === 0 && !L.empty);
  L.update(DT, false);
  check('unlimited: a new press fires at once', L.update(DT, true) === 1);
}
// mode switch and reset; release() needs a new press
{
  const L = createFlareLogic({ mode: 'bogus' });
  check('unknown mode → limited', L.mode === 'limited');
  L.update(DT, true); L.update(DT, false); L.update(DT, true);
  L.setMode('unlimited');
  check('setMode resets the load', L.mode === 'unlimited' && L.count === 10);
  L.update(DT, false); L.release();
  check('release() (pause): a key held across it does not fire', L.update(DT, true) === 0);
  L.update(DT, false);
  check('release(): the next real press fires', L.update(DT, true) === 1);
  const M = createFlareLogic(); M.update(DT, true); M.reset();
  check('reset(): full load, no timer', M.count === 10 && M.refillLeft === 0);
  check('dt guards (NaN / negative)', M.update(NaN, false) === 0 && M.update(-1, false) === 0);
}
// aircraft
check('legacy fighters keep their display controls, airliners and the helicopter do not',
  hasFlares({ category: 'fighter' }) && !hasFlares({ category: 'airliner' }) && !hasFlares({ category: 'helicopter' }) && !hasFlares(null));
check('flight-only airshow aircraft show no flare control, counter or tutorial',
  ['kaan', 'f35'].every(id => !hasFlares({ id, category: 'fighter' })));
{
  const p = dispenserPoints({ length: 15, height: 5 });
  check('dispensers: one each side, aft and below', p.length === 2 && p[0][0] < 0 && p[1][0] > 0 && p[0][2] > 0 && p[0][1] < 0);
}

// input: Space in the air on a fighter = flare, on the ground = brake; B always brake
function kb() {
  const h = {};
  const input = createInput({ addEventListener: (t, f) => { h[t] = f; } });
  const ev = (code) => ({ code, key: code === 'Space' ? ' ' : 'b', repeat: false, metaKey: false, altKey: false, shiftKey: false, target: null, isTrusted: true, preventDefault() {} });
  return { input, down: (c) => h.keydown(ev(c)), up: (c) => h.keyup(ev(c)), step: (s = 0.5) => { for (let t = 0; t < s; t += DT) { input.update(DT); input.flareTaken(); } } };   // (a simulation step each refresh)
}
{
  const k = kb(); k.input.setAircraft({ category: 'fighter' }); k.input.setFlares(true); k.input.setAirborne(false);
  k.down('Space'); k.step();
  check('fighter on the ground: Space brakes, no flare', k.input.state.brake > 0.3 && !k.input.state.flare, `${k.input.state.brake.toFixed(2)}`);
  k.input.setAirborne(true); k.step(0.1);
  check('a Space press that began on the ground stays the brake after lift-off', !k.input.state.flare);
  k.up('Space'); k.step(1);
  k.down('Space'); k.step();
  check('fighter in the air: Space = flare, no brake', k.input.state.flare && k.input.state.brake < 0.01, `${k.input.state.brake.toFixed(2)}`);
  k.down('KeyB'); k.step();
  check('in the air B still brakes', k.input.state.brake > 0.3);
  k.up('KeyB'); k.up('Space'); k.step(0.1);
  check('Space released: flare off', !k.input.state.flare);
  k.down('Space'); k.input.setAirborne(false); k.step(0.1);
  check('touchdown while held: flare off', !k.input.state.flare);
  check('touchdown while held: a press begun in the air stays the flare key, never the brake (F1 text)', k.input.state.brake < 0.01, `${k.input.state.brake.toFixed(2)}`);
  k.up('Space'); k.step(1);
  k.down('Space'); k.step();
  check('a new press on the ground brakes', k.input.state.brake > 0.3 && !k.input.state.flare);
  k.up('Space'); k.step(1);
  // Cmd + Space on macOS: no keyup for Space after Cmd is released first; the flare key must not stick
  k.input.setAirborne(true); k.step(0.1);
  k.down('Space'); k.step(0.1); k.up('MetaLeft'); k.step(0.1);
  check('Cmd released while Space is down (macOS, no Space keyup): flare off', !k.input.state.flare);
  k.input.setAirborne(false); k.step(0.1);
  k.input.setAirborne(true); k.input.touch.flare = true; k.step(0.1);
  check('touch FLARE button in the air', k.input.state.flare);
  k.input.touch.flare = false; k.step(0.1);
  k.down('Space'); k.up('Space'); k.input.update(DT);
  const f1 = k.input.state.flare; k.input.update(DT);
  const f2 = k.input.state.flare; k.input.flareTaken(); k.input.update(DT);
  check('a tap shorter than a frame: flare until a simulation step takes it (refreshes without a step keep it)', f1 && f2 && !k.input.state.flare);
  k.input.touch.flareTap = true; k.input.update(DT);
  check('a touch tap shorter than a frame too', k.input.state.flare);
  k.input.flareTaken(); k.input.update(DT);
  check('… then off', !k.input.state.flare);
}
// gamepad A: brake on the ground, flare in the air
{
  const k = kb(); k.input.setAircraft({ category: 'fighter' }); k.input.setFlares(true); k.input.setAirborne(true);
  const btns = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: btns };
  const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true, writable: true });
  (k.input.update(DT), k.input.flareTaken());
  btns[0].pressed = true; btns[0].value = 1; (k.input.update(DT), k.input.flareTaken());
  const air = k.input.state.flare, airBrake = k.input.state.brake;
  (k.input.update(DT), k.input.flareTaken());
  const held = k.input.state.flare;
  btns[0].pressed = false; btns[0].value = 0; (k.input.update(DT), k.input.flareTaken());
  check('pad A in the air: flare (held), no brake', air && held && airBrake < 0.01 && !k.input.state.flare, `${air} ${held} ${airBrake}`);
  k.input.setAirborne(false); (k.input.update(DT), k.input.flareTaken());
  btns[0].pressed = true; btns[0].value = 1; (k.input.update(DT), k.input.flareTaken());
  check('pad A on the ground: brake, no flare', !k.input.state.flare && k.input.state.brake > 0.5, `${k.input.state.brake}`);
  btns[0].pressed = false; btns[0].value = 0; (k.input.update(DT), k.input.flareTaken());
  if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc); else delete globalThis.navigator;
}
{
  const k = kb(); k.input.setAircraft({ category: 'airliner' }); k.input.setFlares(false); k.input.setAirborne(true);
  k.down('Space'); k.step();
  check('airliner in the air: Space still brakes, no flare', k.input.state.brake > 0.3 && !k.input.state.flare);
}

// display liveries: the keys told once (card) and in the F1 help
{
  const k = displayRows({ smoke: ['white', 'red'], flares: true, mode: 'limited', device: 'keys' });
  check('display rows (keyboard): N smoke with its colours, Space flare (limited text), Space on the ground, B',
    k[0][0] === 'N' && /beyaz → kırmızı → kapalı/.test(k[0][1]) && k[1][0] === 'Boşluk' && /10 hak/.test(k[1][1]) && /ilk atıştan 2 dakika sonra/.test(k[1][1]) && /Yerde/.test(k[2][1]) && k[3][0] === 'B', JSON.stringify(k.map((r) => r[0])));
  const t = displayRows({ smoke: ['white'], flares: true, mode: 'unlimited', device: 'touch' });
  check('display rows (touch): DUMAN and FLARE buttons, unlimited = hold', t.length === 2 && t[0][0] === 'DUMAN' && t[1][0] === 'FLARE' && /basılı/.test(t[1][1]));
  const p = displayRows({ smoke: ['white'], flares: true, device: 'pad' });
  check('display rows (pad): L3 smoke, A flare', p[0][0] === 'L3' && p[1][0] === 'A');
  const h = displayHelp({ smoke: null, flares: true, mode: 'limited', device: 'keys' });
  check('F1 help: a fighter with flares only gets a "Flare" section with the menu mode row', h && h[0].title === 'Flare' && h[0].rows.some((r) => /Sınırsız/.test(r[1])));
  const hd = displayHelp({ smoke: ['white'], flares: true, mode: 'limited', device: 'keys' });
  check('F1 help: a display livery (smoke + flares) gets "Gösteri uçakları"', hd && hd[0].title === 'Gösteri uçakları');
  check('no smoke, no flares: no section', displayHelp({ smoke: null, flares: false }) === null);
  check('the two display teams have a card', DISPLAY_TEAMS.soloturk === 'SoloTürk' && DISPLAY_TEAMS.turkishstars === 'Türk Yıldızları');
  // the toasts "N: gösteri dumanı" and "Boşluk: ısı fişeği": free flight at once, a mission after its own first words, a commemorative flight never
  const m = (phase, tribute) => ({ phase, mission: { tribute } });
  check('key hint: free flight at once, also over another toast', keyHintDue(null, 0, false) && keyHintDue(null, 0, true));
  check('key hint: a mission waits 8 s and for the toast that is up', !keyHintDue(m('run'), 7.9, false) && !keyHintDue(m('run'), 8, true) && keyHintDue(m('run'), 8, false));
  check('key hint: not behind the briefing, at the end or on the card', ['brief', 'ending', 'result'].every((p) => !keyHintDue(m(p), 60, false)));
  check('key hint: never on a commemorative flight', !keyHintDue(m('run', { line: 'Saygıyla anıyoruz.' }), 60, false));
}
let fail = 0;
for (const r of rows) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`); }
console.log(`${rows.length - fail}/${rows.length} passed`);
if (fail) process.exit(1);

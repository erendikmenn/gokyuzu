// The whole page, played: src/app/main.js with everything it starts (menu, aircraft, world, displays, sound) on a made-up browser
// (tests/small-page.mjs). A start and a flight with every aircraft, a player who presses anything, the menu, a mission, a lost connection,
// a lost picture and the flight that comes back, the same flight again with R. Nothing may fail, no number may be broken, no "NaN" or "undefined" may be on the screen.
//   node tests/page.test.mjs [case]        a case: fly:f16:sf, anything:7 (seed; :120 = seconds; :gg-under = in a mission), fingers:7 (a phone), choices:7 (the menu), mission:gg-under …
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

const PLANES = ['f16', 'f22', 'a320neo', 'b737', 'nf5', 'uh60', 'kaan', 'f35', 'f4'], MAPS = ['sf', 'ist', 'tr'];
const CASES = [...PLANES.map((id, k) => `fly:${id}:${MAPS[k % 3]}`), 'anything:3', 'anything:19', 'anything:26', 'anything:41', 'anything:5:45:gg-under', 'again:f16:sf', 'again:uh60:ist', 'fingers:1', 'fingers:2', 'fingers:3', 'menu', 'choices:2', 'choices:33', 'choices:81', 'mission', 'duel', 'offline', 'picture'];
const which = process.argv[2];
if (!which) { // each in its own process: the modules of a page live as long as it does
  const left = [...CASES]; let failed = 0;
  await Promise.all(Array.from({ length: Math.max(2, Math.min(4, availableParallelism() >> 1)) }, async () => {
    for (let c; (c = left.shift());) await new Promise((done) => {
      let out = ''; const p = spawn(process.execPath, [process.argv[1], c]);
      for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
      p.on('close', (code) => { process.stdout.write(out); if (code) { failed++; console.log(`FAIL ${c} (${code})`); } done(); });
    });
  }));
  console.log(failed ? `${failed} of ${CASES.length} cases failed` : `${CASES.length} cases passed`);
  process.exit(failed ? 1 : 0);
}

const { openPage, said, aircraftGlb } = await import('./small-page.mjs');
const { Ev } = await import('./small-dom.mjs');
const { net } = await import('./small-world.mjs');
const [kind, a, b, c] = which.split(':');
const spec = async (id) => (await import(`../src/aircraft/${id}/spec.js`)).default;
function confirmShortcut(page, key) {
  page.key(key);
  const prompt = page.document.body.querySelector('.gk-flight-confirm');
  assert.ok(prompt && page.game.paused, key + ' pauses for confirmation');
  prompt.querySelector('.accept').click();
}

const pass = (text) => { console.log(`PASS ${which}: ${text}`); process.exit(0); };

// what a fresh clone has no files for, and says so
const KNOWN = /assets\/\w+\/(terrain|city)|failed to load|missing - run/;
const words = (n) => (n.hidden ? '' : n.childNodes?.length ? [...n.childNodes].map(words).join(' ') : n.textContent || '');
/** The help card offers the flight lesson again only where there is one to start. */
async function lesson(page, offered, doing) {
  page.key('F1'); await page.fly(0.2);
  assert.equal(!!page.find('Eğitimi yeniden başlat'), offered, `${doing}: "Eğitimi yeniden başlat" in the help`);
  page.key('F1'); await page.fly(0.2);
}
/** Nothing failed, every number is one, and so is every number on the screen. */
function look(page, doing = '') {
  const bad = said.errors.filter((e) => !KNOWN.test(e));
  assert.equal(bad.length, 0, `${doing}: ${bad[0]}`);
  const g = page.game, f = g?.flight, eye = g?.camera?.position ?? { x: 0, y: 0, z: 0 };
  if (f) for (const k of ['x', 'y', 'z']) assert.ok(Number.isFinite(f.position[k]) && Number.isFinite(f.velocity[k]), `${doing}: the aircraft's ${k} is a number`);
  assert.ok([eye.x, eye.y, eye.z].every(Number.isFinite), `${doing}: the camera is somewhere`);
  const t = words(page.document.body), w = /\bNaN\b|\bundefined\b|\[object |\bInfinity\b/.exec(t);
  assert.ok(!w, `${doing}: on the screen: "${w && t.slice(Math.max(0, w.index - 60), w.index + 60)}"`);
}
async function start(search, o = {}) {
  const page = await openPage(`?telemetry=${o.stats ? 1 : 0}&${search}`, o);
  await page.until(() => page.game && page.game.readyAt, 60);
  look(page, 'the start');
  return page;
}
const glb = async (id) => ({ '.glb': aircraftGlb(await spec(id)) });
const seen = { 'gokyuzu.settings': JSON.stringify({ tutorial: false }) };
const at = (page) => ({ ...page.game.flight.position });
const far = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
const drawn = (page) => page.cards.reduce((n, c) => n + c.draws, 0);

const AWAY = /Ana menü|Menü|Görev olarak|Yeni oyun|uçak değiş|Başka/i;   // buttons that leave the page

if (kind === 'fly') {
  // the start the menu offers for the aircraft; every key of the help card, the pause, the seat and the way round
  const page = await start(`map=${b}&aircraft=${a}`, { files: await glb(a), store: seen }), g = page.game;
  assert.equal(g.choice.aircraftId, a); assert.equal(g.choice.map, b);
  const from = at(page), pictures = drawn(page), air = !g.flight.onGround;
  page.key('Digit8');
  if (a === 'uh60') page.key('KeyX', 'down');
  await page.fly(8); look(page, 'full power'); page.key('KeyX', 'up');
  for (const k of ['KeyL', 'KeyK', 'KeyK', 'KeyM', 'KeyM', 'KeyH', 'KeyH', 'KeyO', 'KeyO', 'KeyJ', 'KeyJ', 'KeyI', 'KeyI', 'KeyY', 'KeyY', 'KeyF', 'KeyV', 'F1', 'F1', 'KeyC', 'KeyC', 'KeyC', 'KeyC', 'KeyC', 'KeyC', 'KeyC', 'KeyT', 'KeyT']) {
    page.key(k); await page.fly(0.4); look(page, k);
  }
  page.key('KeyS', 'down'); await page.fly(1); page.key('KeyS', 'up'); await page.fly(1);
  assert.ok(far(from, at(page)) > (a === 'uh60' ? 20 : 150), `it went ${far(from, at(page)).toFixed(0)} m`);
  assert.ok(drawn(page) - pictures > page.frames, `${drawn(page) - pictures} things drawn in ${page.frames} frames`);
  page.key('KeyP'); await page.fly(0.2); assert.equal(g.paused, true, 'P stops it');
  const stood = at(page); await page.fly(1); assert.equal(far(stood, at(page)), 0, 'and it stands');
  page.key('KeyP'); await page.fly(1); assert.equal(g.paused, false); look(page, 'going on');
  // the help card: Esc and a click beside it close the card and nothing else, in the flight and over the pause screen
  for (const held of [false, true]) for (const way of ['Escape', 'click']) {
    if (held) { page.key('KeyP'); await page.fly(0.2); page.find('Kontroller').click(); } else page.key('F1'); await page.fly(0.2);
    assert.ok(g.helpVisible, 'the help is open'); if (way === 'click') page.document.body.querySelectorAll('.gkh-help')[0].click(); else page.key('Escape'); await page.fly(0.2);
    assert.deepEqual([g.helpVisible, g.paused], [false, held], `the help ${held ? 'over the pause screen' : 'in the flight'}, ${way}: [open, paused]`);
    if (held) { page.key('Escape'); await page.fly(0.2); assert.equal(g.paused, false, 'the next Esc goes on with the flight'); }
  }
  // P goes on with the flight and takes the card with it. A pad's buttons do nothing under the settings (START went on with the flight behind them, HOME
  // opened the card, BACK started again); with the settings gone they do
  const over = () => [page.document.body.querySelectorAll('.gkp').length, g.helpVisible, g.paused];
  page.key('KeyP'); await page.fly(0.2); page.find('Kontroller').click(); await page.fly(0.2); page.key('KeyP'); await page.fly(0.2); assert.deepEqual(over(), [0, false, false], 'P over the card');
  { const pad = { id: 'pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }, before = navigator.getGamepads;
    const press = async (b) => { pad.buttons[b].pressed = true; await page.fly(0.1); pad.buttons[b].pressed = false; await page.fly(0.1); };
    navigator.getGamepads = () => [pad]; await page.fly(2); page.key('KeyP'); await page.fly(0.2); page.find('Ayarlar').click(); await page.fly(0.3); const still = at(page);
    for (const [b, name] of [[9, 'START'], [16, 'HOME'], [8, 'BACK']]) { await press(b); assert.deepEqual([...over(), far(still, at(page))], [1, false, true, 0], `${name} under the settings`); }
    page.key('Escape'); await page.fly(0.4); assert.deepEqual(over(), [0, false, true], 'Esc closes the settings');
    await press(16); assert.deepEqual(over(), [0, true, true], 'HOME opens the card'); page.key('Escape'); await page.fly(0.4); assert.deepEqual(over(), [0, false, true], 'Esc closes the card');
    await press(9); assert.deepEqual(over(), [0, false, false], 'START goes on with the flight');
    navigator.getGamepads = before; await page.fly(0.2); }
  assert.equal(page.left.length, 0, 'nobody left');
  pass(`${air ? 'in the air' : 'from the ground'}, ${far(from, at(page)).toFixed(0)} m`);
}

if (kind === 'anything') {
  // a player who presses anything: keys (held and short), buttons, the mouse, another window size, another tab
  let seed = +a; const s0 = +a, SEC = +(b || 45);
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, pick = (l) => l[Math.floor(rnd() * l.length)];
  for (let k = 0; k < 2; k++) rnd();
  const id = process.env.AC || pick(PLANES), map = process.env.MAP || pick(MAPS), extra = pick(['', '&night=1', '&quality=low', '&quality=ultra', '&fuel=unlimited']);
  const files = await glb(id);
  if (c) for (const p of PLANES) for (const [k, v] of Object.entries(await glb(p))) files[`/${p}/${p}${k}`] = v;
  const page = await start(`map=${c ? process.env.MAP || 'sf' : map}&${c ? `mission=${c}` : `aircraft=${id}`}${extra}`, { files, store: rnd() < 0.5 ? { 'gokyuzu.settings': JSON.stringify({ tutorial: rnd() < 0.5, assist: rnd() < 0.5 }) } : {} });
  const HELD = ['KeyS', 'KeyW', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'KeyZ', 'KeyB', 'Space'];
  const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((k) => `Key${k}`).concat([...'0123456789'].map((k) => `Digit${k}`), ['Space', 'Escape', 'Enter', 'F1', 'Comma', 'Period', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Minus', 'Equal']);   // (Tab: the menu)
  const did = [], show = page.document;
  if (c) { assert.equal(page.game.mission.phase, 'brief'); page.key('Enter'); await page.fly(0.2); assert.equal(page.game.mission.phase, 'run', 'Enter starts the mission'); }
  try {
    for (let t = 0; t < SEC && !page.left.length; t += 0.2) {
      const r = rnd();
      if (r < 0.4) { const k = pick(HELD), s = 0.2 + rnd() * 3; did.push(`${k} ${s.toFixed(1)} s`); page.key(k, 'down'); await page.fly(s); page.key(k, 'up'); t += s; }
      else if (r < 0.7) { const k = pick(KEYS), shiftKey = rnd() < 0.1; did.push(k + (shiftKey ? '+shift' : '')); page.key(k, 'tap', shiftKey ? { shiftKey } : {}); }
      else if (r < 0.88) { const l = page.buttons().filter((x) => !AWAY.test(x.textContent)); if (l.length) { const x = pick(l); did.push(`"${x.textContent.slice(0, 30)}"`); x.click(); } }
      else if (r < 0.92) {
        const [w, h] = pick([[1280, 720], [800, 600], [2560, 1440], [0, 0], [390, 844]]); did.push(`window ${w}x${h}`);
        page.window.innerWidth = globalThis.innerWidth = w; page.window.innerHeight = globalThis.innerHeight = h; page.window.dispatchEvent(new Ev('resize', { bubbles: false }));
      } else if (r < 0.95) {
        did.push('another tab'); show.hidden = true; show.visibilityState = 'hidden'; show.dispatchEvent(new Ev('visibilitychange')); await page.fly(1);
        show.hidden = false; show.visibilityState = 'visible'; show.dispatchEvent(new Ev('visibilitychange'));
      } else {
        did.push('mouse'); const cv = page.game.renderer.domElement, x = rnd() * 1000, y = rnd() * 700;
        for (const [n, dx] of [['pointerdown', 0], ['pointermove', 40], ['pointerup', 40], ['wheel', 40]]) cv.dispatchEvent(new Ev(n, { pointerId: 1, pointerType: 'mouse', clientX: x + dx, clientY: y, movementX: dx, movementY: 5, button: 0, buttons: 1, deltaY: (rnd() - 0.5) * 400, deltaMode: 0 }));
      }
      await page.fly(0.2);
      look(page, did.at(-1));
    }
  } catch (e) { console.log(`seed ${s0}, ${id} over ${map}${extra}, the last steps: ${did.slice(-14).join(' | ')}`); throw e; }
  pass(`${c || `${id} over ${map}`}${extra}, ${did.length} steps${c ? `, ${page.game.mission.phase}` : ''}${page.left.length ? `, left with ${did.at(-1)}` : ''}`);
}

if (kind === 'again') {
  // whatever was done in a flight, R gives the aircraft and the controls of a flight nobody has touched (the lights and doors stay as they were left)
  const page = await start(`map=${b}&aircraft=${a}`, { files: await glb(a), store: seen }), g = page.game, { patchSettings } = await import('../src/core/settings.js');
  let seed = 7; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, pick = (l) => l[Math.floor(rnd() * l.length)];
  const OWN = /^flight\.(sys\.lightsOn|lights\.|doors$|_visual\.(canopy|time)|_time$|_stepCount|_emergAt|_decel|_abWas|_warnTimer|_runwayTimer|_govI|autopilot\.(altitude|heading|speed)$)|synced/;   // the clock, what only counts while it is on
  const flat = (o, at, out, d = 0) => { for (const [k, v] of Object.entries(o || {})) { if (OWN.test(`${at}.${k}`)) continue; if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[`${at}.${k}`] = v; else if (v && d < 1 && Object.getPrototypeOf(v) === Object.prototype) flat(v, `${at}.${k}`, out, d + 1); } return out; };
  const again = async () => { for (let k = 0; k < 6 && (g.paused || g.helpVisible || page.document.body.querySelectorAll('.gkp').length); k++) { page.key('Escape'); await page.fly(0.5); } assert.equal(g.paused, false, 'Esc leads back to the flight');
    patchSettings({ assist: true, invertPitch: false, muted: false, hudMode: null }); await page.fly(0.3); confirmShortcut(page, 'KeyR'); await page.fly(4); return flat(g.flight, 'flight', flat(g.input, 'input', {})); };
  await page.fly(1); await again(); const fresh = await again(), HELD = ['KeyS', 'KeyW', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'KeyZ', 'KeyX', 'KeyB', 'Space'], did = [];
  const KEYS = [...'CFGHIJKLMNOTUVY'].map((k) => `Key${k}`).concat([...'0123456789'].map((k) => `Digit${k}`), ['F1', 'F2', 'Comma', 'Period', 'Enter', 'Escape', 'KeyP']);
  for (let n = 0; n < 4; n++) {
    did.length = 0; for (let k = 0; k < 30; k++) { const hold = rnd() < 0.5, c = pick(hold ? HELD : KEYS); did.push(c); if (hold) page.key(c, 'down'); else page.key(c); await page.fly(0.3 + 2 * rnd()); if (hold) page.key(c, 'up'); }
    const now = await again(); look(page, 'R');
    for (const [k, v] of Object.entries(fresh)) assert.ok(Object.is(now[k], v) || typeof v === 'number' && Math.abs(now[k] - v) <= 0.02 * Math.max(1, Math.abs(v)), `${a}, after ${did.join(' ')} and R: ${k} is ${now[k]}, in a flight nobody touched ${v}`);
  }
  pass(`four times 30 things done, then R: ${Object.keys(fresh).length} values as in a flight nobody touched`);
}

if (kind === 'fingers') {
  // a phone in the hands of a player with up to three fingers anywhere on the controls, turned upright and back now and then
  let seed = +a; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, pick = (l) => l[Math.floor(rnd() * l.length)], SEC = +(b || 45);
  for (let k = 0; k < 2; k++) rnd();
  const id = process.env.AC || pick(PLANES), map = process.env.MAP || pick(MAPS), phone = pick(['android', 'iphone']), did = [], down = new Map();
  const page = await start(`map=${map}&aircraft=${id}`, { files: await glb(id), phone, store: rnd() < 0.5 ? seen : {} });
  const nodes = () => page.document.body.querySelectorAll('div, button, canvas').filter((x) => !AWAY.test(x.textContent) || x.children.length > 3);
  try {
    for (let t = 0; t < SEC && !page.left.length; t += 0.3) {
      const r = rnd(), n = 1 + Math.floor(rnd() * 3);
      if (r < 0.3 && !down.has(n)) { const at = [pick(nodes()), rnd() * 844, rnd() * 390]; down.set(n, at); did.push(`finger ${n} on ${at[0].className || at[0].tagName}`); page.finger(n, at[0], 'down', at[1], at[2]); }
      else if (r < 0.6 && down.size) { const [k, at] = pick([...down]); at[1] += (rnd() - 0.5) * 200; at[2] += (rnd() - 0.5) * 200; did.push(`${k} moves`); page.finger(k, at[0], 'move', at[1], at[2]); }
      else if (r < 0.8 && down.size) { const [k, at] = pick([...down]); down.delete(k); did.push(`${k} up`); page.finger(k, at[0], rnd() < 0.1 ? 'cancel' : 'up', at[1], at[2]); }
      else if (r < 0.95) { const l = page.buttons().filter((x) => !AWAY.test(x.textContent)); if (l.length) { const x = pick(l); did.push(`"${x.textContent.slice(0, 30) || x.className}"`); page.finger(1, x, 'down'); page.finger(1, x, 'up'); x.click(); } }
      else { const [w, h] = globalThis.innerWidth > globalThis.innerHeight ? [390, 844] : [844, 390]; did.push(`turned to ${w}x${h}`); page.window.innerWidth = globalThis.innerWidth = w; page.window.innerHeight = globalThis.innerHeight = h; for (const e of ['orientationchange', 'resize']) page.window.dispatchEvent(new Ev(e, { bubbles: false })); }
      await page.fly(0.3); look(page, did.at(-1));
    }
  } catch (e) { console.log(`seed ${a}, ${id} over ${map}, ${phone}, the last steps: ${did.slice(-14).join(' | ')}`); throw e; }
  pass(`${id} over ${map}, ${phone}, ${did.length} steps${page.left.length ? `, left with ${did.at(-1)}` : ''}`);
}

if (kind === 'menu') {
  // no aircraft in the address: the menu, another aircraft, the big button, a flight, Tab leads back
  const page = await openPage('?telemetry=0&map=ist', { files: await glb('b737'), store: seen });
  await page.until(() => page.document.body.querySelector('.gkm-fly'), 30, 'the menu');
  await page.fly(1); assert.ok(!page.game.readyAt, 'the menu waits');
  // (a Windows / Linux page: the controls card may not name Shift, Windows answers five of them with a window of its own)
  const keysOf = (label) => { const r = page.document.body.querySelectorAll('.gkm-ctrl-row').find((x) => x.children[0].textContent === label); return r ? r.querySelectorAll('kbd').map((k) => k.textContent).join(' ') : null; };
  assert.match(keysOf('Gaz'), /^X/); assert.match(keysOf('Art yakıcı'), /X$/, `a fighter's burner: ${keysOf('Art yakıcı')}`);
  const card = page.document.body.querySelectorAll('button').find((x) => /737/.test(x.textContent) && !x.classList.contains('gkm-fly'));
  assert.ok(card, 'the 737 is on the menu'); card.click(); await page.fly(1);
  page.document.body.querySelector('.gkm-fly').click();
  await page.until(() => page.game.readyAt, 60, 'the flight');
  assert.equal(page.game.choice.aircraftId, 'b737'); await page.fly(5); look(page, 'after the menu');
  page.key('Tab');
  assert.equal(page.left.length, 0, 'Tab alone cannot end the flight');
  page.key('Escape'); await page.fly(0.5);
  assert.equal(page.left.length, 0);
  confirmShortcut(page, 'Tab'); await page.fly(0.5);
  assert.equal(page.left.length, 1, 'Tab leads back to the menu');
  pass(`the chosen aircraft at ${page.game.choice.spawnId}`);
}

if (kind === 'choices') {
  // a player who tries everything on the menu, then flies what is chosen
  let seed = +a; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, pick = (l) => l[Math.floor(rnd() * l.length)];
  for (let k = 0; k < 2; k++) rnd();
  const files = {};
  for (const id of PLANES) for (const [k, v] of Object.entries(await glb(id))) files[`/${id}/${id}${k}`] = v;
  const page = await openPage(`?telemetry=0&map=${pick(MAPS)}`, { files: { ...files, ...(await glb('f16')) }, store: rnd() < 0.5 ? seen : {} }), did = [];
  await page.until(() => page.document.body.querySelector('.gkm-fly'), 30, 'the menu');
  try {
    for (let k = +(b || 60); k > 0 && !page.game?.readyAt && !page.left.length; k--) {
      const l = page.buttons().filter((x) => !AWAY.test(x.textContent));
      if (rnd() < 0.8 && l.length) { const x = pick(l); did.push(`"${x.textContent.slice(0, 40)}"`); x.click(); } else { const key = pick(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'Tab', 'KeyM', 'Space']); did.push(key); page.key(key); }
      await page.fly(0.3); look(page, did.at(-1));
    }
    for (let k = 0; k < 8 && !page.left.length && !page.game?.readyAt; k++) { // whatever is open: Esc closes it, and the big button works
      const go = page.document.body.querySelector('.gkm-fly'); if (!go || go.closest('.gkm-out')) break;
      go.click(); await page.fly(1); page.key('Escape'); await page.fly(0.5);
    }
    if (!page.left.length) { await page.until(() => page.game?.readyAt || page.left.length, 60, 'the flight'); await page.fly(5); look(page, 'the flight'); }
  } catch (e) { console.log(`seed ${a}, the last steps: ${did.slice(-14).join(' | ')}`); throw e; }
  pass(`${did.length} steps, ${page.left.length ? `left with ${did.at(-1)}: ${page.left[0]}` : `${JSON.stringify(page.game.choice)}`}`);
}

if (kind === 'mission') {
  const files = {};
  for (const id of PLANES) for (const [k, v] of Object.entries(await glb(id))) files[`/${id}/${id}${k}`] = v;
  const page = await start(`mission=${a || 'climb'}`, { files: { ...files, ...(await glb('f16')) }, store: seen, stats: true }), g = page.game;
  assert.ok(g.mission, 'the mission runs'); assert.equal(g.choice.mission?.id ?? g.mission.id ?? g.mission.def?.id, a || 'climb');
  look(page, 'the briefing'); assert.equal(g.mission.phase, 'brief');
  page.key('Enter'); await page.fly(0.2); assert.equal(g.mission.phase, 'run', 'Enter starts it');
  page.key('Digit0'); page.key('KeyS', 'down'); await page.fly(1.5); page.key('KeyS', 'up'); await page.fly(8); look(page, 'the climb');
  await lesson(page, false, 'a mission');
  const told = [], ask = globalThis.fetch, flown = g.mission.debug();
  globalThis.fetch = (u, i) => { if (/_e\?/.test(u)) told.push(Object.fromEntries(new URLSearchParams(String(u).split('?')[1]))); return ask(u, i); };
  confirmShortcut(page, 'KeyR'); await page.fly(3); look(page, 'once more'); assert.ok(g.mission, 'R starts it again');
  const quit = told.find((e) => e.t === 'mission' && e.st === 'quit');
  assert.ok(flown.phase === 'run' && flown.t > 5 && quit?.why === 'restart' && Math.abs(quit.sec - flown.t) < 0.2, `given up after ${flown.t} s (${flown.phase}), counted ${JSON.stringify(quit)}`);
  pass('started, flown, started again');
}

if (kind === 'duel') {
  // the duel window of the menu, a round to its end with the radar on and a missile fired
  const page = await openPage('?telemetry=0&map=sf', { files: await glb('f16'), store: seen });
  await page.until(() => page.document.body.querySelector('.gkm-fly'), 30, 'the menu'); await page.fly(1);
  page.find('Dogfight').click(); await page.until(() => page.modal, 20, 'the duel window'); look(page, 'the duel window');
  page.find('Düelloya başla').click();
  await page.until(() => page.game?.readyAt, 60, 'the duel');
  assert.ok(page.game.choice.duel, 'a duel'); look(page, 'the duel starts');
  assert.deepEqual(page.game.input.bindings.filter(b=>b.label.startsWith('Dogfight')).map(b=>b.keys),['1','Backspace','Enter']);
  await lesson(page, false, 'a duel');
  page.key('Digit9'); await page.fly(4); page.key('Backspace');
  assert.ok(!page.game.input.bindings.some(b=>b.keys==='1 … 9  ·  0'));
  for (const key of ['F1','KeyP','KeyJ']) {
    page.key(key);await page.fly(.2);
    const throttle=page.game.input.state.throttle, spent=page.game.duel.match.you.spent;
    page.key('Digit1');await page.fly(.15);
    assert.equal(page.game.input.state.throttle,throttle,key+' must not turn the trigger into a throttle preset');
    assert.equal(page.game.duel.match.you.spent,spent);
    page.key(key);await page.fly(.2);
  }
  assert.equal(page.game.duel.match.you.fired,1,'one launch from the menu flight');
  for (let k = 0; k < 40 && !page.left.length; k++) { const turn = k % 4 < 2 ? 'KeyA' : 'KeyS'; page.key(turn, 'down'); await page.fly(1.5); page.key(turn, 'up'); await page.fly(1.5); look(page, `${3 * k} s of the duel`); }
  await page.fly(1); look(page, 'after the duel');
  pass('duel menu, bindings, missile launch and manoeuvres');
}

if (kind === 'offline') {
  const page = await start('map=ist&aircraft=nf5', { files: await glb('nf5'), store: seen }), from = at(page);
  await page.fly(4); net.down = true;
  for (let k = 0; k < 10; k++) { page.key(k % 2 ? 'KeyC' : 'KeyL'); await page.fly(3); look(page, `${3 * k} s without a connection`); }
  net.down = false; await page.fly(20); look(page, 'the connection is back');
  await lesson(page, true, 'a free flight');
  assert.equal(page.left.length, 0); assert.ok(far(from, at(page)) > 500 || page.game.flight.crashed);
  pass(`30 s without a connection, ${(far(from, at(page)) / 1000).toFixed(1)} km`);
}

if (kind === 'picture') {
  // the card is lost for good in flight: the page opens again on the same flight (the second page is a process of its own)
  if (!a) {
    const page = await start('map=ist&aircraft=f16&spawn=IST-AIR-BOGAZ', { files: await glb('f16'), store: seen });
    page.key('KeyO'); await page.fly(8);
    page.cards.find((c) => c.canvas === page.game.renderer.domElement).lose();
    await page.until(() => page.left.length, 60, 'the page opens again');
    look(page, 'the lost picture');
    assert.match(page.left[0], /[?&]resume=1/, page.left[0]);
    const next = JSON.stringify({ url: page.left[0], session: page.session, at: at(page) });
    const p = spawn(process.execPath, [process.argv[1], 'picture:again'], { env: { ...process.env, NEXT: next }, stdio: 'inherit' });
    process.exit(await new Promise((r) => { p.on('close', r); }));
  }
  const next = JSON.parse(process.env.NEXT), page = await openPage(new URL(next.url, 'https://example.org/').search, { files: await glb('f16'), store: seen, session: next.session });
  await page.until(() => page.game && page.game.readyAt, 60); look(page, 'back');
  const g = page.game, d = far(next.at, at(page));
  assert.equal(g.choice.aircraftId, 'f16'); assert.equal(g.choice.map, 'ist'); assert.ok(!g.flight.onGround, 'in the air');
  assert.ok(d < 1500, `back ${d.toFixed(0)} m from where the picture was lost`);
  await page.fly(5); look(page, 'going on'); assert.ok(!g.flight.crashed);
  await lesson(page, false, 'a flight that came back');
  pass(`the same flight, ${d.toFixed(0)} m away`);
}
throw new Error(`no such case: ${which}`);

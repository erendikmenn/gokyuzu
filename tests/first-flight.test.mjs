// The first flight's lessons (src/ui/tutorial.js, tutorial-steps.js), flown by someone who knows nothing but what the card says: the keys it names
// are pressed as it says, in the real input module and flight model. Every aircraft, from the runway, in the air and on final, with "Destekli uçuş"
// on and off: every lesson comes to its end and nobody crashes. Then every text for a keyboard, a pad and a phone.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setupPage, Ev } from './small-dom.mjs';
const page = setupPage({ store: { 'gokyuzu.settings': '{}' } });
let clock = 1e6; performance.now = () => clock;
let timers = [], order = 0;
globalThis.setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++order, at: clock + (+ms || 0), run: () => f(...a) }); return order; }; globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
const pass = (ms) => { clock += ms; for (const t of timers.filter((x) => x.at <= clock)) { timers = timers.filter((x) => x !== t); t.run(); } };

const { createOnboarding } = await import('../src/ui/tutorial.js');
const { pickScenario } = await import('../src/ui/tutorial-steps.js');
const { keySet } = await import('../src/ui/tutorial-keys.js');
const { createInput } = await import('../src/flight/input.js');
const { createFixedWingModel } = await import('../src/flight/fixedwing.js');
const { createHelicopterModel } = await import('../src/flight/helicopter.js');
const { runwayEnds } = await import('../src/flight/fixedwing-autopilot.js');
const { buildSpawns } = await import('../src/app/spawns.js');
const { AIRCRAFT } = await import('../src/aircraft/registry.js');
const { patchSettings } = await import('../src/core/settings.js');

const KT = 0.514444, GROUND = 3, DT = 1 / 30;
const runways = JSON.parse(readFileSync(new URL('../data/sf/runways.json', import.meta.url), 'utf8')), ends = runwayEnds(runways);
const onRunway = (x, z) => ends.some((e) => { const a = (x - e.px) * e.dx + (z - e.pz) * e.dz; return a >= 0 && a <= e.length && Math.abs((x - e.px) * -e.dz + (z - e.pz) * e.dx) <= e.width / 2; });
const world = { runways, getGroundHeight: () => GROUND, isWater: () => false, isOnRunway: onRunway, getObstacleHeight: () => -Infinity, hitTest: () => null };
const spawns = Object.fromEntries(buildSpawns(runways).map((s) => [s.id, s]));
const only = process.argv[2];
const CODE = { Shift: 'ShiftLeft', Boşluk: 'Space' }, code = (k) => CODE[k] ?? (/^\d$/.test(k) ? `Digit${k}` : `Key${k}`);

/** One flight. The hands: `card` is all they see, with the aircraft's own gauges for the numbers the card names. */
async function fly(id, spawnId, assist) {
  for (const n of [...document.body.children]) n.remove(); page.window._l = []; document._l = []; timers = [];
  page.store.delete('gokyuzu.tutorial'); patchSettings({ assist, tutorial: true });
  const spec = (await import(`../src/aircraft/${id}/spec.js`)).default, heli = spec.category === 'helicopter', s = spawns[spawnId];
  const f = (heli ? createHelicopterModel : createFixedWingModel)(spec, { failureSeed: 1 }), h = {}, down = new Set();
  const input = createInput({ addEventListener: (t, g) => { (h[t] ??= []).push(g); }, removeEventListener() {} }); input.setAircraft(spec);
  for (const a of ['gear', 'flapsUp', 'flapsDown', 'speedbrake', 'reverser', 'autopilot']) input.on(a, () => f.command(a));
  const key = (type, k) => { for (const g of h[type] || []) g({ code: code(k), key: '', repeat: false, metaKey: false, altKey: false, ctrlKey: false, shiftKey: false, target: null, isTrusted: true, preventDefault() {}, stopPropagation() {} }); };
  const hold = (k, on = true) => { if (on === down.has(k)) return; if (on) down.add(k); else down.delete(k); key(on ? 'keydown' : 'keyup', k); }, tap = (k) => { key('keydown', k); key('keyup', k); }, free = (...keep) => { for (const k of [...down]) if (!keep.includes(k)) hold(k, false); };
  f.reset({ x: s.x, z: s.z, heading: s.heading, altitude: s.altitude, speed: s.altitude ? spec.spawnSpeed : undefined }, world);
  input.setThrottle(f.pendingThrottle ?? f.throttle ?? 0); f.pendingThrottle = null;
  globalThis.__game = { get flight() { return f; } };
  if (assist) f.setAssist(true);
  const o = createOnboarding(document.body, { input });
  const began = o.begin({ flight: f, def: { id, spec, name: id }, spawn: s });
  assert.ok(began, 'the lesson starts');
  const steps = []; let lit = false, swing = 0, rolled = 0, speed = null, last = null, since = 0, next = 0, t = 0, mark = null;
  for (; t < 1500 && !f.crashed; t += DT) {
    const d = o.debug().tutorial; if (!d) break;
    swing += ((f.roll - rolled) / DT - swing) * 0.5; rolled = f.roll;
    const where = `${d.step}/${d.phase}`;
    if (where !== last) { if (d.step !== last?.split('/')[0]) steps.push({ id: d.step, at: t }); last = where; since = t; next = t + 0.8; mark = null; free(); }   // (0.8 s to read it)
    if (d.step === 'ab' && input.state.throttle > 0.91) lit = true;
    if (d.ok) free(); else if (t >= next) act(d);
    if (!f.onGround && !assist && !/app|touch|stop|pitch/.test(d.step) && !heli) { const low = f.pitch < 8 && f.verticalSpeed < 1; if (low !== down.has('S')) hold('S', low); if (low) hold('W', false); if (d.step !== 'roll') level(); }   // (nobody watches the ground come up)
    input.update(DT); f.step?.(DT, input.state, world); if (!f.step) f.update(DT, input.state, world);
    if (f.pendingThrottle != null) { input.setThrottle(f.pendingThrottle); f.pendingThrottle = null; }
    o.update(DT, f, { view: 'exterior', paused: false }); pass(DT * 1000);
    if (steps.at(-1) && t - since > 400) break;
    if (process.env.IZ && Math.round(t / DT) % 15 === 0) console.log(t.toFixed(1), d.step, d.phase, [...down].join(''), 'kol', input.state.throttle.toFixed(2), 'kt', (f.ias / KT).toFixed(0), 'yunuslama', f.pitch.toFixed(1), 'yatış', f.roll.toFixed(1), 'agl', f.agl.toFixed(0), 'flap', f.flapsIndex);
  }
  const end = o.debug().tutorial;
  return { steps: steps.map((x) => x.id), t, lit, crashed: f.crashed && (f.crashReason || 'crash'), left: end && `${end.step} (${end.phase}): ${end.text}`, f, status: JSON.parse(page.store.get('gokyuzu.tutorial') || '{}') };

  /** Wings level, in short presses that stop before they are (as "kısa bas" says). */
  function level() { const r = f.roll + swing * 0.35; hold('A', r > 4); hold('D', r < -4); }
  /** Down to the runway by eye: the nose for the sink that leads to its beginning, the wings for its middle. */
  function glide() {
    const e = ends.find((q) => q.name === 'KSFO 28L'), far = (e.x - f.position.x) * e.dx + (e.z - f.position.z) * e.dz + 300, side = (f.position.x - e.x) * -e.dz + (f.position.z - e.z) * e.dx;
    const sink = -f.verticalSpeed, low = f.agl < 9, need = low ? 1 : Math.max(1, (f.position.y - GROUND) / Math.max(20, far / f.groundSpeed)), press = Math.floor(t / DT) % 12 < (low ? 7 : 4), off = sink - need, up = keySet('kb').label('thrUp');
    hold('S', press && off > 0.6 && f.pitch < 13); hold('W', press && off < -0.6 && !low); speed ??= f.ias;                                              // (short presses, a look in between)
    hold(up, !low && press && f.ias < speed - 1.5); hold('Z', low || (press && f.ias > speed + 4));
    const roll = Math.max(-12, Math.min(12, -side * 0.08)); hold('D', f.roll < roll - 3); hold('A', f.roll > roll + 3);
  }
  function act(d) {
    const x = d.text, m = (re) => re.exec(x);
    const kt = f.ias / KT;
    if (/İNİŞE GEÇ düğmesine/.test(x)) { const b = [...document.body.querySelectorAll('.gka-btn')].find((n) => n.classList.contains('on') && /İNİŞE GEÇ/.test(n.textContent)); if (b) b.dispatchEvent(new Ev('click')); next = t + 2; return; }
    if (/Hız \d+ kt olunca/.test(x) || /Otopilot süzülür|Destek (güvenli|frenliyor)|Takım, flap ve hız otomatik|Ok ve kapılar/.test(x)) return;                  // (wait, or let it fly)
    let k = m(/Tuşu bırak, sonra (\S+) tuşuna yeniden basıp basılı tut/) || m(/(\S+) tuşunu bırak ve yeniden bas/); if (k) { if (!mark) { mark = t; free(); next = t + 0.4; } else hold(k[1]); return; }
    k = m(/kt’yi geçince (\S+) tuşuna bas/); if (k) { if (kt >= +m(/Hız (\d+)/)[1]) tap(k[1]); else hold('W', f.pitch > 6); next = t + 0.5; return; }
    k = m(/(\S+) tuşunu basılı tut; birkaç metre yüksel, sonra (\S+) tuşuna bas/); if (k) { hold(k[1], f.agl < 4); return; }
    k = /ile süzülüşü, .* ile piste hizayı|Pist ekranın ortasında kalsın/.test(x) ? ['', 'W'] : /otomatik ILS inişi/.test(x) && ['', 'O']; if (k) { if (k[1] === 'O') { tap('O'); next = t + 5; } else glide(); return; }
    if (/Alçalma 700|Çok hızlı alçalıyorsun/.test(x)) { glide(); return; }
    k = m(/burnu indirir|burnu eğer/); if (k) { const up = Math.floor(t / 0.6) % 2; hold(up ? 'S' : 'W'); hold(up ? 'W' : 'S', false); return; }
    if (/Yatış 20° olsun/.test(x)) { hold('D'); return; }
    if (/yatış 0° olsun/.test(x)) { level(); return; }
    if (/gazı artırır|kolektifi artırır/.test(x)) { hold('Z'); return; }
    if (/45° dön/.test(x)) { hold('E'); return; }
    k = m(/(\S+) tuşuna bir kez bas/); if (k) { if (!mark) { mark = t; tap(k[1]); if (/kolektif|gaz/i.test(x)) { hold(k[1]); } } else free(); return; }
    k = m(/(\S+) tuşunu basılı tut/) || m(/(\S+) yarım saniye/); if (k) { hold(k[1]); return; }
    k = m(/(\S+) tuşuna bas/); if (k) { tap(k[1]); next = t + 1.5; return; }
    if (d.step !== 'free') throw new Error(`nothing to do in "${x}"`);
  }
}

const want = {
  runway: { fighter: 'mil ab rotate gear free', airliner: 'thr rotate gear flaps free', helicopter: 'lift hover forward turn free' }, air: { fighter: 'pitch roll throttle free', airliner: 'pitch roll throttle free', helicopter: 'pitch roll collective free' },
  final: { fighter: 'app touch stop free', airliner: 'app touch stop free' },
  runwayAs: { fighter: 'mil rotate gear app land stop free', airliner: 'thr rotate gear app land stop free', helicopter: 'lift forward turn land free' }, airAs: { fighter: 'pitch roll app land stop free', airliner: 'pitch roll app land stop free', helicopter: 'pitch roll land free' },
  finalAs: { fighter: 'app land stop free', airliner: 'app land stop free' },
};
for (const A of AIRCRAFT.filter((a) => !only || a.id === only)) {
  const spec = (await import(`../src/aircraft/${A.id}/spec.js`)).default, cat = spec.category;
  for (const [kind, spawn] of [['runway', 'KSFO-28R'], ['air', 'AIR-CITY'], ['final', 'AIR-SFO-FINAL']]) for (const assist of [false, true]) {
    if (cat === 'helicopter' && kind === 'final') continue;
    const w = want[kind + (assist ? 'As' : '')][cat], name = `${A.id} ${kind}${assist ? ', assisted' : ''}`;
    let r; try { r = await fly(A.id, spawn, assist); } catch (e) { r = { steps: [], error: e.message }; }
    const ok = !r.error && !r.crashed && !r.left && r.steps.join(' ') === w && (!/ ab /.test(w) || r.lit) && Object.values(r.status).some((v) => v === 'done' || v?.s === 'done' || /done/.test(JSON.stringify(v)));
    console.log(`${ok ? 'ok ' : 'YOK'} ${name}: ${r.steps.join(' ')} ${Math.round(r.t)} s${ok ? '' : ` ${r.error || ''} ${r.crashed || ''} ${r.left || ''} ${/ ab /.test(w) && !r.lit ? 'no afterburner by the card' : ''} ${JSON.stringify(r.status)}`}`); if (!ok) process.exitCode = 1;
  }
}

// ---- every text, for each way of flying: words that are there, controls that this player has
if (!only) {
  const wrong = new Set(), say = (where, t) => { if (typeof t !== 'string' || !t.trim() || /undefined|NaN|null|\[object/.test(t) || (t.match(/\{/g) || []).length !== (t.match(/\}/g) || []).length || /\{\s*\}/.test(t)) wrong.add(`${where}: ${t}`); return t; };
  let texts = 0;
  for (const cat of ['airliner', 'fighter', 'helicopter']) for (const spawn of [{ id: 'KSFO-28R' }, { id: 'AIR-CITY', altitude: 600 }, { id: 'AIR-SFO-FINAL', altitude: 480 }]) for (const assist of [false, true]) for (const device of ['kb', 'pad', 'touch']) {
    const k = keySet(device, cat), { id, steps } = pickScenario(cat, spawn, { gearHandleDown: true }, { assist });
    for (const st of steps) for (const over of [{}, { kt: 200, ap: true }, { kt: 100, app: { stage: 'final', dist: 2500 } }]) for (const phase of [0, 1, 2, 3]) {
      const c = { f: { onGround: false, agl: 200, pitch: 3, roll: -12, heading: 40, flapsIndex: 2, flapsLabel: '1+F', gearHandleDown: true, autobrake: 'MED', assist: { on: assist, app: over.app || null } }, inp: { brake: 0 }, k, cat, kt: 90, gsKt: 90, fwdKt: 8, vr: 140, flapKt: 180, flap0: '0', lever: 0.5, detent: 0.9, ap: false, sinkFpm: 700, turned: 20, stepT: 1, acc: { pitch: 0, roll: 0, stick: 0 }, ev: {}, base: { idx0: 2, thr0: 0.4, hdg0: 20, banked: false }, ...over };
      const where = `${id} ${st.id} ${device} ${phase}`, all = [say(where, st.title(k, c, phase)), say(where, st.keys(k, c)), say(where, st.text(k, c, phase))]; texts += all.length;
      if (st.explicit) { const e = st.explicit(k, c, phase); if (e !== null) { all.push(say(where, e)); texts++; } }
      const m = { label: '', value: '', frac: 0 }; if (st.meter) { st.meter(c, m); say(where, m.label); say(where, m.value); if (!(m.frac >= 0 && m.frac <= 1)) wrong.add(`${where}: ${m.frac}`); }
      if (typeof st.done(c) === 'object') wrong.add(`${where}: done`);
      const words = all.slice(2).join(' '), foreign = device === 'touch' ? /\btuş|tetik|\btıkla|\bfare/i : device === 'pad' ? /\btuş|kısa bas|parmağı|sürgüsü/i : /tetik|çubu|dokun(?!uş)|sürgü/i;
      if (foreign.test(words)) wrong.add(`${where}: ${words}`);
    }
  }
  console.log(`${wrong.size ? 'YOK' : 'ok '} every text of every lesson (${texts})${wrong.size ? '\n    ' + [...wrong].slice(0, 30).join('\n    ') : ''}`); if (wrong.size) process.exitCode = 1;
}

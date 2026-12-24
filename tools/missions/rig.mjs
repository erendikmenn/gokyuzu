// The test pilot in Node: head (pilot.js), hands (hands.js) and the game's own input code (src/flight/input.js) on the flights of
// tests/tr-mission-flight.mjs (real mission runtime, flight models, terrain and obstacles). Seconds instead of minutes: here the pilot is tuned
// and every mission is flown before the browser flies it with its picture (fly.mjs).
//
//   node tools/missions/rig.mjs                       every mission, both pilots
//   node tools/missions/rig.mjs [id] --many 12         twelve attempts each, on other days (the daily variations) and with other luck: how often it works
//   --assist auto|0|1       the assisted flight: as the game sets it for a new player (auto), never, always
//   node tools/missions/rig.mjs tr-1915-kopru [--skill good|clumsy|idle (touches nothing; seven minutes in a mission without a limit)] [--hands pad|keys|none] [--seed 1] [--day 20270318] [--trace 2] [--params '{"south":true}']
import { createPilot } from './pilot.js';
import { createHands } from './hands.js';
import { createLook } from './look.js';
import { addSystems } from './systems.js';
import { lulls } from './table.mjs';
import { trWorld, flyMission, ENDS, missing } from '../../tests/tr-mission-flight.mjs';
import { assistWanted } from '../../src/flight/assist.js';
import { createInput } from '../../src/flight/input.js';
export { missing };

class Key extends Event { constructor(type, code) { super(type, { bubbles: true, cancelable: true }); this.code = code; this.key = code.replace(/^Key/, '').toLowerCase(); } }
const SYSTEM = ['gear', 'flapsDown', 'flapsUp', 'speedbrake', 'speedbrakeHold', 'speedbrakeRelease', 'reverser', 'canopy', 'autopilot'];
const worlds = new Map();
export const worldFor = (fields = [], landmarks = []) => { const k = fields.join() + '|' + landmarks.join(); if (!worlds.has(k)) worlds.set(k, trWorld({ fields, landmarks })); return worlds.get(k); };

export async function flyNode(id, { skill = 'good', hands = skill === 'good' ? 'pad' : 'keys', seed = 1, params = null, day = null, secs = 5000, trace = 0, world = worldFor(), more = null, assist = 'auto', log = console.log } = {}) {
  const idle = skill === 'idle'; let head, hand, input, look, next = 0, flares = 0, told = 0, word = null, step = ''; const words = [], events = [];
  const pilot = (f, inp, rt, t) => {
    const dt = 1 / 60, spec = f.spec;
    if (!head) {
      const target = new EventTarget();
      input = createInput(target); input.setAircraft(spec); input.setThrottle(f.throttle ?? 0);
      globalThis.__game = { flight: f, view: f, mission: rt };
      for (const a of SYSTEM) input.on(a, () => f.command(a));
      head = createPilot({ skill: idle ? 'good' : skill, seed, spec, category: spec.category }); addSystems(head); more?.(head);
      hand = idle || hands === 'none' ? null : createHands(hands, { target, state: () => input.state, detent: () => spec.abDetent ?? null, category: spec.category });
      if (hand && hands === 'keys') hand = createHands('keys', { target, state: () => input.state, detent: () => spec.abDetent ?? null, category: spec.category, Key: (type, code) => new Key(type, code) });
      if (assist === 'auto' && assistWanted({}, rt.mission)) f.setAssist?.(true);   // (as the game does it: on unless the mission is flown by hand)
      look = createLook({ world, ends: ENDS, spec, lever: () => input.state.throttle });
    }
    const w = look(f, rt, dt), want = head.step(w, dt);
    // what the player is told, and when (as page.js writes it down in the browser)
    const o = rt.objective, says = globalThis.__says || [], said = o ? `${o.label ?? ''} · ${o.progress ?? ''}`.replace(/[\d.,:]+/g, '0') : null, now = o ? `${rt.objectives.indexOf(o)}|${o.index ?? ''}` : '';
    while (told < says.length) words.push([t, says[told++]]); if (said !== word) { if (word != null && said) words.push([t, said]); word = said; }
    if (now !== step) { step = now; if (o) events.push({ t, phase: 'run', i: rt.objectives.indexOf(o), k: o.index }); }
    if ((hand || idle) && spec.category === 'helicopter' && f.autopilot?.on) input.setThrottle(inp.throttle);   // (the hover hold moves the lever under the hand: main.js)
    if (hand) { hand.move(want); input.setFlares?.(!!rt.systems?.combat); input.setAirborne?.(!f.onGround); input.update(dt); Object.assign(inp, input.state); if (input.state.flare) { flares++; input.flareTaken?.(); } }
    else if (idle) { input.setAirborne?.(!f.onGround); input.update(dt); Object.assign(inp, input.state); }
    else { inp.pitch = want.pitch; inp.roll = want.roll; inp.yaw = want.yaw; inp.brake = want.brake; if (want.lever != null) inp.throttle = want.lever; for (const p of want.press) f.command(p); }
    if (trace && t >= next) {
      next = t + trace; const o = rt.objective, n = (v, k = 0) => (+v).toFixed(k);
      const e = head.st.land, al = e ? ` d ${n(-((w.x - e.x) * e.dx + (w.z - e.z) * e.dz))} xt ${n(-(w.x - e.x) * e.dz + (w.z - e.z) * e.dx, 1)} h ${n(w.y - e.elevation, 1)}` : '';
      log(`${n(t, 1)}s ${o?.def.type}${o?.index != null ? `#${o.index}` : ''} ${n(w.kt)}kt y${n(w.y)} agl${n(w.agl)} vs${n(w.vy, 1)} hdg${n(w.hdg)} pit${n(w.pitch, 1)} roll${n(w.roll)} | stick ${n(want.pitch, 2)}→${n(inp.pitch, 2)} ${n(want.roll, 2)}→${n(inp.roll, 2)} lev ${want.lever == null ? '-' : n(want.lever, 2)}→${n(inp.throttle, 2)}${want.press.length ? ' ' + want.press : ''}${al}${o?.target ? ` tgt ${n(Math.hypot(o.target.x - w.x, o.target.z - w.z))}` : ''}`);
    }
  };
  const limit = idle && (await import('../../src/missions/tr/catalog.js')).buildMission(id, day).limit;
  const r = await flyMission(id, { world, day, params, secs: idle ? Math.min(secs, limit ? limit + 60 : 420) : secs, pilot, assist: assist === true });
  hand?.letGo();
  return { ...r, words, events, lulls: lulls({ words, events, last: { t: r.t } }), notes: [...(head?.notes || [])], flares, head, skill, hands };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv[1].endsWith('rig.mjs')) {
  if (missing) { console.log(`SKIP: ${missing}`); process.exit(0); }
  const { MISSIONS } = await import('../../src/missions/tr/catalog.js');
  const av = process.argv.slice(2), opt = (n, d) => { const i = av.indexOf(`--${n}`); return i < 0 ? d : av[i + 1]; };
  const ids = av.filter((a, i) => !a.startsWith('--') && !(av[i - 1] || '').startsWith('--')), skill = opt('skill', null), P = opt('params', null);
  let bad = 0; const many = +opt('many', 0);
  for (const m of MISSIONS) {
    if (ids.length && !ids.some((i) => m.id.includes(i))) continue;
    if (many) {
      for (const s of skill ? [skill] : ['good', 'clumsy']) {
        const why = {}, runs = [];
        for (let k = 0; k < many; k++) {
          const day = k ? new Date(Date.UTC(2026, 11, 24 + k)).toISOString().slice(0, 10).replace(/-/g, '') : null;
          let r; try { r = await flyNode(m.id, { skill: s, seed: k + 1, day, hands: opt('hands', undefined), assist: { 0: false, 1: true }[opt('assist', 'auto')] ?? 'auto' }); } catch (e) { r = { result: { ok: false, reason: `ERROR ${e.message}` } }; }
          runs.push(r); const w = r.result.ok ? '' : `${r.result.reason}${day ? ` (${day})` : ''}`; if (w) why[w] = (why[w] || 0) + 1;
        }
        const ok = runs.filter((r) => r.result.ok), t = ok.map((r) => r.result.time).sort((a, b) => a - b); if (s === 'good' && ok.length < many * 0.8) bad++;
        console.log(`${m.id} ${s}: ${ok.length}/${many} · ${ok.length ? `${Math.round(t[0])}–${Math.round(t[t.length - 1])} s of ${m.build ? (await import('../../src/missions/tr/catalog.js')).buildMission(m.id).limit ?? '∞' : ''} · stars ${ok.map((r) => r.result.stars).join('')}` : ''}${Object.keys(why).length ? ` · ${Object.entries(why).map(([k, n]) => (n > 1 ? `${n}× ${k}` : k)).join(' · ')}` : ''}`);
      }
      continue;
    }
    for (const s of skill ? [skill] : ['good', 'clumsy']) {
      const t0 = Date.now();
      let r; try { r = await flyNode(m.id, { skill: s, hands: opt('hands', undefined), seed: +opt('seed', 1), day: opt('day', null), trace: +opt('trace', 0), params: P ? JSON.parse(P) : null, secs: +opt('secs', 5000), assist: { 0: false, 1: true }[opt('assist', 'auto')] ?? 'auto' }); } catch (e) { console.log(`ERROR ${m.id} ${s}: ${e.stack}`); bad++; continue; }
      if (!r.result.ok) bad++;
      console.log(`${r.result.ok ? 'PASS' : 'FAIL'}  ${m.id} ${s} (${r.hands}): ${r.result.stars}★ ${r.result.score} in ${r.result.time} s${r.result.ok ? '' : ` — ${r.result.reason}`}${r.card ? ` · landing ${r.card.points} (${r.card.fpm} ft/min)` : ''}${r.notes.length ? ` · notes: ${r.notes.join('; ')}` : ''} · low ${r.low.free} m${r.lulls?.length ? ` · nothing happens for ${r.lulls.slice(0, 3).map((g) => `${Math.round(g.s)} s (${Math.round(g.from)}–${Math.round(g.to)})`).join(', ')}` : ''} · ${((Date.now() - t0) / 1000).toFixed(1)} s real`);
    }
  }
  process.exit(bad ? 1 : 0);
}

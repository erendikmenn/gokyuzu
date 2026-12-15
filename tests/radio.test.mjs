// ATC radio tests (src/audio/radio-logic.js, src/audio/radio-data.js, settings.radio in src/core/settings.js): a
// departure from LTFM 34L and an arrival on KSFO 28R flown as kinematic tracks through the phase machine, the 'low' /
// 'off' modes, respawn resets, background spacing, the clip table (every id a message uses exists), the call signs, the
// review cases (touch-and-go, backtrack, helicopter hops, roll-outs no approach caught, off-airport landings, runways
// closed to landings, a clearance dropped unheard) and the settings migration from the older boolean `atc`.
// Run: node tests/radio.test.mjs — no framework: prints a PASS/FAIL table, exits 1 on failure.
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = globalThis.window || globalThis;
if (!globalThis.dispatchEvent) { const et = new EventTarget(); globalThis.addEventListener = et.addEventListener.bind(et); globalThis.dispatchEvent = et.dispatchEvent.bind(et); }

const { createAtcLogic, radioModeFrom, runwayEnds, lineupEnd, finalEnd, radioRng } = await import('../src/audio/radio-logic.js');
const { radioClips, runwayEndsOf, sayRunway, sayDigits, pickCallsign, untag, BACKGROUND, PLAYER_CALLSIGNS, RADIO_VOICES } = await import('../src/audio/radio-data.js');
const { storedSettings, patchSettings } = await import('../src/core/settings.js');

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const RW = { ist: JSON.parse(fs.readFileSync('data/ist/runways.json', 'utf8')), sf: JSON.parse(fs.readFileSync('data/sf/runways.json', 'utf8')) };
const endOf = (map, ident, icao) => runwayEnds(RW[map]).find((e) => e.ident === ident && (!icao || e.icao === icao));
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ids = (msgs) => msgs.map((m) => m.tx.map((t) => t.ids.join('+')).join(' / '));
const TABLE = { ist: new Set(radioClips('ist', runwayEndsOf(RW.ist)).map((c) => c.id)), sf: new Set(radioClips('sf', runwayEndsOf(RW.sf)).map((c) => c.id)) };
const missing = (map, msgs) => msgs.flatMap((m) => m.tx.flatMap((t) => t.ids)).filter((id) => !TABLE[map].has(id));
const ev = (id) => String(id).split('__')[0];                    // the event part of a one-take clip id
const has = (m, re) => m.tx.some((t) => t.ids.some((id) => re.test(ev(id))));

/** Fly a scripted track: fn(t) → inputs; steps at 4 Hz; returns every message with its time. */
function fly(logic, t0, t1, fn) {
  const out = [];
  for (let t = t0; t <= t1 + 1e-9; t += 0.25) for (const m of logic.step(t, fn(t))) out.push({ t, ...m });
  return out;
}

// ---- spoken forms ----
check('runway idents spoken', sayRunway('34L') === 'three four left' && sayRunway('9') === 'zero niner' && sayRunway('28R') === 'two eight right' && sayRunway('01C') === 'zero one center');
check('frequencies: ICAO "decimal", US "point"', sayDigits('118.3') === 'one one eight decimal three' && sayDigits('125.35', false) === 'one two five point three five');

// ---- geometry ----
const e34L = endOf('ist', '34L', 'LTFM');
check('LTFM 34L exists', !!e34L);
{
  const p = { x: e34L.x + e34L.dx * 100, z: e34L.z + e34L.dz * 100 };
  check('line-up: on 34L heading 358 → 34L', lineupEnd(runwayEnds(RW.ist), p.x, p.z, e34L.hdg)?.ident === '34L');
  check('line-up: on 34L but heading the other way → not 34L', lineupEnd(runwayEnds(RW.ist), p.x, p.z, e34L.hdg + 180)?.ident !== '34L');
  const f = finalEnd(runwayEnds(RW.ist), e34L.x - e34L.dx * 9000, e34L.z - e34L.dz * 9000, e34L.hdg);
  check('final: 9 km before 34L on the centre line', f && f.end.ident === '34L' && f.end.icao === 'LTFM' && Math.abs(f.dist - 9000) < 1, f && `${f.end.ident} ${f.dist}`);
  check('final: abeam the runway, wrong track → none', !finalEnd(runwayEnds(RW.ist), e34L.x - e34L.dx * 9000, e34L.z - e34L.dz * 9000, e34L.hdg + 90));
}

// ---- departure from LTFM 34L (airliner) ----
function departure(mode, cat = 'airliner') {
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: cat, mode, rng: seeded(3) });
  L.reset(0);
  departure.cs = L.callsign;
  const e = e34L;
  // 0–6 s stopped on the runway, 6–40 s take-off roll (2 m/s²), lift-off at 40 s, climb 2000 fpm, A/P on at 150 s
  return fly(L, 0, 220, (t) => {
    const roll = t < 6 ? 0 : Math.min(80, (t - 6) * 2.4);
    const along = 100 + (t < 6 ? 0 : 1.2 * (t - 6) ** 2);
    const air = t > 40;
    return { onGround: !air, gs: roll, agl: air ? (t - 40) * 2000 / 60 : 0, vs: air ? 2000 : 0, x: e.x + e.dx * along, z: e.z + e.dz * along,
      hdg: e.hdg, track: e.hdg, apOn: t > 150, dead: false };
  });
}
{
  const m = departure('low');
  const player = m.filter((x) => x.kind === 'player');
  const all = ids(player);
  const k = departure.cs.key;
  const re = new RegExp(`^to_ltfm_34l_a__${k} / pa_clr_to_a_34l__${k}$`);
  check('takeoff clearance on 34L after 2 s lined up', re.test(all[0] || '') && player[0].t >= 2 && player[0].t < 4, `${all[0]} @${player[0] && player[0].t}`);
  check('caption: call sign, tower, runway, cleared for takeoff', /^Turkish 87K, Istanbul Tower, .*runway 34L.*cleared for takeoff$/.test(player[0].tx[0].cap) && player[0].tx[0].who === 'atc'
    && /^Cleared for takeoff, 34L, Turkish 87K$/.test(player[0].tx[1].cap) && player[0].tx[1].who === 'you', `${player[0].tx[0].cap} | ${player[0].tx[1].cap}`);
  check('every clip of the departure exists', !missing('ist', m).length, missing('ist', m).join(','));
  check('a dropped clearance has onDrop', typeof player[0].onDrop === 'function');
  const h = player.find((x) => has(x, /^dep_a$/));
  check('departure hand-over through 1500 ft', h && (h.t - 40) * 2000 / 60 >= 1500 && (h.t - 40) * 2000 / 60 < 1700, h && h.t);
  const r = player.find((x) => has(x, /^radar_a$/));
  check('radar contact 9–14 s later', r && h && r.t - h.t >= 9 && r.t - h.t <= 14.5, r && r.t);
  check("'low': no traffic information, no background", !m.some((x) => x.kind === 'bg') && !player.some((x) => /trf/.test(x.tx[0].ids.join())));
  check('exactly 3 calls to the player', player.length === 3, all.join(' | '));
}
{
  const m = departure('on');
  const trf = m.find((x) => /trf\d/.test(x.tx[0].ids.join()));
  check("'on': traffic information after the A/P engages", trf && trf.t >= 150 && trf.t < 160, trf && `${trf.t} ${trf.tx[0].ids}`);
  const bgs = m.filter((x) => x.kind === 'bg');
  check("'on': background traffic, spaced ≥ 45 s", bgs.length >= 2 && bgs.every((b, i) => i === 0 || b.t - bgs[i - 1].t >= 45), bgs.map((b) => b.t).join(','));
  const pl = m.filter((x) => x.kind === 'player');
  check('background never within 12 s after a call to the player', bgs.every((b) => !pl.some((p) => b.t - p.t >= 0 && b.t - p.t < 12)));
  check('background ids exist in the table', bgs.every((b) => b.tx.every((t) => /^bg\d+_\d+$/.test(t.ids[0]))) && !missing('ist', m).length, missing('ist', m).join(','));
  check('background captions', bgs.every((b) => b.tx.every((t) => t.cap && !/\[/.test(t.cap))));
}
check("'off': silent", departure('off').length === 0);
{
  const m = departure('low', 'fighter');
  const k = departure.cs.key;
  check('fighter: Kartal, one take each, the masked pilot voice', k === 'kartal21' && m[0].tx[0].ids[0] === `to_ltfm_34l_a__${k}` && m[0].tx[1].ids[0] === `pf_clr_to_a_34l__${k}` && m[0].tx[1].mask === true && !missing('ist', m).length, ids(m)[0]);
  const hm = departure('low', 'helicopter');
  check('helicopter: read-back without the runway', hm.length && hm[0].tx[1].ids.length === 1 && hm[0].tx[1].ids[0] === 'ph_clr_to_a__sahin21' && !missing('ist', hm).length, ids(hm)[0]);
}

// ---- arrival on KSFO 28R ----
{
  const e = endOf('sf', '28R', 'KSFO');
  const L = createAtcLogic({ map: 'sf', runways: RW.sf, category: 'airliner', mode: 'low', rng: seeded(5) });
  L.reset(0);
  const v = 70;                                   // m/s on the final, 3° path, touchdown at 300 m past the threshold
  const d0 = 16000;
  const m = fly(L, 0, 260, (t) => {
    const s = -d0 + v * t;                        // along the runway from the threshold
    const ground = s >= 300;
    const gs = ground ? Math.max(5, v - 3 * (t - (d0 + 300) / v)) : v;
    const agl = ground ? 0 : Math.max(0, -s * Math.tan(3 * Math.PI / 180) * 3.28084);
    return { onGround: ground, gs, agl, vs: ground ? 0 : -750, x: e.x + e.dx * s, z: e.z + e.dz * s, hdg: e.hdg, track: e.hdg, apOn: false, dead: false };
  });
  const all = ids(m);
  const k = L.callsign.key;
  check('SF airliner call sign: United', k === 'ual2819', k);
  check('approach hands over to KSFO tower on the final', all[0] === `twr_ksfo_a__${k} / pa_twr_a__${k}`, all[0]);
  const land = m.find((x) => has(x, /^ld_/));
  check('cleared to land 28R inside 7 km', land && land.tx[0].ids[0] === `ld_ksfo_28r_a__${k}` && land.tx[1].ids[0] === `pa_clr_land_a_28r__${k}` && d0 - v * land.t <= 7000, land && land.t);
  const vac = m.find((x) => has(x, /^vac_ksfo_/));
  check('vacate + contact ground after slowing down', !!vac && vac.tx[1].ids[0] === `pa_wilco_a__${k}`, all.join(' | '));
  check('one landing clearance (the parallel 28L never takes over)', m.filter((x) => has(x, /^ld_/)).length === 1, all.join(' | '));
  check('no take-off clearance while rolling out on landing', !m.some((x) => has(x, /^to_/)), all.join(' | '));
  check('every clip of the arrival exists', !missing('sf', m).length, missing('sf', m).join(','));
}

// ---- respawn / crash ----
{
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'airliner', mode: 'low', rng: seeded(7) });
  L.reset(0);
  const at = (along) => ({ onGround: true, gs: 0, agl: 0, vs: 0, x: e34L.x + e34L.dx * along, z: e34L.z + e34L.dz * along, hdg: e34L.hdg, track: NaN, apOn: false, dead: false });
  const a = fly(L, 0, 8, () => at(100));
  const b = fly(L, 8.25, 10, () => at(100));
  check('one clearance per line-up', a.length === 1 && b.length === 0);
  const far = fly(L, 10.25, 20, () => ({ ...at(100), x: e34L.x + 50000 }));
  const back = fly(L, 20.25, 30, () => at(100));
  check('respawn (jump > 2 km) clears it again after the 3 s grace', far.length === 0 && back.length === 1 && back[0].t >= 23.25, back.map((x) => x.t).join(','));
  check('a reset is reported (the player stops)', L.resets >= 3);
  const r0 = L.resets; L.reset(31); check('reset() counts', L.resets === r0 + 1);
}

// ---- review cases ----
const onEnd = (e, along, o = {}) => ({ onGround: true, gs: 0, agl: 0, vs: 0, x: e.x + e.dx * along, z: e.z + e.dz * along, hdg: e.hdg, track: NaN, apOn: false, dead: false, ...o });
{ // a clearance dropped unheard (an alert held it past the player's wait limit) is given again
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'airliner', mode: 'low', rng: seeded(9) });
  L.reset(0);
  const a = fly(L, 0, 5, () => onEnd(e34L, 100));
  a[0].onDrop();
  const b = fly(L, 5.25, 8, () => onEnd(e34L, 100));
  check('dropped clearance: given again (after a gap)', a.length === 1 && b.length === 1 && has(b[0], /^to_ltfm_34l_/), ids(b).join(' | '));
  b[0].onDrop('missing');
  const c = fly(L, 8.25, 30, () => onEnd(e34L, 100));
  check('a clearance with a missing clip is not retried', c.length === 0, ids(c).join(' | '));
}
{ // backtrack from mid-field toward the 16R threshold (heading of 34L, rolling) → no clearance for 34L
  const e16R = endOf('ist', '16R', 'LTFM');
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'airliner', mode: 'low', rng: seeded(11) });
  L.reset(0);
  const len = e34L.len;
  const m = fly(L, 0, 40, (t) => onEnd(e34L, len * 0.45 + 8 * t, { gs: 8 }));
  check('backtrack toward the far threshold: no 34L clearance', !m.some((x) => has(x, /^to_ltfm_34l_/)), ids(m).join(' | '));
  // then turn around on the 16R threshold and stop: cleared for 16R
  const m2 = fly(L, 40.25, 46, () => onEnd(e16R, 30));
  check('…turned around and stopped on 16R: cleared for 16R', m2.length === 1 && has(m2[0], /^to_ltfm_16r_/), ids(m2).join(' | '));
}
{ // landing roll-out the approach never caught (a short visual final): no takeoff clearance while slowing on the runway
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'airliner', mode: 'low', rng: seeded(13) });
  L.reset(0);
  const m = fly(L, 0, 70, (t) => (t < 10 ? onEnd(e34L, 50, { onGround: false, agl: 30, gs: 70, vs: -600 }) : onEnd(e34L, 400 + 20 * Math.min(t - 10, 30), { gs: Math.max(4, 24 - (t - 10)) })));
  check('roll-out with no approach: no takeoff clearance', !m.some((x) => has(x, /^to_/)), ids(m).join(' | '));
}
{ // touch-and-go: no stale "vacate" after a later landing the approach did not catch
  const L = createAtcLogic({ map: 'sf', runways: RW.sf, category: 'airliner', mode: 'low', rng: seeded(15) });
  L.reset(0);
  const e = endOf('sf', '28R', 'KSFO');
  const air = (s, agl) => ({ onGround: false, gs: 70, agl, vs: -700, x: e.x + e.dx * s, z: e.z + e.dz * s, hdg: e.hdg, track: e.hdg, apOn: false, dead: false });
  fly(L, 0, 60, (t) => air(-9000 + 70 * t, Math.max(20, (9000 - 70 * t) * 0.05 * 3.28)));   // final, cleared to land
  fly(L, 60.25, 66, (t) => onEnd(e, 600 + 60 * (t - 60), { gs: 60 }));                     // touch …
  fly(L, 66.25, 200, (t) => ({ ...air(1000 + 70 * (t - 66), Math.min(1000, 30 * (t - 66))), vs: 900, hdg: (e.hdg + (t - 66) * 1.5) % 360, track: NaN }));   // … and go, pattern
  const m = fly(L, 200.25, 260, () => onEnd(endOf('sf', '10R', 'KOAK'), 900, { gs: 10 }));  // a landing elsewhere, slow
  check('touch-and-go: no stale vacate', !m.some((x) => has(x, /^vac_/)), ids(m).join(' | '));
}
{ // helicopter hopping on the runway: one clearance; a respawn into the air near a runway is no departure
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'helicopter', mode: 'low', rng: seeded(17) });
  L.reset(0);
  const m = fly(L, 0, 60, (t) => (Math.floor(t / 10) % 2 === 0 || t < 10 ? onEnd(e34L, 100) : onEnd(e34L, 100, { onGround: false, agl: 20, gs: 0 })));
  check('helicopter hops: one takeoff clearance', m.filter((x) => has(x, /^to_/)).length === 1, ids(m).join(' | '));
  const H = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'helicopter', mode: 'low', rng: seeded(19) });
  H.reset(0);
  const m2 = fly(H, 0, 60, (t) => onEnd(e34L, 300, { onGround: false, agl: 2000 + 30 * t, gs: 40, vs: 500 }));
  check('spawn in the air over a runway: no departure hand-over', !m2.some((x) => has(x, /^dep_/)), ids(m2).join(' | '));
}
{ // off-airport landing inside an approach funnel (5 km short) → no vacate
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'helicopter', mode: 'low', rng: seeded(21) });
  L.reset(0);
  const p = (s) => ({ x: e34L.x + e34L.dx * s, z: e34L.z + e34L.dz * s });
  fly(L, 0, 30, () => ({ onGround: false, gs: 30, agl: 1500, vs: -300, ...p(-5000), hdg: e34L.hdg, track: e34L.hdg, apOn: false, dead: false }));
  const m = fly(L, 30.25, 60, () => ({ onGround: true, gs: 0, agl: 0, vs: 0, ...p(-5000), hdg: e34L.hdg, track: NaN, apOn: false, dead: false }));
  check('off-airport touchdown: no vacate', !m.some((x) => has(x, /^vac_/)), ids(m).join(' | '));
}
{ // Codex round 2: slow backtrack mid-runway, a start at 50 ft over a runway, a 42 s hover, a touchdown beside the runway,
  // "vacate" no longer valid after a lift-off
  const mk = (cat = 'airliner', map = 'ist') => { const L = createAtcLogic({ map, runways: RW[map], category: cat, mode: 'low', rng: seeded(23) }); L.reset(0); return L; };
  let L = mk();
  const m1 = fly(L, 0, 30, (t) => onEnd(e34L, e34L.len * 0.45 + 2 * t, { gs: 2 }));
  check('slow backtrack (2 m/s) mid-runway: no clearance', m1.length === 0, ids(m1).join(' | '));
  L = mk();
  const m2 = fly(L, 0, 80, (t) => onEnd(e34L, 300 + 80 * t, { onGround: false, agl: 50 + 25 * t, gs: 80, vs: 1500, track: e34L.hdg }));
  check('a start in the air at 50 ft over a runway: no departure calls', !m2.some((x) => has(x, /^(dep|radar)_/)), ids(m2).join(' | '));
  L = mk('helicopter');
  const m3 = fly(L, 0, 70, (t) => (t < 5 || t > 50 ? onEnd(e34L, 100) : onEnd(e34L, 100, { onGround: false, agl: 30 })));
  check('helicopter: a 45 s hover over the runway keeps the clearance', m3.filter((x) => has(x, /^to_/)).length === 1, ids(m3).join(' | '));
  L = mk('helicopter');
  const lat = (s, off) => ({ x: e34L.x + e34L.dx * s - e34L.dz * off, z: e34L.z + e34L.dz * s + e34L.dx * off });
  fly(L, 0, 30, () => ({ onGround: false, gs: 30, agl: 1500, vs: -300, ...lat(-6000, 0), hdg: e34L.hdg, track: e34L.hdg, apOn: false, dead: false }));
  fly(L, 30.25, 45, (t) => ({ onGround: false, gs: 30, agl: 300, vs: -300, ...lat(-2500 + 160 * (t - 30), 0), hdg: e34L.hdg, track: e34L.hdg, apOn: false, dead: false }));
  const side = fly(L, 45.25, 80, () => ({ onGround: true, gs: 0, agl: 0, vs: 0, ...lat(500, e34L.width / 2 + 30), hdg: e34L.hdg, track: NaN, apOn: false, dead: false }));
  check('touchdown 30 m beside the runway: no vacate', !side.some((x) => has(x, /^vac_/)), ids(side).join(' | '));
  // vacate validity
  L = mk('airliner', 'sf');
  const e = endOf('sf', '28R', 'KSFO');
  const mm = fly(L, 0, 280, (t) => { const s = -16000 + 70 * Math.min(t, 16300 / 70) + Math.max(0, t - 16300 / 70) * 20; const g = s >= 300; return { onGround: g, gs: g ? Math.max(5, 70 - 3 * (t - 16300 / 70)) : 70, agl: g ? 0 : -s * 0.0524 * 3.28, vs: g ? 0 : -750, x: e.x + e.dx * s, z: e.z + e.dz * s, hdg: e.hdg, track: e.hdg, apOn: false, dead: false }; });
  const vac = mm.find((x) => has(x, /^vac_/));
  const okBefore = vac && vac.valid();
  fly(L, 280.25, 283, () => onEnd(e, 1300, { onGround: false, agl: 20, gs: 40 }));
  check('vacate: valid until a lift-off', okBefore && !vac.valid());
}
{ // LTFM 09/27 is closed to landings
  const e09 = endOf('ist', '09', 'LTFM');
  check('final for a runway closed to landings: none', !finalEnd(runwayEnds(RW.ist), e09.x - e09.dx * 6000, e09.z - e09.dz * 6000, e09.hdg));
}

// ---- clip table ----
let chars = 0;
for (const map of ['ist', 'sf']) {
  const clips = radioClips(map, runwayEndsOf(RW[map]));
  const have = new Set(clips.map((c) => c.id));
  check(`${map}: clip ids unique`, have.size === clips.length);
  // every one-take clip the logic can ask for: each call sign of the map (and İstanbul's display teams) × each event
  const needed = [];
  const signs = Object.entries(PLAYER_CALLSIGNS[map]).flatMap(([cat, l]) => l.map((c) => [{ airliner: 'pa', fighter: 'pf', helicopter: 'ph' }[cat], c.key]));
  if (map === 'ist') signs.push(['pf', 'soloturk'], ['pf', 'yildiz']);
  const ends = runwayEnds(RW[map]);
  for (const [p, k] of signs) {
    const ctlIds = ['dep_a', 'radar_a', 'trf1', 'trf2', 'trf3', 'trf4'];
    for (const icao of RW[map].airports.map((a) => a.icao.toLowerCase())) ctlIds.push(`twr_${icao}_a`, `vac_${icao}_a`);
    for (const e of ends) { ctlIds.push(`to_${e.icao.toLowerCase()}_${e.ident.toLowerCase()}_a`); if (e.landing) ctlIds.push(`ld_${e.icao.toLowerCase()}_${e.ident.toLowerCase()}_a`); }
    for (const id of ctlIds) needed.push(`${id}__${k}`);
    for (const x of ['dep_a', 'twr_a', 'wilco_a', 'roger', 'look', 'insight', 'climb']) needed.push(`${p}_${x}__${k}`);
    for (const x of ['clr_to_a', 'clr_land_a']) {
      if (p === 'ph') needed.push(`${p}_${x}__${k}`);
      else for (const e of ends) if (x === 'clr_to_a' || e.landing) needed.push(`${p}_${x}_${e.ident.toLowerCase()}__${k}`);
    }
  }
  if (map === 'ist') for (const k of ['soloturk', 'yildiz']) for (let i = 1; i <= 4; i++) needed.push(`team_${k}_${i}_1`, `team_${k}_${i}_2`);
  BACKGROUND[map].forEach((ex, i) => ex.forEach((_, j) => needed.push(`bg${i + 1}_${j + 1}`)));
  const miss = needed.filter((id) => !have.has(id));
  check(`${map}: every clip a message can use exists`, !miss.length, miss.join(','));
  const closed = runwayEnds(RW[map]).filter((e) => !e.landing);
  check(`${map}: no landing clip for a runway closed to landings`, (map !== 'ist' || closed.length >= 2) && clips.every((c) => !closed.some((e) => c.id.startsWith(`ld_${e.icao.toLowerCase()}_${e.ident.toLowerCase()}_`) || (/^p[af]_clr_land_a_/.test(c.id) && c.id.includes(`_${e.ident.toLowerCase()}__`) && !runwayEnds(RW[map]).some((x) => x.ident === e.ident && x.landing)))));
  chars += clips.reduce((a, c) => a + c.text.length, 0);
  check(`${map}: voices are known roles`, clips.every((c) => RADIO_VOICES[c.role]), clips.filter((c) => !RADIO_VOICES[c.role]).map((c) => c.role).join(','));
  check(`${map}: no "undefined" in a spoken text or caption`, clips.every((c) => !/undefined/.test(c.text + c.show)), clips.filter((c) => /undefined/.test(c.text)).map((c) => c.id).join(','));
  check(`${map}: captions without audio tags`, clips.every((c) => c.show && !/\[/.test(c.show)));
  const fl = clips.filter((c) => !/^bg\d/.test(c.id) && (c.text.match(/\b(uh|um)\b|eee|ııı|mmm/gi) || []).length > 2);
  check(`${map}: at most two fillers a transmission (with the correction)`, !fl.length, fl.map((c) => c.id).slice(0, 5).join(','));
  if (map === 'ist') {
    // the user's third round: a Turk speaking English (designed voices), the display / fighter pilots half Turkish,
    // "eee, ııı, mmm" at a natural rate, breaths, repeats, corrections; one take per transmission
    const pil = clips.filter((c) => /^p[afh]_/.test(c.id));
    check('ist: the player\'s pilots use the Turkish voices', pil.every((c) => /_ist$/.test(c.role)));
    check('ist: the designed voices (not the premade British ones) for the controllers', RADIO_VOICES.ist_twr[1].startsWith('designed') && RADIO_VOICES.ist_app[1].startsWith('designed'));
    const sent = clips.filter((c) => !/^bg\d/.test(c.id));
    const filler = (c) => /(eee|ııı|mmm)/i.test(c.text);   // (no \b: ı is not a JS word character)
    const rate = sent.filter(filler).length / sent.length;
    check('ist: fillers at a natural rate (40–85 % of the transmissions)', rate > 0.4 && rate < 0.85, rate.toFixed(2));
    check('ist: at most two fillers a transmission', sent.every((c) => (c.text.match(/eee|ııı|mmm/gi) || []).length <= 2));
    check('ist: breaths, repeats and corrections occur', sent.some((c) => c.text.includes('[breathes]')) && sent.some((c) => /runway\.\.\. runway/.test(c.text)) && sent.some((c) => /\.\.\. (eee|ııı|mmm)[,.]* one/.test(c.text)));
    const mil = pil.filter((c) => /^p[fh]_/.test(c.id));
    check('ist: the fighter / helicopter read-backs are half Turkish', mil.every((c) => /(tamam|anlaşıldı|[İi]niş|geçiyorum|bakıyorum|trafik)/i.test(c.text)), mil.length);
    check('ist: the fighter reads the runway and its call sign in Turkish', clips.find((c) => c.id === 'pf_clr_to_a_34l__kartal21').text.includes('üç dört sol') && /Kartal iki bir/.test(clips.find((c) => c.id === 'pf_clr_to_a_34l__kartal21').text));
    check('ist: SOLOTÜRK team chatter, half Turkish', /smoke on/.test(clips.find((c) => c.id === 'team_soloturk_1_1').text) && /Solo iki/.test(clips.find((c) => c.id === 'team_soloturk_1_1').text));
    check('ist: no runway or frequency split by a filler', sent.every((c) => !/(one|two|three|four|five|six|seven|eight|niner|zero) (eee|ııı|mmm)/.test(c.text)));
  }
}
check('the whole one-take set: ≤ 56 000 characters (the cap the user set)', chars <= 56000, chars);
check('untag strips the v4 tags', untag('[Turkish accent] [rushed] Turkish one') === 'Turkish one');
check('call signs: SOLOTÜRK livery', pickCallsign('ist', { category: 'fighter', aircraft: 'f16', livery: 'soloturk' }).show === 'SOLOTÜRK');
check('call signs: a livery on a non-fighter keeps the category pool', pickCallsign('ist', { category: 'airliner', aircraft: 'a320neo', livery: 'soloturk' }).key !== 'soloturk');
check('call signs: Türk Yıldızları livery → Yıldız Lider at İstanbul', pickCallsign('ist', { category: 'fighter', aircraft: 'nf5', livery: 'turkishstars' }).show === 'Yıldız Lider');
check('call signs: a display livery in SF flies as Viper 21 (its clips are İstanbul\'s)', pickCallsign('sf', { category: 'fighter', aircraft: 'nf5', livery: 'turkishstars' }).key === 'viper21');
check('call signs: every SF fighter → Viper 21', ['f16', 'f22', 'nf5', 'kaan', 'f35'].every((a) => pickCallsign('sf', { category: 'fighter', aircraft: a }).key === 'viper21'));
check('call signs: İstanbul airliner is TURKISH', PLAYER_CALLSIGNS.ist.airliner.every((c) => /^Turkish /.test(c.show)));
check('no "Gökyüzü" call sign left', !JSON.stringify(PLAYER_CALLSIGNS).includes('Gökyüzü') && !JSON.stringify(PLAYER_CALLSIGNS).includes('Gokyoozoo'));
{
  const before = Math.random; let calls = 0;
  Math.random = () => { calls++; return before(); };
  const L = createAtcLogic({ map: 'ist', runways: RW.ist, category: 'airliner', mode: 'on' });
  fly(L, 0, 200, () => onEnd(e34L, 100));
  Math.random = before;
  check('the radio never draws from Math.random', calls === 0, calls);
  const a = radioRng(5), b = radioRng(5);
  check('radioRng: seeded, in [0, 1)', a() === b() && [...Array(1000)].every(() => { const x = a(); return x >= 0 && x < 1; }));
}

// ---- settings ----
const KEY = 'gokyuzu.settings';
store.clear();
check('default radio: on', storedSettings().radio === 'on' && storedSettings().atc === true);
store.set(KEY, JSON.stringify({ atc: false }));
check('older atc: false → radio off', storedSettings().radio === 'off' && radioModeFrom(storedSettings()) === 'off');
store.set(KEY, JSON.stringify({ atc: true, radio: 'low' }));
check('radio: low kept, atc true', storedSettings().radio === 'low' && storedSettings().atc === true);
store.set(KEY, JSON.stringify({ radio: 'loud' }));
check('invalid radio → on', storedSettings().radio === 'on');
store.set(KEY, JSON.stringify({ radio: 'low' }));
patchSettings({ atc: false });
check('patch with the older switch turns radio off', storedSettings().radio === 'off');
patchSettings({ radio: 'low' });
check('patch radio: low', storedSettings().radio === 'low' && storedSettings().atc === true);
check('patch radio: the stored atc follows (older clients)', JSON.parse(store.get(KEY)).atc === true);
patchSettings({ atc: true });
check("patch with the older switch keeps 'low'", storedSettings().radio === 'low');
check('radioModeFrom without settings → on', radioModeFrom(null) === 'on' && radioModeFrom({ radio: 'low' }) === 'low');

// ---- report ----
let fail = 0;
for (const r of rows) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `  (${r.detail})`}`); }
console.log(`\n${rows.length - fail}/${rows.length} passed`);
process.exit(fail ? 1 : 0);

// ATC radio tests (src/audio/radio-logic.js, src/audio/radio-data.js, settings.radio in src/core/settings.js): a
// departure from LTFM 34L and an arrival on KSFO 28R flown as kinematic tracks through the phase machine, the 'low' /
// 'off' modes, respawn resets, background spacing, the clip table (every id a message uses exists, fictional call
// signs only) and the settings migration from the older boolean `atc`.
// Run: node tests/radio.test.mjs — no framework: prints a PASS/FAIL table, exits 1 on failure.
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = globalThis.window || globalThis;
if (!globalThis.dispatchEvent) { const et = new EventTarget(); globalThis.addEventListener = et.addEventListener.bind(et); globalThis.dispatchEvent = et.dispatchEvent.bind(et); }

const { createAtcLogic, radioModeFrom, runwayEnds, lineupEnd, finalEnd } = await import('../src/audio/radio-logic.js');
const { radioClips, runwayIdentsOf, sayRunway, sayDigits, CALLSIGNS, BACKGROUND } = await import('../src/audio/radio-data.js');
const { storedSettings, patchSettings } = await import('../src/core/settings.js');

const rows = [];
const check = (name, ok, detail = '') => rows.push({ name, ok: !!ok, detail });
const RW = { ist: JSON.parse(fs.readFileSync('data/ist/runways.json', 'utf8')), sf: JSON.parse(fs.readFileSync('data/sf/runways.json', 'utf8')) };
const endOf = (map, ident, icao) => runwayEnds(RW[map]).find((e) => e.ident === ident && (!icao || e.icao === icao));
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ids = (msgs) => msgs.map((m) => m.tx.map((t) => t.ids.join('+')).join(' / '));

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
  check('takeoff clearance on 34L after 2 s lined up', /^cs_air\+stn_ltfm\+wind_calm\+rwy_34l\+clr_to \/ p_clr_to\+p_rwy_34l\+p_cs_air$/.test(all[0] || '') && player[0].t >= 2 && player[0].t < 4, `${all[0]} @${player[0] && player[0].t}`);
  const h = player.find((x) => x.tx[0].ids.includes('dep_contact'));
  check('departure hand-over through 1500 ft', h && (h.t - 40) * 2000 / 60 >= 1500 && (h.t - 40) * 2000 / 60 < 1700, h && h.t);
  const r = player.find((x) => x.tx[0].ids.includes('radar'));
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
  check('background ids exist in the table', bgs.every((b) => b.tx.every((t) => /^bg\d+_\d+$/.test(t.ids[0]))));
}
check("'off': silent", departure('off').length === 0);
{
  const m = departure('low', 'fighter');
  check('fighter call sign: Hawk 11', m.length && m[0].tx[0].ids[0] === 'cs_ftr' && m[0].tx[1].ids.at(-1) === 'p_cs_ftr');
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
  check('approach hands over to KSFO tower on the final', /^cs_air\+stn_app\+twr_contact_ksfo \/ p_twr\+p_cs_air$/.test(all[0] || ''), all[0]);
  const land = m.find((x) => x.tx[0].ids.includes('clr_land'));
  check('cleared to land 28R inside 7 km', land && land.tx[0].ids.join('+') === 'cs_air+stn_ksfo+wind_calm+rwy_28r+clr_land' && d0 - v * land.t <= 7000, land && land.t);
  const vac = m.find((x) => x.tx[0].ids.includes('vacate_ksfo'));
  check('vacate + contact ground after slowing down', !!vac && vac.tx[1].ids.join('+') === 'p_wilco+p_cs_air', all.join(' | '));
  check('one landing clearance (the parallel 28L never takes over)', m.filter((x) => x.tx[0].ids.includes('clr_land')).length === 1, all.join(' | '));
  check('no take-off clearance while rolling out on landing', !all.some((x) => x.includes('clr_to')), all.join(' | '));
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
}

// ---- clip table ----
for (const map of ['ist', 'sf']) {
  const clips = radioClips(map, runwayIdentsOf(RW[map]));
  const have = new Set(clips.map((c) => c.id));
  check(`${map}: clip ids unique`, have.size === clips.length);
  const needed = ['cs_air', 'p_cs_air', 'cs_ftr', 'cs_helo', 'stn_dep', 'stn_app', 'dep_contact', 'wind_calm', 'clr_to', 'clr_land', 'radar', 'p_clr_to', 'p_clr_land', 'p_dep', 'p_twr', 'p_wilco', 'p_roger', 'p_look', 'p_insight', 'trf1', 'trf2', 'trf3', 'trf4'];
  for (const icao of RW[map].airports.map((a) => a.icao.toLowerCase())) needed.push(`stn_${icao}`, `twr_contact_${icao}`, `vacate_${icao}`);
  for (const id of runwayIdentsOf(RW[map])) needed.push(`rwy_${id.toLowerCase()}`, `p_rwy_${id.toLowerCase()}`);
  BACKGROUND[map].forEach((ex, i) => ex.forEach((_, j) => needed.push(`bg${i + 1}_${j + 1}`)));
  const miss = needed.filter((id) => !have.has(id));
  check(`${map}: every clip a message can use exists`, !miss.length, miss.join(','));
  check(`${map}: < 4000 characters to render`, clips.reduce((a, c) => a + c.text.length, 0) < 4000);
  check(`${map}: voices are known roles`, clips.every((c) => /^(ctl_ist|ctl_sf|pilot|bg[1-4])$/.test(c.role)));
}
check('call signs are the fictional set', Object.values(CALLSIGNS).map((c) => c.text).join('|') === 'Gökyüzü 123|Hawk 11|Rotor 21');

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
check('radioModeFrom without settings → on', radioModeFrom(null) === 'on' && radioModeFrom({ radio: 'low' }) === 'low');

// ---- report ----
let fail = 0;
for (const r of rows) { if (!r.ok) fail++; console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `  (${r.detail})`}`); }
console.log(`\n${rows.length - fail}/${rows.length} passed`);
process.exit(fail ? 1 : 0);

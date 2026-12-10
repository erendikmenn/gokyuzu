// ATC radio phrase table (src/audio/radio.js plays it, src/audio/radio-logic.js picks the clips, tools/audio/gen_radio.py
// renders it with ElevenLabs TTS, Eleven v4 with audio tags).
//
// Real radio is fast and run together: hesitations, a breath, a word said twice, a number corrected half-way
// (docs/audio/ses-plani.md §8, third take). İstanbul's controllers and pilots are Turks speaking English with a Turkish
// accent (the military and display pilots half Turkish), San Francisco's American English. Call signs: the spoken
// radio call signs of real airlines (TURKISH, SUNTURK, UNITED, SOUTHWEST, …: only the spoken call sign; no logo, livery or
// brand) with invented flight numbers; the fighters' and the helicopters' are fictional ("Kartal 21", "Viper 21"), the
// display teams' liveries answer as "SOLOTÜRK" and the fictional "Yıldız Lider" (İstanbul). Every frequency is
// fictional. Voices: ElevenLabs premade voices and fictional Voice Design voices (no clone of a real person).
//
// Clip files: assets/audio/radio_<map>/<id>. `show` is the on-screen caption (radio.js → the HUD's radio caption line).

export const RADIO_VOICES = {
  // role → [ElevenLabs voice id, name]. İstanbul: fictional voices made with ElevenLabs Voice Design from a text
  // description (tools/audio/design_voices.py: Turkish men and women speaking English with a heavy Turkish accent; no
  // real person's voice); San Francisco and the foreign background pilots: premade voices.
  ist_twr: ['V49AsQUXHYsZhvPKXvGf', 'designed ist_twr'],   // İstanbul tower
  ist_app: ['cBti3ZWuSikPgQEmiGfS', 'designed ist_app'],   // İstanbul approach / departure
  pa_ist: ['Oina1XwvMAbr6RZ81Iqr', 'designed pa_ist'],     // the player's pilot at İstanbul: airliner captain
  pf_ist: ['rK7S58qoqqbLntOdFaGd', 'designed pf_ist'],     //   fighter / display pilot (half Turkish, half English)
  ph_ist: ['lsrj9zefpjCCgO8pHsJG', 'designed ph_ist'],     //   helicopter
  bgt1: ['jmyGAbWpIa0en7kNDU13', 'designed bgt1'],         // Turkish background pilots
  bgt2: ['37aL1b8vnHgzaCLLpEOb', 'designed bgt2'],
  sf_twr: ['iP95p4xoKVk53GoZ742B', 'Chris'],        // San Francisco / Oakland / Alameda tower
  sf_app: ['pqHfZKP75CvOlQylNhV4', 'Bill'],         // NorCal approach / departure
  pa: ['nPczCjzI2devNBz1zQrb', 'Brian'],            // the player's pilot: airliner
  pf: ['pNInz6obpgDQGcFmaJgB', 'Adam'],             //   fighter (oxygen mask: radio.js)
  ph: ['TX3LPaxmHKxFdv7VOQHJ', 'Liam'],             //   helicopter
  bg1: ['CwhRBWXzGAHq8TQ4Fs17', 'Roger'],           // background pilots
  bg2: ['Xb7hH8MSUJpSbSDYk0k2', 'Alice'],
  bg3: ['bIHbv24MWmeRgasZH58o', 'Will'],
  bg4: ['XrExE9yKIg1WjnnlVkGX', 'Matilda'],
  bg5: ['cjVigY5qzO86Huf0OWal', 'Eric'],
  bg6: ['IKne3meq5aSn9XLyUdCD', 'Charlie'],
  bg7: ['N2lVS1w4EtoT3dr4eOWO', 'Callum'],
  bg8: ['FGY2WhTYpPnrIDTdsKH5', 'Laura'],
};
/** The audio tags each voice role starts with (Eleven v4: not spoken; delivery and accent). */
export const VOICE_TAGS = {
  // (none: İstanbul's designed voices carry their Turkish accent, the rate comes from the speed setting —
  // tools/audio/gen_radio.py; tags cost characters on every one-take clip). The foreign background pilots: inline tags.
};
/** Player pilot voice role by aircraft category (the clip ids: pa_…, pf_…, ph_…). */
export const PILOT_ROLE = { airliner: 'pa', fighter: 'pf', helicopter: 'ph' };
/** The voice of a pilot role on a map (İstanbul: the Turkish voices). */
export const pilotVoice = (map, p) => (map === 'ist' ? `${p}_ist` : p);

/**
 * The player's call signs per map and category; one is picked per flight. `ac`: only for these aircraft ids. Every
 * transmission is rendered for every call sign (one take), so the pools are small.
 */
export const PLAYER_CALLSIGNS = {
  ist: {
    airliner: [
      { key: 'thy87k', show: 'Turkish 87K', say: 'Turkish eight seven kilo' },
    ],
    // (tr: at İstanbul the Turkish pilot says his call sign in Turkish, the controller in English)
    fighter: [{ key: 'kartal21', show: 'Kartal 21', say: 'Kartal two one', tr: 'Kartal iki bir' }],
    helicopter: [{ key: 'sahin21', show: 'Şahin 21', say: 'Şahin two one', tr: 'Şahin iki bir' }],
  },
  sf: {
    airliner: [
      { key: 'ual2819', show: 'United 2819', say: 'United twenty-eight nineteen' },
    ],
    fighter: [{ key: 'viper21', show: 'Viper 21', say: 'Viper two one' }],   // (every fighter: the credit cap of the one-take set)
    helicopter: [{ key: 'rotor21', show: 'Rotor 21', say: 'Rotor two one' }],
  },
};
/** Display-team liveries (src/aircraft/livery.js ids) answer with the team's call sign at İstanbul (their home). */
export const LIVERY_CALLSIGNS = {
  soloturk: { key: 'soloturk', show: 'SOLOTÜRK', say: 'Solotürk', tr: 'Solotürk', trCtl: 'Solotürk' },
  turkishstars: { key: 'yildiz', show: 'Yıldız Lider', say: 'Yıldız Lider', tr: 'Yıldız Lider', trCtl: 'Yıldız Lider' },   // (fictional: no public call sign found)
};

/** The call sign of a flight: the livery's (a fighter at İstanbul), else one of the map's for the category (rng picks). */
export function pickCallsign(map, { category = 'airliner', aircraft = '', livery = '' } = {}, rng = Math.random) {
  if (map === 'ist' && livery && LIVERY_CALLSIGNS[livery] && category === 'fighter') return LIVERY_CALLSIGNS[livery];
  const pools = PLAYER_CALLSIGNS[map] || PLAYER_CALLSIGNS.ist;
  const pool = pools[category] || pools.airliner;
  const fit = pool.filter((c) => c.ac && c.ac.includes(aircraft));
  const list = fit.length ? fit : pool.filter((c) => !c.ac);
  const from = list.length ? list : pool;
  return from[Math.floor(rng() * from.length) % from.length];
}

// Stations per map. tower / ground per airport (ICAO), departure / approach shared. Frequencies are fictional.
export const STATIONS = {
  ist: {
    icao: true, twr: 'ist_twr', app: 'ist_app',
    departure: { name: 'Istanbul Departure', freq: '127.2' },
    approach: { name: 'Istanbul Approach', freq: '120.5' },
    airports: {
      LTFM: { tower: 'Istanbul Tower', twr: '118.3', gnd: '121.85' },
      LTFJ: { tower: 'Sabiha Tower', twr: '119.15', gnd: '121.7' },
      LTBA: { tower: 'Ataturk Tower', twr: '118.95', gnd: '121.65' },
    },
  },
  sf: {
    icao: false, twr: 'sf_twr', app: 'sf_app',
    departure: { name: 'NorCal Departure', freq: '125.35' },
    approach: { name: 'NorCal Approach', freq: '133.05' },
    airports: {
      KSFO: { tower: 'San Francisco Tower', twr: '119.25', gnd: '121.55' },
      KOAK: { tower: 'Oakland Tower', twr: '118.65', gnd: '121.95' },
      KNGZ: { tower: 'Alameda Tower', twr: '120.85', gnd: '121.45' },
    },
  },
};

const DIGIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** Digits as a controller says them: ICAO "niner" and "decimal" (FAA "point"). */
export function sayDigits(s, icao = true) {
  return String(s).split('').map((c) => (c === '.' ? (icao ? 'decimal' : 'point') : /\d/.test(c) ? (c === '9' ? 'niner' : DIGIT[+c]) : c)).join(' ');
}
/** "34R" → "three four right"; "01L" → "zero one left". */
export function sayRunway(ident) {
  const m = /^(\d{1,2})([LRC]?)$/.exec(String(ident).trim().toUpperCase());
  if (!m) return String(ident);
  const side = { L: ' left', R: ' right', C: ' center' }[m[2]] || '';
  return sayDigits(m[1].padStart(2, '0')) + side;
}
export const runwayClipId = (ident) => `rwy_${String(ident).toLowerCase()}`;
/** Runway-end event ids of the controller: takeoff / landing clearance ('a': the one wording). */
export const toClipId = (icao, ident, v) => `to_${icao.toLowerCase()}_${String(ident).toLowerCase()}_${v}`;
export const ldClipId = (icao, ident, v) => `ld_${icao.toLowerCase()}_${String(ident).toLowerCase()}_${v}`;
/** Strip the v4 audio tags ([rushed] …) from a spoken text. */
export const untag = (s) => String(s).replace(/\[[^\]]*\]\s*/g, '').trim();

// The player's transmissions are said in one take (the user: the call sign as its own clip sounded robotic): every
// clip is a whole transmission for one call sign: `<event>__<key>` (the controller: `to_ltfm_34l_a__thy87k`; the
// pilot's read-back with the runway: `pa_clr_to_a_34l__thy87k`). natural() below writes the speech like real radio:
// fillers ("eee, ııı..., mmm" at İstanbul, "uh, um" in San Francisco) at a natural rate, a breath, a word said twice
// ("runway... runway three four left"), a frequency corrected half-way ("one one eight... eee, one one eight decimal
// three"); each call sign gets its own pattern (seeded by the clip id), so the same event never sounds the same twice.

/** Clip id of a controller transmission for a call sign. */
export const ctlClipId = (id, key) => `${id}__${key}`;
/** Clip id of the pilot's read-back: the read-back id, the runway clip id (or null), the call sign key. */
export const pilClipId = (id, rwy, key) => `${id}${rwy ? '_' + String(rwy).replace(/^(.*_)?rwy_/, '') : ''}__${key}`;

// small seeded PRNG for the speech patterns (mulberry32 over an FNV-1a hash of the clip id: stable across runs)
function seeded(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FILL = { ist: ['eee,', 'ııı...', 'mmm,', 'eee...'], sf: ['uh,', 'uh...', 'um,'] };
/** A frequency clause: { freq: '118.3', pre: 'contact Tower' } (said with the map's digits). */
const FQ = (freq, pre = '') => ({ freq, pre });

/**
 * natural(clauses, id, map, who) → the spoken text. clauses: strings or FQ(); who: 'ctl' (longer, may breathe and
 * correct itself) | 'pilot' (short read-backs) | 'bg'. Fillers only between clauses (never inside a runway or a
 * frequency), at most two a transmission.
 */
export function natural(clauses, id, map, who = 'ctl') {
  const r = seeded(id);
  const fill = FILL[map] || FILL.sf, icao = !!(STATIONS[map] && STATIONS[map].icao);
  const pFill = (map === 'ist' ? 0.32 : 0.2) * (who === 'pilot' ? 1.1 : 1);
  let fills = 0, breath = false, rep = false, corr = false;
  const parts = clauses.map((c, i) => {
    let s;
    if (c && typeof c === 'object') {
      const d = sayDigits(c.freq, icao);
      if (!corr && who === 'ctl' && r() < 0.3) {
        corr = true; fills++;                                  // (the correction's filler counts too)
        s = `${d.split(' ').slice(0, 3).join(' ')}... ${fill[Math.floor(r() * fill.length)]} ${d}`;
      } else s = d;
      if (c.pre) s = `${c.pre} ${s}`;
    } else s = c;
    if (!rep && /^runway /.test(s) && r() < 0.18) { rep = true; s = s.replace(/^runway /, 'runway... runway '); }
    let pre = '';
    if (i > 0 && who === 'ctl' && !breath && clauses.length > 3 && r() < 0.22) { breath = true; pre = '[breathes] '; }
    if (i > 0 && fills < 2 && r() < pFill) { fills++; pre += fill[Math.floor(r() * fill.length)] + ' '; }
    else if (i === 0 && who === 'pilot' && r() < pFill * 0.6) { fills++; pre += fill[Math.floor(r() * fill.length)] + ' '; }
    return pre + s;
  });
  let t = parts.join(', ').replace(/(\.\.\.|,), /g, '$1 ').replace(/,\s*,/g, ',');
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.replace(/[,.]*$/, '') + (who === 'pilot' && r() < 0.15 ? '...' : '.');
}
/** Speaking-rate factor of a clip (0.95–1.08): a touch faster or slower every time, like a real person. */
export const clipSpeed = (id) => 0.95 + 0.13 * seeded(id + '#speed')();

const TR_DIGIT = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
/** "34L" in Turkish: "üç dört sol" (the Turkish military pilot's read-back). */
export function sayRunwayTr(ident) {
  const m = /^(\d{1,2})([LRC]?)$/.exec(String(ident).trim().toUpperCase());
  if (!m) return String(ident);
  return m[1].padStart(2, '0').split('').map((c) => TR_DIGIT[+c]).join(' ') + ({ L: ' sol', R: ' sağ', C: ' orta' }[m[2]] || '');
}

// The player's read-backs: [id, clauses, caption]; RWY: the runway goes here (said in Turkish by İstanbul's military
// pilots). İstanbul: the airline captain speaks English with a Turkish good-bye; the fighter, display and helicopter
// pilots speak half Turkish, half English (the user: Turkish pilots flying SOLOTÜRK and the Turkish Stars do).
const RWY = { rwy: true };
const PILOT_TABLE = {
  ist_air: [
    ['p_clr_to_a', ['Cleared for takeoff', RWY], 'Cleared for takeoff'],
    ['p_clr_land_a', ['Cleared to land', RWY], 'Cleared to land'],
    ['p_dep_a', ['Over to departure', 'iyi günler'], 'Over to departure, iyi günler'],
    ['p_twr_a', ['Over to tower'], 'Over to tower'],
    ['p_wilco_a', ['Wilco'], 'Wilco'],
    ['p_roger', ['Roger'], 'Roger'],
    ['p_look', ['Looking out'], 'Looking out'],
    ['p_insight', ['Traffic in sight'], 'Traffic in sight'],
    ['p_climb', ['Climbing flight level one two zero'], 'Climbing FL120'],
  ],
  ist_mil: [
    ['p_clr_to_a', ['Tamam', 'cleared for takeoff', RWY], 'Tamam, cleared for takeoff'],
    ['p_clr_land_a', ['İnişe izinli', 'cleared to land', RWY], 'İnişe izinli, cleared to land'],
    ['p_dep_a', ['Anlaşıldı', "departure'a geçiyorum", 'iyi günler'], "Anlaşıldı, departure'a geçiyorum, iyi günler"],
    ['p_twr_a', ['Tamam', 'kuleye geçiyorum'], 'Tamam, kuleye geçiyorum'],
    ['p_wilco_a', ['Anlaşıldı', 'wilco'], 'Anlaşıldı, wilco'],
    ['p_roger', ['Tamam', 'roger'], 'Tamam, roger'],
    ['p_look', ['Bakıyorum', 'looking out'], 'Bakıyorum, looking out'],
    ['p_insight', ['Trafik görüldü', 'traffic in sight'], 'Trafik görüldü, traffic in sight'],
    ['p_climb', ['Climbing flight level one two zero', 'tamam'], 'Climbing FL120, tamam'],
  ],
  sf: [
    ['p_clr_to_a', ['Cleared for takeoff', RWY], 'Cleared for takeoff'],
    ['p_clr_land_a', ['Cleared to land', RWY], 'Cleared to land'],
    ['p_dep_a', ['Over to departure', 'good day'], 'Over to departure, good day'],
    ['p_twr_a', ['Over to tower'], 'Over to tower'],
    ['p_wilco_a', ['Wilco'], 'Wilco'],
    ['p_roger', ['Roger'], 'Roger'],
    ['p_look', ['Looking out'], 'Looking out'],
    ['p_insight', ['Traffic in sight'], 'Traffic in sight'],
    ['p_climb', ['Climb and maintain flight level one two zero'], 'Climb and maintain FL120'],
  ],
};
const pilotTable = (map, p) => (map === 'ist' ? PILOT_TABLE[p === PILOT_ROLE.airliner ? 'ist_air' : 'ist_mil'] : PILOT_TABLE.sf);

// Traffic information (approach): [id, clauses, caption, the pilot's answer]
const TRAFFIC = [
  ['trf1', ["traffic, two o'clock", 'eight miles', 'opposite direction', 'one thousand feet above'], "Traffic, 2 o'clock, 8 miles, opposite direction, 1000 ft above", 'look'],
  ['trf2', ["traffic, ten o'clock", 'five miles', 'crossing left to right', 'two thousand feet below'], "Traffic, 10 o'clock, 5 miles, crossing left to right, 2000 ft below", 'insight'],
  ['trf3', ["traffic eleven o'clock", 'twelve miles', 'same direction', 'slower', 'one thousand feet below'], "Traffic, 11 o'clock, 12 miles, same direction, slower, 1000 ft below", 'look'],
  ['trf4', ['no reported traffic in your vicinity'], 'No reported traffic in your vicinity', 'roger'],
];
export const TRAFFIC_ANSWER = Object.fromEntries(TRAFFIC.map(([id, , , a]) => [id, a]));

// The display teams' own chatter on their frequency (İstanbul, a SOLOTÜRK / Turkish Stars flight in the air, now and
// then instead of the background): Turkish commands with English aviation words. [who ('lead' = the player's pilot,
// 'wing' = the wingman), clauses, caption]. {T}: the team's name.
const TEAM_CHATTER = [
  [['lead', ['{T} iki', 'smoke on', 'sola dönüyoruz', 'ready... now'], '{T} iki, smoke on, sola dönüyoruz, ready... now'],
    ['wing', ['İki', 'smoke on', 'tamam'], 'İki, smoke on, tamam']],
  [['lead', ['{T}', 'power... power geliyor', 'ready... now'], '{T}, power geliyor, ready... now'],
    ['wing', ['İki', 'sende lider'], 'İki, sende lider']],
  [['lead', ['{T} iki', 'break left', 'şimdi... now'], '{T} iki, break left, şimdi... now'],
    ['wing', ['İki', 'takipteyim', 'smoke off'], 'İki, takipteyim, smoke off']],
  [['wing', ['Lider', 'iki', 'fuel check', 'beş bin pound'], 'Lider, iki, fuel check, beş bin pound'],
    ['lead', ['Tamam', 'anlaşıldı', 'devam'], 'Tamam, anlaşıldı, devam']],
];
export const TEAM_NAMES = { soloturk: 'Solo', yildiz: 'Yıldız' };
/** The team chatter exchanges of a call sign key at İstanbul: [[{ id, who }]] (empty for any other flight). */
export const teamChatter = (map, key) => (map === 'ist' && TEAM_NAMES[key]
  ? TEAM_CHATTER.map((ex, i) => ex.map(([who], j) => ({ id: `team_${key}_${i + 1}_${j + 1}`, who }))) : []);

// Background traffic: short exchanges on the frequency. [voice role ('ctl' = the approach controller), spoken (tags
// inline), caption]. Flight numbers are invented.
const TA = '';                                   // (the designed Turkish voices: no tag needed)
export const BACKGROUND = {
  ist: [
    [['bgt1', `${TA}Istanbul Approach, Turkish one niner two, descending flight level one two zero, information Kilo.`, 'Istanbul Approach, Turkish 192, descending FL120, information Kilo'],
      ['ctl', 'Turkish one niner two, Istanbul Approach, descend to six thousand feet, QNH one zero one three.', 'Turkish 192, Istanbul Approach, descend 6000 ft, QNH 1013']],
    [['ctl', 'Sunturk eight four, turn left heading two seven zero, reduce speed, two two zero knots.', 'Sunturk 84, turn left heading 270, reduce speed 220 knots'],
      ['bgt2', `${TA}Left two seven zero, speed two two zero, Sunturk eight four.`, 'Left 270, speed 220, Sunturk 84']],
    [['bgt1', `${TA}Approach, Anatolia three zero one, request direct to the field.`, 'Approach, Anatolia 301, request direct to the field'],
      ['ctl', 'Anatolia three zero one, proceed direct, descend at your discretion.', 'Anatolia 301, proceed direct, descend at your discretion']],
    [['ctl', 'Lufthansa four six kilo, climb flight level two four zero.', 'Lufthansa 46K, climb FL240'],
      ['bg5', '[German accent] Climbing two four zero, Lufthansa four six kilo.', 'Climbing FL240, Lufthansa 46K']],
    [['ctl', 'Turkish five five two, correction, Turkish five five seven, hold position, landing traffic.', 'Turkish 552, correction, Turkish 557, hold position, landing traffic'],
      ['bgt1', `${TA}Eee, holding position, Turkish five five seven.`, 'Holding position, Turkish 557']],
    [['ctl', 'Qatari one one niner, contact Istanbul Radar one three two decimal seven, good day.', 'Qatari 119, contact Istanbul Radar 132.7, good day'],
      ['bg6', 'One three two seven, good day, Qatari one one niner.', '132.7, good day, Qatari 119']],
    [['bgt2', `${TA}Sunturk seven two, established localizer three five left.`, 'Sunturk 72, established localizer 35L'],
      ['ctl', 'Sunturk seven two, continue approach, contact Tower one one eight decimal three, iyi günler.', 'Sunturk 72, continue approach, contact Tower 118.3, iyi günler']],
    [['ctl', 'All stations, Istanbul Approach, information Lima now current, QNH one zero one two.', 'All stations, information Lima now current, QNH 1012']],
    [['bg8', '[British accent] Istanbul, Speedbird six seven, say again?', 'Istanbul, Speedbird 67, say again?'],
      ['ctl', 'Speedbird six seven, climb flight level two one zero.', 'Speedbird 67, climb FL210'],
      ['bg8', '[British accent] Two one zero, Speedbird six seven.', 'FL210, Speedbird 67']],
    [['ctl', 'Anatolia five one, expect ILS runway three four left, number three.', 'Anatolia 51, expect ILS runway 34L, number 3'],
      ['bgt2', `${TA}Eee, expect three four left, Anatolia five one.`, 'Expect 34L, Anatolia 51']],
  ],
  sf: [
    [['bg5', 'NorCal Approach, United fifteen forty-two, level one two thousand, with Kilo.', 'NorCal Approach, United 1542, level 12,000, with Kilo'],
      ['ctl', 'United fifteen forty-two, NorCal Approach, descend and maintain seven thousand.', 'United 1542, NorCal Approach, descend and maintain 7000']],
    [['ctl', 'Alaska three thirty-one, turn right heading three one zero, vectors for the visual.', 'Alaska 331, turn right heading 310, vectors for the visual'],
      ['bg2', 'Right three one zero, Alaska three thirty-one.', 'Right 310, Alaska 331']],
    [['bg7', 'NorCal, Southwest twenty-two eighty, request higher.', 'NorCal, Southwest 2280, request higher'],
      ['ctl', 'Southwest twenty-two eighty, climb and maintain flight level one niner zero.', 'Southwest 2280, climb and maintain FL190']],
    [['ctl', "United six oh four, traffic twelve o'clock, six miles, a Cessna, altitude indicates three thousand five hundred.", "United 604, traffic 12 o'clock, 6 miles, a Cessna, altitude indicates 3500"],
      ['bg4', 'Looking, United six oh four.', 'Looking, United 604']],
    [['bg1', 'Delta eleven eighty-eight, with you, passing four thousand for six.', 'Delta 1188, with you, passing 4000 for 6000'],
      ['ctl', 'Delta eleven eighty-eight, NorCal Departure, radar contact, climb and maintain one one thousand.', 'Delta 1188, NorCal Departure, radar contact, climb and maintain 11,000']],
    [['ctl', 'Alaska seven nineteen, contact Oakland Center one three three point five, good day.', 'Alaska 719, contact Oakland Center 133.5, good day'],
      ['bg8', 'Thirty-three five, Alaska seven nineteen, good day.', '33.5, Alaska 719, good day']],
    [['bg3', 'Southwest forty-one twelve, field in sight.', 'Southwest 4112, field in sight'],
      ['ctl', 'Southwest forty-one twelve, cleared visual approach runway two eight left, contact Tower one one niner point two five.', 'Southwest 4112, cleared visual approach runway 28L, contact Tower 119.25']],
    [['ctl', 'United nine twelve, reduce speed to one eight zero, correction, one seven zero to the marker.', 'United 912, reduce speed to 180, correction, 170 to the marker'],
      ['bg6', 'One seventy to the marker, United nine twelve.', '170 to the marker, United 912']],
    [['ctl', 'Speedbird two eight five, climb and maintain flight level two four zero.', 'Speedbird 285, climb and maintain FL240'],
      ['bg8', '[British accent] Two four zero, Speedbird two eight five.', 'FL240, Speedbird 285']],
    [['bg2', 'NorCal, Alaska five oh one, say again the altimeter?', 'NorCal, Alaska 501, say again the altimeter?'],
      ['ctl', 'Alaska five oh one, altimeter two niner niner two.', 'Alaska 501, altimeter 29.92']],
  ],
};

/**
 * Every clip of a map: [{ id, role, text (spoken, with v4 tags), show (caption), speed }] (role: a RADIO_VOICES key).
 * ends: [{ icao, ident, landing }] (runwayEndsOf below, or radio-logic.js runwayEnds). Used by the generator and, at run
 * time, for the captions.
 */
export function radioClips(map, ends = []) {
  const S = STATIONS[map];
  if (!S) return [];
  const I = map === 'ist', T = S.twr, A = S.app;
  const out = [];
  const add = (id, role, text, show) => out.push({ id, role, text: (VOICE_TAGS[role] || '') + text, show, speed: clipSpeed(id) });
  const D = S.departure, P = S.approach;
  const bye = I ? 'iyi günler' : 'good day';
  // the controller's events (variant 'a': one wording; the variety comes from natural()): [id, voice, clauses, caption]
  const ctlEvents = [
    ['dep_a', T, [FQ(D.freq, `contact ${D.name}`), I ? 'iyi uçuşlar' : 'good day'], `Contact ${D.name} ${D.freq}, ${I ? 'iyi uçuşlar' : 'good day'}`],
    ['radar_a', A, [D.name, 'radar contact', `${I ? 'climb' : 'climb and maintain'} flight level one two zero`], `${D.name}, radar contact, ${I ? 'climb' : 'climb and maintain'} FL120`],
    ...TRAFFIC.map(([id, cl, show]) => [id, A, cl, show]),
  ];
  for (const [k, a] of Object.entries(S.airports)) {
    const lc = k.toLowerCase();
    ctlEvents.push([`twr_${lc}_a`, A, [P.name, FQ(a.twr, `contact ${a.tower}`), bye], `${P.name}, contact ${a.tower} ${a.twr}, ${bye}`]);
    ctlEvents.push([`vac_${lc}_a`, T, ['vacate left when able', FQ(a.gnd, 'contact Ground')], `Vacate left when able, contact Ground ${a.gnd}`]);
  }
  const idents = [], landIdents = [];
  for (const e of ends) {
    const a = S.airports[e.icao];
    if (!a) continue;
    if (!idents.includes(e.ident)) idents.push(e.ident);
    const rw = sayRunway(e.ident);
    ctlEvents.push([toClipId(e.icao, e.ident, 'a'), T, [a.tower, 'wind calm', `runway ${rw}`, 'cleared for takeoff'], `${a.tower}, wind calm, runway ${e.ident}, cleared for takeoff`]);
    if (e.landing === false) continue;
    if (!landIdents.includes(e.ident)) landIdents.push(e.ident);
    ctlEvents.push([ldClipId(e.icao, e.ident, 'a'), T, [a.tower, `runway ${rw}`, 'wind calm', 'cleared to land'], `${a.tower}, runway ${e.ident}, wind calm, cleared to land`]);
  }
  // the flights: the map's call signs (and, at İstanbul, the display teams'), each with its pilot role
  const signs = Object.entries(PLAYER_CALLSIGNS[map] || {}).flatMap(([cat, l]) => l.map((c) => [PILOT_ROLE[cat], c]));
  if (I) for (const c of Object.values(LIVERY_CALLSIGNS)) signs.push([PILOT_ROLE.fighter, c]);
  for (const [pr, c] of signs) {
    const ctlSay = (I && c.trCtl) || c.say, pilSay = (I && pr !== PILOT_ROLE.airliner && c.tr) || c.say;
    for (const [id, role, cl, show] of ctlEvents) {
      const cid = ctlClipId(id, c.key);
      add(cid, role, natural([ctlSay, ...cl], cid, map, 'ctl'), `${c.show}, ${/^(Contact|Vacate) /.test(show) ? show[0].toLowerCase() + show.slice(1) : show}`);
    }
    const v = pilotVoice(map, pr);
    for (const [id, cl, show] of pilotTable(map, pr)) {
      const base = pr + id.slice(1);                                   // p_clr_to_a → pa_clr_to_a
      const withRwy = cl.includes(RWY) && pr !== PILOT_ROLE.helicopter;   // (a helicopter reads back without the runway)
      // (a landing read-back only for a runway open to landings)
      for (const ident of withRwy ? (id === 'p_clr_land_a' ? landIdents : idents) : [null]) {
        const cid = pilClipId(base, ident && runwayClipId(ident), c.key);
        const rwSay = ident && (I && pr === PILOT_ROLE.fighter ? sayRunwayTr(ident) : sayRunway(ident));
        const parts = cl.filter((x) => x !== RWY || rwSay).map((x) => (x === RWY ? rwSay : x));
        add(cid, v, natural([...parts, pilSay], cid, map, 'pilot'), [show, ident, c.show].filter(Boolean).join(', '));
      }
    }
    // the display team's own chatter (İstanbul)
    teamChatter(map, c.key).forEach((ex, i) => ex.forEach(({ id, who }, j) => {
      const [, cl, show] = TEAM_CHATTER[i][j];
      const sub = (s) => s.replace('{T}', TEAM_NAMES[c.key]);
      add(id, who === 'lead' ? v : 'bgt1', natural(cl.map(sub), id, map, 'pilot'), sub(show));
    }));
  }
  // background traffic (the approach controller and the other pilots; tags inline)
  (BACKGROUND[map] || []).forEach((ex, i) => ex.forEach(([role, say, show], j) => {
    const id = `bg${i + 1}_${j + 1}`;
    const tags = (/^(\[[^\]]*\]\s*)+/.exec(say) || [''])[0];
    const body = say.slice(tags.length), q = /\?$/.test(body);
    const fmap = role === 'ctl' || /^bgt/.test(role) ? map : 'sf';            // (a foreign pilot says "uh")
    let t = natural(body.replace(/[.?]$/, '').split(', '), id, fmap, role === 'ctl' ? 'ctl' : 'bg');
    if (q) t = t.replace(/\.$/, '?');
    out.push({ id, role: role === 'ctl' ? A : role, text: (role === 'ctl' ? VOICE_TAGS[A] || '' : '') + tags + t, show, speed: clipSpeed(id) });
  }));
  return out;
}

/** Runway ends of a parsed runways.json for radioClips: [{ icao, ident, landing }]. */
export function runwayEndsOf(runways) {
  const out = [];
  for (const a of (runways && runways.airports) || []) for (const r of a.runways || []) for (const e of r.ends || []) if (e.ident) out.push({ icao: a.icao, ident: e.ident, landing: e.landing !== false });
  return out;
}

/** id → caption of every clip of a map (the HUD caption of a transmission joins its clips'). */
export function radioCaptions(map, ends) {
  const m = new Map();
  for (const c of radioClips(map, ends)) m.set(c.id, c.show);
  return m;
}

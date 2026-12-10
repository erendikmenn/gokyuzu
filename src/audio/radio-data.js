// ATC radio phrase table (src/audio/radio.js plays it, src/audio/radio-logic.js picks the clips, tools/audio/gen_radio.py
// renders it with ElevenLabs TTS, Eleven v4 with audio tags).
//
// Real radio is fast and run together, with "uh" fillers, corrections and clipped read-backs (docs/audio/ses-plani.md §8):
// every event has two worded variants, the controllers of İstanbul speak English with a Turkish accent, the San
// Francisco ones American English. Call signs: the spoken radio call signs of real airlines (TURKISH, SUNTURK,
// ANATOLIA, UNITED, ALASKA, SOUTHWEST, …: only the spoken call sign; no logo, livery or brand) with invented flight
// numbers; the fighters' and the helicopters' are fictional ("Kartal 21", "Şimşek 11", "Viper 21"), the display
// teams' liveries answer as "SOLOTÜRK" and the fictional "Yıldız Lider". Every frequency is fictional. Voices are
// ElevenLabs premade voices (no clone of a real person).
//
// A transmission is a list of clips said one after the other: the call sign is its own clip (said by the station's
// controller or by the player's pilot), the rest of the sentence one clip, so a flight's call sign can be picked at
// random without rendering every sentence for every call sign. Clip files: assets/audio/radio_<map>/<id>. `show` is the
// on-screen caption (radio.js → the HUD's radio caption line).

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
  ist_twr: '[Turkish accent] [rushed] ', ist_app: '[Turkish accent] [rushed] ',
  pa_ist: '[Turkish accent] ', pf_ist: '[Turkish accent] ', ph_ist: '[Turkish accent] ',
  sf_twr: '[rushed] ', sf_app: '[rushed] ',
  // (San Francisco's pilots: no tag, a faster speaking rate in tools/audio/gen_radio.py; read-backs are short)
};
/** Player pilot voice role by aircraft category (the clip ids: pa_…, pf_…, ph_…). */
export const PILOT_ROLE = { airliner: 'pa', fighter: 'pf', helicopter: 'ph' };
/** The voice of a pilot role on a map (İstanbul: the Turkish voices). */
export const pilotVoice = (map, p) => (map === 'ist' ? `${p}_ist` : p);

/**
 * The player's call signs per map and category; one is picked per flight. `ac`: only for these aircraft ids.
 * key: clip ids (cs_<key>_twr / cs_<key>_app said by the controllers, <pilot role>cs_<key> by the player's pilot).
 */
export const PLAYER_CALLSIGNS = {
  ist: {
    airliner: [
      { key: 'thy87k', show: 'Turkish 87K', say: 'Turkish eight seven kilo' },
      { key: 'thy4lt', show: 'Turkish 4LT', say: 'Turkish four lima tango' },
      { key: 'pgt219', show: 'Sunturk 219', say: 'Sunturk two one niner' },
      { key: 'tkj726', show: 'Anatolia 726', say: 'Anatolia seven two six' },
    ],
    // (tr: at İstanbul the Turkish pilot says his call sign in Turkish, the controller in English)
    fighter: [
      { key: 'kartal21', show: 'Kartal 21', say: 'Kartal two one', tr: 'Kartal iki bir' },
      { key: 'simsek11', show: 'Şimşek 11', say: 'Şimşek one one', tr: 'Şimşek bir bir' },
    ],
    helicopter: [{ key: 'sahin21', show: 'Şahin 21', say: 'Şahin two one', tr: 'Şahin iki bir' }],
  },
  sf: {
    airliner: [
      { key: 'ual2819', show: 'United 2819', say: 'United twenty-eight nineteen' },
      { key: 'asa512', show: 'Alaska 512', say: 'Alaska five twelve' },
      { key: 'swa3374', show: 'Southwest 3374', say: 'Southwest thirty-three seventy-four' },
    ],
    fighter: [
      { key: 'viper21', show: 'Viper 21', say: 'Viper two one', ac: ['f16', 'nf5'] },
      { key: 'raptor11', show: 'Raptor 11', say: 'Raptor one one', ac: ['f22'] },
    ],
    helicopter: [{ key: 'rotor21', show: 'Rotor 21', say: 'Rotor two one' }],
  },
};
/** Display-team liveries (src/aircraft/livery.js ids) answer with the team's call sign, on every map. */
export const LIVERY_CALLSIGNS = {
  soloturk: { key: 'soloturk', show: 'SOLOTÜRK', say: 'Solo Turk', tr: 'Solotürk', trCtl: 'Solotürk' },
  turkishstars: { key: 'yildiz', show: 'Yıldız Lider', say: 'Yildiz Leader', tr: 'Yıldız Lider', trCtl: 'Yıldız Lider' },   // (fictional: no public call sign found)
};

/** The call sign of a flight: the livery's, else one of the map's for the category (rng picks). */
export function pickCallsign(map, { category = 'airliner', aircraft = '', livery = '' } = {}, rng = Math.random) {
  if (livery && LIVERY_CALLSIGNS[livery] && category === 'fighter') return LIVERY_CALLSIGNS[livery];   // (their clips: the fighter pilot's)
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
/** Runway-end clip ids of the controller: takeoff / landing clearance, variant 'a' | 'b'. */
export const toClipId = (icao, ident, v) => `to_${icao.toLowerCase()}_${String(ident).toLowerCase()}_${v}`;
export const ldClipId = (icao, ident, v) => `ld_${icao.toLowerCase()}_${String(ident).toLowerCase()}_${v}`;
/** Strip the v4 audio tags ([rushed] …) from a spoken text. */
export const untag = (s) => String(s).replace(/\[[^\]]*\]\s*/g, '').trim();

const TR_DIGIT = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
/** "34L" in Turkish: "üç dört sol" (the Turkish military pilot's read-back). */
export function sayRunwayTr(ident) {
  const m = /^(\d{1,2})([LRC]?)$/.exec(String(ident).trim().toUpperCase());
  if (!m) return String(ident);
  return m[1].padStart(2, '0').split('').map((c) => TR_DIGIT[+c]).join(' ') + ({ L: ' sol', R: ' sağ', C: ' orta' }[m[2]] || '');
}

// İstanbul (the user's call: "a Turk speaking English", more "eee, ııı... mmm"): every line hesitates; the airline
// captain speaks English with Turkish fillers and a Turkish good-bye, the fighter, display and helicopter pilots speak
// half Turkish, half English (Turkish read-back of the runway and of their call sign).
const PILOT_IST_AIR = [
  ['p_clr_to_a', 'Eee, cleared for takeoff,', 'Cleared for takeoff'],
  ['p_clr_to_b', 'Cleared for takeoff, ııı...', 'Cleared for takeoff'],
  ['p_clr_land_a', 'Eee, cleared to land,', 'Cleared to land'],
  ['p_clr_land_b', 'Mmm, cleared to land, eee,', 'Cleared to land'],
  ['p_dep_a', 'Eee, over to departure, iyi günler,', 'Over to departure, iyi günler'],
  ['p_dep_b', 'Departure, ııı... good day,', 'Departure, good day'],
  ['p_twr_a', 'Eee, over to tower,', 'Over to tower'],
  ['p_twr_b', 'Mmm, contact tower, eee,', 'Contact tower'],
  ['p_wilco_a', 'Wilco, eee,', 'Wilco'],
  ['p_wilco_b', 'Eee, wilco,', 'Wilco'],
  ['p_roger', 'Roger, eee,', 'Roger'],
  ['p_look', 'Eee, looking out,', 'Looking out'],
  ['p_insight', 'Mmm, traffic in sight,', 'Traffic in sight'],
  ['p_climb', 'Eee, climbing flight level one two zero,', 'Climbing FL120'],
];
const PILOT_IST_MIL = [
  ['p_clr_to_a', 'Tamam, eee, cleared for takeoff,', 'Tamam, cleared for takeoff'],
  ['p_clr_to_b', 'Kalkış anlaşıldı, ııı... cleared for takeoff,', 'Kalkış anlaşıldı, cleared for takeoff'],
  ['p_clr_land_a', 'Tamam, cleared to land, eee,', 'Tamam, cleared to land'],
  ['p_clr_land_b', 'Eee, inişe izinli, cleared to land,', 'İnişe izinli, cleared to land'],
  ['p_dep_a', "Anlaşıldı, eee, departure'a geçiyorum, iyi günler,", "Anlaşıldı, departure'a geçiyorum, iyi günler"],
  ['p_dep_b', 'Iıı... departure, görüşürüz,', 'Departure, görüşürüz'],
  ['p_twr_a', 'Tamam, mmm, kuleye geçiyorum,', 'Tamam, kuleye geçiyorum'],
  ['p_twr_b', 'Eee, contact tower, anlaşıldı,', 'Contact tower, anlaşıldı'],
  ['p_wilco_a', 'Anlaşıldı, eee, wilco,', 'Anlaşıldı, wilco'],
  ['p_wilco_b', 'Eee, tamam, wilco,', 'Tamam, wilco'],
  ['p_roger', 'Tamam, roger, eee,', 'Tamam, roger'],
  ['p_look', 'Eee, bakıyorum, looking out,', 'Bakıyorum, looking out'],
  ['p_insight', 'Trafik görüldü, ııı... traffic in sight,', 'Trafik görüldü, traffic in sight'],
  ['p_climb', 'Eee, climbing flight level one two zero, tamam,', 'Climbing FL120, tamam'],
];

// The player's pilot: clipped read-backs (the call sign clip follows). [id, spoken, caption]; per map (the climb
// read-back follows the map's phraseology). Clip id: the pilot role + the id without its 'p' (pa_clr_to_a …).
const PILOT = (map, p = 'pa') => (map === 'ist' ? (p === PILOT_ROLE.airliner ? PILOT_IST_AIR : PILOT_IST_MIL) : [
  ['p_clr_to_a', 'Cleared for takeoff,', 'Cleared for takeoff'],
  ['p_clr_to_b', 'Uh, cleared for takeoff,', 'Cleared for takeoff'],
  ['p_clr_land_a', 'Cleared to land,', 'Cleared to land'],
  ['p_clr_land_b', 'Cleared to land, uh,', 'Cleared to land'],
  ['p_dep_a', 'Over to departure, good day,', 'Over to departure, good day'],
  ['p_dep_b', 'Departure, uh, good day,', 'Departure, good day'],
  ['p_twr_a', 'Over to tower,', 'Over to tower'],
  ['p_twr_b', 'Contact tower,', 'Contact tower'],
  ['p_wilco_a', 'Wilco,', 'Wilco'],
  ['p_wilco_b', 'Uh, wilco,', 'Wilco'],
  ['p_roger', 'Roger,', 'Roger'],
  ['p_look', 'Looking out,', 'Looking out'],
  ['p_insight', 'Traffic in sight,', 'Traffic in sight'],
  map === 'sf' ? ['p_climb', 'Climb and maintain flight level one two zero,', 'Climb and maintain FL120']
    : ['p_climb', 'Climbing flight level one two zero,', 'Climbing FL120'],
]);

// Traffic information (approach): [id, spoken, caption, the pilot's answer]; İstanbul: TRAFFIC_IST (the same answers)
const TRAFFIC_IST_SAY = {
  trf1: "eee, traffic, two o'clock, eight miles, ııı... opposite direction, one thousand feet above.",
  trf2: "ııı... traffic, ten o'clock, five miles, crossing left to right, eee, two thousand feet below.",
  trf3: "traffic eleven o'clock, eee, twelve miles, same direction, mmm, slower, one thousand feet below.",
  trf4: 'eee, no reported traffic, ııı... in your vicinity.',
};
const TRAFFIC = [
  ['trf1', "traffic, two o'clock, eight miles, opposite direction, one thousand feet above.", "Traffic, 2 o'clock, 8 miles, opposite direction, 1000 ft above", 'look'],
  ['trf2', "uh, traffic, ten o'clock, five miles, crossing left to right, two thousand feet below.", "Traffic, 10 o'clock, 5 miles, crossing left to right, 2000 ft below", 'insight'],
  ['trf3', "traffic eleven o'clock, twelve miles, same direction, slower, one thousand feet below.", "Traffic, 11 o'clock, 12 miles, same direction, 1000 ft below", 'look'],
  ['trf4', 'no reported traffic in your vicinity.', 'No reported traffic in your vicinity', 'roger'],
];
export const TRAFFIC_ANSWER = Object.fromEntries(TRAFFIC.map(([id, , , a]) => [id, a]));

// Background traffic: short exchanges on the frequency. [voice role ('ctl' = the approach controller), spoken (tags
// inline), caption]. Flight numbers are invented.
const TA = '[Turkish accent] ';
export const BACKGROUND = {
  ist: [
    [['bgt1', `${TA}Istanbul Approach, Turkish one niner two, eee, descending flight level one two zero, ııı... information Kilo.`, 'Istanbul Approach, Turkish 192, descending FL120, information Kilo'],
      ['ctl', 'Turkish one niner two, Istanbul Approach, eee, descend to six thousand feet, QNH one zero one three.', 'Turkish 192, Istanbul Approach, descend 6000 ft, QNH 1013']],
    [['ctl', 'Sunturk eight four, ııı... turn left heading two seven zero, reduce speed, eee, two two zero knots.', 'Sunturk 84, turn left heading 270, reduce speed 220 knots'],
      ['bgt2', `${TA}Left two seven zero, mmm, speed two two zero, Sunturk eight four.`, 'Left 270, speed 220, Sunturk 84']],
    [['bgt1', `${TA}Approach, Anatolia three zero one, eee, request direct, ııı... to the field.`, 'Approach, Anatolia 301, request direct to the field'],
      ['ctl', 'Anatolia three zero one, eee, proceed direct, descend at your discretion.', 'Anatolia 301, proceed direct, descend at your discretion']],
    [['ctl', 'Lufthansa four six kilo, ııı... climb flight level two four zero.', 'Lufthansa 46K, climb FL240'],
      ['bg5', '[German accent] Climbing two four zero, Lufthansa four six kilo.', 'Climbing FL240, Lufthansa 46K']],
    [['ctl', 'Turkish five five two, eee, correction, Turkish five five seven, ııı... hold position, landing traffic.', 'Turkish 552, correction, Turkish 557, hold position, landing traffic'],
      ['bgt1', `${TA}Eee, holding position, Turkish five five seven.`, 'Holding position, Turkish 557']],
    [['ctl', 'Qatari one one niner, eee, contact Istanbul Radar one three two decimal seven, good day.', 'Qatari 119, contact Istanbul Radar 132.7, good day'],
      ['bg6', 'One three two seven, good day, Qatari one one niner.', '132.7, good day, Qatari 119']],
    [['bgt2', `${TA}Sunturk seven two, mmm, established localizer three five left.`, 'Sunturk 72, established localizer 35L'],
      ['ctl', 'Sunturk seven two, eee, continue approach, ııı... contact Tower one one eight decimal three, iyi günler.', 'Sunturk 72, continue approach, contact Tower 118.3, iyi günler']],
    [['ctl', 'All stations, Istanbul Approach, eee, information Lima now current, ııı... QNH one zero one two.', 'All stations, information Lima now current, QNH 1012']],
    [['bg8', '[British accent] Istanbul, Speedbird six seven, say again?', 'Istanbul, Speedbird 67, say again?'],
      ['ctl', 'Speedbird six seven, eee, climb flight level two one zero.', 'Speedbird 67, climb FL210'],
      ['bg8', '[British accent] Two one zero, Speedbird six seven.', 'FL210, Speedbird 67']],
    [['ctl', 'Anatolia five one, ııı... expect ILS runway three four left, eee, number three.', 'Anatolia 51, expect ILS runway 34L, number 3'],
      ['bgt2', `${TA}Eee, expect three four left, Anatolia five one.`, 'Expect 34L, Anatolia 51']],
  ],
  sf: [
    [['bg5', 'NorCal Approach, United fifteen forty-two, level one two thousand, with Kilo.', 'NorCal Approach, United 1542, level 12,000, with Kilo'],
      ['ctl', 'United fifteen forty-two, NorCal Approach, descend and maintain seven thousand.', 'United 1542, NorCal Approach, descend and maintain 7000']],
    [['ctl', 'Alaska three thirty-one, turn right heading three one zero, vectors for the visual.', 'Alaska 331, turn right heading 310, vectors for the visual'],
      ['bg2', 'Right three one zero, Alaska three thirty-one.', 'Right 310, Alaska 331']],
    [['bg7', 'NorCal, Southwest twenty-two eighty, uh, request higher.', 'NorCal, Southwest 2280, request higher'],
      ['ctl', 'Southwest twenty-two eighty, climb and maintain flight level one niner zero.', 'Southwest 2280, climb and maintain FL190']],
    [['ctl', "United six oh four, traffic twelve o'clock, six miles, a Cessna, altitude indicates three thousand five hundred.", "United 604, traffic 12 o'clock, 6 miles, a Cessna, altitude indicates 3500"],
      ['bg4', 'Uh, looking, United six oh four.', 'Looking, United 604']],
    [['bg1', 'Delta eleven eighty-eight, with you, passing four thousand for six.', 'Delta 1188, with you, passing 4000 for 6000'],
      ['ctl', 'Delta eleven eighty-eight, NorCal Departure, radar contact, climb and maintain one one thousand.', 'Delta 1188, NorCal Departure, radar contact, climb and maintain 11,000']],
    [['ctl', 'Alaska seven nineteen, contact Oakland Center one three three point five, good day.', 'Alaska 719, contact Oakland Center 133.5, good day'],
      ['bg8', 'Thirty-three five, Alaska seven nineteen, good day.', '33.5, Alaska 719, good day']],
    [['bg3', 'Southwest forty-one twelve, field in sight.', 'Southwest 4112, field in sight'],
      ['ctl', 'Southwest forty-one twelve, cleared visual approach runway two eight left, contact Tower one one niner point two five.', 'Southwest 4112, cleared visual approach runway 28L, contact Tower 119.25']],
    [['ctl', 'United nine twelve, reduce speed to one eight zero, uh, correction, one seven zero to the marker.', 'United 912, reduce speed to 180, correction, 170 to the marker'],
      ['bg6', 'One seventy to the marker, United nine twelve.', '170 to the marker, United 912']],
    [['ctl', 'Speedbird two eight five, climb and maintain flight level two four zero.', 'Speedbird 285, climb and maintain FL240'],
      ['bg8', '[British accent] Two four zero, Speedbird two eight five.', 'FL240, Speedbird 285']],
    [['bg2', 'NorCal, Alaska five oh one, say again the altimeter?', 'NorCal, Alaska 501, say again the altimeter?'],
      ['ctl', 'Alaska five oh one, altimeter two niner niner two.', 'Alaska 501, altimeter 29.92']],
  ],
};

/**
 * Every clip of a map: [{ id, role, text (spoken, with v4 tags), show (caption) }] (role: a RADIO_VOICES key).
 * ends: [{ icao, ident, landing }] (runwayEndsOf below, or radio-logic.js runwayEnds). Used by the generator and, at run
 * time, for the captions.
 */
export function radioClips(map, ends = []) {
  const S = STATIONS[map];
  if (!S) return [];
  const icao = S.icao, T = S.twr, A = S.app;
  const out = [];
  const add = (id, role, text, show) => out.push({ id, role, text: (VOICE_TAGS[role] || '') + text, show });
  const fq = (f) => sayDigits(f, icao);
  const I = map === 'ist';
  const h = (ist, other) => (I ? ist : other);              // İstanbul's wording (more fillers, a Turkish good-bye)
  // call signs: each controller voice, and the pilot voice of the category (the display-team liveries: fighters)
  const signs = Object.entries(PLAYER_CALLSIGNS[map] || {}).flatMap(([cat, l]) => l.map((c) => [cat, c]));
  for (const c of Object.values(LIVERY_CALLSIGNS)) signs.push(['fighter', c]);
  for (const [cat, c] of signs) {
    const pr = PILOT_ROLE[cat];
    const ctlSay = (I && c.trCtl) || c.say, pilSay = (I && pr !== PILOT_ROLE.airliner && c.tr) || c.say;
    add(`cs_${c.key}_twr`, T, `${ctlSay},`, c.show);
    add(`cs_${c.key}_app`, A, `${ctlSay},`, c.show);
    add(`${pr}cs_${c.key}`, pilotVoice(map, pr), `${pilSay}.`, c.show);
  }
  const D = S.departure, P = S.approach;
  add('dep_a', T, h(`eee, contact ${D.name}, ${fq(D.freq)}, good day.`, `contact ${D.name}, ${fq(D.freq)}, good day.`), `Contact ${D.name} ${D.freq}, good day`);
  add('dep_b', T, h(`ııı... contact Departure, eee, ${fq(D.freq)}, iyi uçuşlar.`, `uh, contact Departure, ${fq(D.freq)}.`), h(`Contact Departure ${D.freq}, iyi uçuşlar`, `Contact Departure ${D.freq}`));
  add('radar_a', A, h(`${D.name}, eee, radar contact, climb flight level one two zero.`, `${D.name}, radar contact, ${icao ? 'climb' : 'climb and maintain'} flight level one two zero.`), `${D.name}, radar contact, ${icao ? 'climb' : 'climb and maintain'} FL120`);
  add('radar_b', A, h(`${D.name}, radar contact, ııı... eee, resume own navigation.`, `${D.name}, radar contact, uh, resume own navigation.`), `${D.name}, radar contact, resume own navigation`);
  for (const [id, say, show] of TRAFFIC) add(id, A, h(TRAFFIC_IST_SAY[id], say), show);
  for (const [k, a] of Object.entries(S.airports)) {
    const lc = k.toLowerCase();
    add(`twr_${lc}_a`, A, h(`${P.name}, eee, contact ${a.tower}, ııı... ${fq(a.twr)}.`, `${P.name}, contact ${a.tower}, ${fq(a.twr)}.`), `${P.name}, contact ${a.tower} ${a.twr}`);
    add(`twr_${lc}_b`, A, h(`ııı... contact ${a.tower} now, ${fq(a.twr)}, eee, iyi günler.`, `uh, contact ${a.tower} now, ${fq(a.twr)}, good day.`), h(`Contact ${a.tower} ${a.twr}, iyi günler`, `Contact ${a.tower} ${a.twr}, good day`));
    add(`vac_${lc}_a`, T, h(`eee, vacate left when able, ııı... contact Ground, ${fq(a.gnd)}.`, `vacate left when able, contact Ground, ${fq(a.gnd)}.`), `Vacate left when able, contact Ground ${a.gnd}`);
    add(`vac_${lc}_b`, T, h(`ııı... vacate at the next available, eee, Ground ${fq(a.gnd)}, iyi günler.`, `uh, vacate at the next available, Ground ${fq(a.gnd)}, good day.`), h(`Vacate at the next available, Ground ${a.gnd}, iyi günler`, `Vacate at the next available, Ground ${a.gnd}, good day`));
  }
  const idents = new Set();
  for (const e of ends) {
    const a = S.airports[e.icao];
    if (!a) continue;
    const rw = sayRunway(e.ident);
    idents.add(e.ident);
    add(toClipId(e.icao, e.ident, 'a'), T, h(`${a.tower}, eee, wind calm, runway ${rw}, ııı... cleared for takeoff.`, `${a.tower}, wind calm, runway ${rw}, cleared for takeoff.`), `${a.tower}, wind calm, runway ${e.ident}, cleared for takeoff`);
    add(toClipId(e.icao, e.ident, 'b'), T, h(`${a.tower}, ııı... runway ${rw}, wind calm, mmm, cleared for takeoff.`, `${a.tower}, uh, runway ${rw}, wind calm, cleared for takeoff.`), `${a.tower}, runway ${e.ident}, wind calm, cleared for takeoff`);
    if (e.landing === false) continue;
    add(ldClipId(e.icao, e.ident, 'a'), T, h(`${a.tower}, eee, runway ${rw}, wind calm, ııı... cleared to land.`, `${a.tower}, runway ${rw}, wind calm, cleared to land.`), `${a.tower}, runway ${e.ident}, wind calm, cleared to land`);
    add(ldClipId(e.icao, e.ident, 'b'), T, h(`${a.tower}, wind calm, ııı... runway ${rw}, cleared to land, eee, number one.`, `${a.tower}, wind calm, runway ${rw}, cleared to land, uh, number one.`), `${a.tower}, wind calm, runway ${e.ident}, cleared to land, number one`);
  }
  for (const p of Object.values(PILOT_ROLE)) {
    const v = pilotVoice(map, p);
    for (const [id, say, show] of PILOT(map, p)) add(p + id.slice(1), v, say, show);      // p_clr_to_a → pa_clr_to_a
    // (a helicopter reads back without the runway; İstanbul's fighter pilot reads it in Turkish: "üç dört sol")
    if (p !== PILOT_ROLE.helicopter) for (const ident of idents) add(`${p}_${runwayClipId(ident)}`, v, `${I && p === PILOT_ROLE.fighter ? sayRunwayTr(ident) : sayRunway(ident)},`, ident);
  }
  (BACKGROUND[map] || []).forEach((ex, i) => ex.forEach(([role, say, show], j) => {
    out.push({ id: `bg${i + 1}_${j + 1}`, role: role === 'ctl' ? A : role, text: (role === 'ctl' ? VOICE_TAGS[A] : '') + say, show });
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

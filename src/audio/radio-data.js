// ATC radio phrase table (src/audio/radio.js plays it, tools/audio/gen_radio.py renders it with ElevenLabs TTS).
//
// Everything said here is fictional: the player's call signs ("Gökyüzü 123", "Hawk 11", "Rotor 21"), the background
// traffic's call signs and every frequency. Station names are the descriptive names of the places on the maps. The
// phraseology follows ICAO Doc 4444 / Doc 9432 (İstanbul) and FAA JO 7110.65 (San Francisco: "point", "three").
// Voices are ElevenLabs premade voices (no clone of a real person); docs/audio/ses-plani.md.
//
// A message is a list of clip parts said one after the other on one transmission ("Gökyüzü 123" · "Istanbul Tower" ·
// "wind calm" · "runway three four left" · "cleared for takeoff"): the parts are split where a controller pauses (at the
// commas), so the joins sound like a normal delivery. Clip files: assets/audio/radio_<map>/<id> (manifest + M4A as every
// other sound).

export const RADIO_VOICES = {
  // role → [ElevenLabs premade voice id, name]
  ctl_ist: ['JBFqnCBsd6RMkjVDRZzb', 'George'],      // İstanbul controllers (British English)
  ctl_sf: ['iP95p4xoKVk53GoZ742B', 'Chris'],        // Bay Area controllers (American English)
  pilot: ['nPczCjzI2devNBz1zQrb', 'Brian'],         // the player's pilot (read-backs)
  bg1: ['CwhRBWXzGAHq8TQ4Fs17', 'Roger'],           // background pilots
  bg2: ['Xb7hH8MSUJpSbSDYk0k2', 'Alice'],
  bg3: ['bIHbv24MWmeRgasZH58o', 'Will'],
  bg4: ['XrExE9yKIg1WjnnlVkGX', 'Matilda'],
};

/** Player call signs by aircraft category (spoken form for the TTS in `say`). */
export const CALLSIGNS = {
  airliner: { id: 'cs_air', text: 'Gökyüzü 123', say: 'Gokyoozoo one two three' },
  fighter: { id: 'cs_ftr', text: 'Hawk 11', say: 'Hawk one one' },
  helicopter: { id: 'cs_helo', text: 'Rotor 21', say: 'Rotor two one' },
};

// Stations per map. tower / ground per airport (ICAO), departure / approach shared. Frequencies are fictional.
export const STATIONS = {
  ist: {
    ctl: 'ctl_ist', icao: true,
    departure: { name: 'Istanbul Departure', freq: '127.2' },
    approach: { name: 'Istanbul Approach', freq: '120.5' },
    airports: {
      LTFM: { tower: 'Istanbul Tower', twr: '118.3', gnd: '121.85' },
      LTFJ: { tower: 'Sabiha Tower', twr: '119.15', gnd: '121.7' },
      LTBA: { tower: 'Ataturk Tower', twr: '118.95', gnd: '121.65' },
    },
  },
  sf: {
    ctl: 'ctl_sf', icao: false,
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
/** Digits as a controller says them: ICAO "niner", "tree" is not used by these voices (plain "three" reads clearer). */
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

// Fixed phrases of the controller (c) and of the player's pilot (p). {dep} etc. are filled per map / airport below.
const C_FIXED = {
  wind_calm: 'wind calm',
  clr_to: 'cleared for takeoff',
  clr_land: 'cleared to land',
  radar: 'radar contact, resume own navigation',
  rcont: 'continue approach, number one',
  trf1: "traffic, two o'clock, eight miles, opposite direction, one thousand feet above",
  trf2: "traffic, ten o'clock, five miles, crossing left to right, two thousand feet below",
  trf3: "traffic, eleven o'clock, twelve miles, same direction, slower, one thousand feet below",
  trf4: 'no reported traffic in your vicinity',
};
const P_FIXED = {
  p_clr_to: 'cleared for takeoff',
  p_clr_land: 'cleared to land',
  p_dep: 'over to departure, good day',
  p_twr: 'over to tower',
  p_wilco: 'wilco',
  p_roger: 'roger',
  p_look: 'looking out',
  p_insight: 'traffic in sight',
};

// Background traffic: short exchanges on the frequency (fictional airline call signs). [voice role, text]
export const BACKGROUND = {
  ist: [
    [['bg1', 'Istanbul Approach, Lale two one five, descending flight level one two zero, information Kilo.'],
      ['ctl', 'Lale two one five, Istanbul Approach, descend to six thousand feet, QNH one zero one three.']],
    [['ctl', 'Kartal eight four, turn left heading two seven zero, reduce speed two hundred and twenty knots.'],
      ['bg2', 'Left heading two seven zero, speed two twenty, Kartal eight four.']],
    [['bg3', 'Approach, Pelikan three zero one, request direct to the field.'],
      ['ctl', 'Pelikan three zero one, proceed direct, descend at your discretion.']],
    [['ctl', 'Kuzey four six, climb flight level two four zero.'],
      ['bg4', 'Climbing flight level two four zero, Kuzey four six.']],
    [['bg1', 'Lale five five two, ready for departure.'],
      ['ctl', 'Lale five five two, hold position, landing traffic on short final.']],
    [['ctl', 'Kartal one one niner, contact Istanbul Radar one three two decimal seven, good day.'],
      ['bg2', 'One three two decimal seven, good day, Kartal one one niner.']],
    [['bg3', 'Pelikan seven two, established localizer.'],
      ['ctl', 'Pelikan seven two, descend with the glide path, contact Tower one one eight decimal three.']],
    [['ctl', 'All stations, Istanbul Approach, information Lima now current, QNH one zero one two.']],
  ],
  sf: [
    [['bg1', 'NorCal Approach, Seagull four zero niner, level one two thousand, with information Kilo.'],
      ['ctl', 'Seagull four zero niner, NorCal Approach, descend and maintain seven thousand.']],
    [['ctl', 'Bayline two one seven, turn right heading three one zero, vectors for the visual.'],
      ['bg2', 'Right three one zero, Bayline two one seven.']],
    [['bg3', 'NorCal, Pacific Star eight eight, request higher.'],
      ['ctl', 'Pacific Star eight eight, climb and maintain flight level one niner zero.']],
    [['ctl', 'Seagull one five two, traffic twelve o\'clock, six miles, a Cessna, altitude indicates three thousand five hundred.'],
      ['bg4', 'Looking, Seagull one five two.']],
    [['bg1', 'Bayline six six, with you, passing four thousand for six.'],
      ['ctl', 'Bayline six six, NorCal Departure, radar contact, climb and maintain one one thousand.']],
    [['ctl', 'Pacific Star three one, contact Oakland Center one three three point five, good day.'],
      ['bg2', 'Thirty-three five, Pacific Star three one, good day.']],
    [['bg3', 'Seagull seven zero, field in sight.'],
      ['ctl', 'Seagull seven zero, cleared visual approach runway two eight left, contact Tower one one niner point two five.']],
    [['ctl', 'Bayline four four two, reduce speed to one eight zero, then one seven zero to the marker.'],
      ['bg4', 'One eighty, then one seventy to the marker, Bayline four four two.']],
  ],
};

/**
 * Every clip of a map: [{ id, role, text }] (role: a RADIO_VOICES key). runwayIdents: the runway end idents of the
 * map (data/<map>/runways.json). Used by the generator and, at run time, to know which clip ids exist.
 */
export function radioClips(map, runwayIdents = []) {
  const S = STATIONS[map];
  if (!S) return [];
  const icao = S.icao;
  const ctl = S.ctl;
  const out = [];
  const add = (id, role, text) => out.push({ id, role, text });
  for (const cs of Object.values(CALLSIGNS)) { add(cs.id, ctl, cs.say); add('p_' + cs.id, 'pilot', cs.say); }
  add('stn_dep', ctl, S.departure.name);
  add('stn_app', ctl, S.approach.name);
  add('dep_contact', ctl, `contact ${S.departure.name}, ${sayDigits(S.departure.freq, icao)}, good day`);
  for (const [icaoId, a] of Object.entries(S.airports)) {
    const k = icaoId.toLowerCase();
    add(`stn_${k}`, ctl, a.tower);
    add(`twr_contact_${k}`, ctl, `contact ${a.tower}, ${sayDigits(a.twr, icao)}`);
    add(`vacate_${k}`, ctl, `vacate when able, contact Ground, ${sayDigits(a.gnd, icao)}`);
  }
  for (const [id, t] of Object.entries(C_FIXED)) add(id, ctl, t);
  for (const [id, t] of Object.entries(P_FIXED)) add(id, 'pilot', t);
  for (const ident of [...new Set(runwayIdents)]) {
    add(runwayClipId(ident), ctl, `runway ${sayRunway(ident)}`);
    add('p_' + runwayClipId(ident), 'pilot', `runway ${sayRunway(ident)}`);
  }
  (BACKGROUND[map] || []).forEach((ex, i) => ex.forEach(([role, text], j) => add(`bg${i + 1}_${j + 1}`, role === 'ctl' ? ctl : role, text)));
  return out;
}

/** Runway end idents of a parsed runways.json. */
export function runwayIdentsOf(runways) {
  const ids = [];
  for (const a of (runways && runways.airports) || []) for (const r of a.runways || []) for (const e of r.ends || []) if (e.ident) ids.push(e.ident);
  return ids;
}

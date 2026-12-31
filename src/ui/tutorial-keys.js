// Platform- and device-aware key labels for the onboarding UI (tutorial card, key card, hints, crash tips).
// Keyboard labels follow src/flight/input.js: the throttle / collective is Shift / Z on macOS (Ctrl works there
// too, but Ctrl + an arrow key switches desktops) and X / Z on Windows / Linux (Ctrl+W closes the tab there). With a standard-mapping gamepad connected the
// gamepad controls are shown instead (same mapping as input.js). On phones / tablets (touch controls, src/ui/touch.js)
// the chips name the on-screen controls ("Gaz sürgüsü", "TAKIM") and the sentences say what to do with them
// ("gaz sürgüsünü yukarı it", "sol çubuğu geri çek"); those labels are per aircraft category (collective, ASKIDA TUT, PEDAL).
//
// Text templates use {Label} for an inline key chip (rendered by richText() in util.js), e.g. "{X} tuşunu basılı tut".
// Flags: k.kb (keyboard: digit presets such as {9} exist), k.pad (gamepad), k.touch (on-screen controls).
import { IS_MAC } from '../core/platform.js';
import { pitchInverted } from '../core/settings.js';
import { $t } from '../i18n/index.js';

const KB = {
  thrUp: IS_MAC ? 'Shift' : 'X', thrDown: 'Z',
  pitchDown: 'W', pitchUp: 'S', rollLeft: 'A', rollRight: 'D', yawLeft: 'Q', yawRight: 'E',
  gear: 'G', flapsDown: 'F', flapsUp: 'V', speedbrake: 'K', reverser: 'N', autopilot: 'O', brake: $t('B / Boşluk'),
  camera: 'C', view: 'T', help: 'F1', reset: 'R', pause: 'P', menu: 'Tab', preset: '9', presetMax: '0',
  // pairs shown as one chip group
  thr: IS_MAC ? 'Shift / Z' : 'X / Z', pitch: 'W / S', roll: 'A / D', yaw: 'Q / E', flaps: 'F / V', stick: 'W A S D',
};
const PAD = {
  thrUp: 'RT', thrDown: 'LT',
  pitchDown: $t('Sol çubuk ↑'), pitchUp: $t('Sol çubuk ↓'), rollLeft: $t('Sol çubuk ←'), rollRight: $t('Sol çubuk →'),
  yawLeft: 'LB', yawRight: 'RB', gear: 'D-pad ↑', flapsDown: 'B', flapsUp: 'X', speedbrake: 'D-pad ↓', reverser: 'L3',
  autopilot: 'D-pad ←', brake: 'A', camera: 'Y', view: 'R3', help: 'F1', reset: 'Back', pause: 'Start', menu: 'Tab',
  preset: null, presetMax: null,
  thr: 'RT / LT', pitch: $t('Sol çubuk ↕'), roll: $t('Sol çubuk ↔'), yaw: 'LB / RB', flaps: 'B / X', stick: $t('Sol çubuk'),
};
// on-screen controls (labels as printed on the buttons of src/ui/touch.js)
function touchLabels(cat) {
  const heli = cat === 'helicopter';
  return {
    thrUp: heli ? $t('Kolektif ▲') : $t('Gaz ▲'), thrDown: heli ? $t('Kolektif ▼') : $t('Gaz ▼'),
    pitchDown: $t('Çubuk ↑'), pitchUp: $t('Çubuk ↓'), rollLeft: $t('Çubuk ←'), rollRight: $t('Çubuk →'),
    yawLeft: heli ? '◀ PEDAL' : $t('Çubuk ←'), yawRight: heli ? 'PEDAL ▶' : $t('Çubuk →'),
    gear: $t('TAKIM'), flapsDown: 'FLAP ▼', flapsUp: 'FLAP ▲', speedbrake: $t('H.FREN'), reverser: 'REV', autopilot: heli ? $t('ASKIDA TUT') : 'AP',
    brake: $t('FREN'), camera: $t('KAMERA'), view: $t('KOKPİT'), help: $t('❚❚ → Kontroller'), reset: $t('❚❚ → Yeniden başla'), pause: '❚❚', menu: $t('❚❚ → Ana menü'),
    preset: null, presetMax: null,
    thr: heli ? $t('Kolektif sürgüsü') : $t('Gaz sürgüsü'), pitch: $t('Çubuk ↕'), roll: $t('Çubuk ↔'), yaw: heli ? 'PEDAL' : $t('Çubuk ↔'), flaps: 'FLAP ▲ / FLAP ▼', stick: $t('Sol çubuk'),
  };
}

// gamepad phrases that are not "press the <button>" (sticks, triggers)
const PAD_HOLD = {
  thrUp: $t('{RT} tetiğini basılı tut'), thrDown: $t('{LT} tetiğini basılı tut'),
  pitchUp: $t('sol çubuğu geri çek'), pitchDown: $t('sol çubuğu ileri it'), rollLeft: $t('sol çubuğu sola it'), rollRight: $t('sol çubuğu sağa it'),
  pitch: $t('sol çubuğu ileri / geri oynat'), roll: $t('sol çubuğu sağa / sola it'), stick: $t('sol çubuğu oynat'),
};
const PAD_PRESS = { thrUp: $t('{RT} tetiğine bas'), thrDown: $t('{LT} tetiğine bas') };
function touchHold(cat) {
  const lever = cat === 'helicopter' ? $t('kolektif sürgüsünü') : $t('gaz sürgüsünü');
  return {
    thrUp: $t`${lever} yukarı it`, thrDown: $t`${lever} aşağı çek`,
    pitchUp: $t('sol çubuğu geri (aşağı) çek'), pitchDown: $t('sol çubuğu ileri (yukarı) it'), rollLeft: $t('sol çubuğu sola it'), rollRight: $t('sol çubuğu sağa it'),
    pitch: $t('sol çubuğu ileri / geri oynat'), roll: $t('sol çubuğu sağa / sola it'), stick: $t('sol çubuğu oynat'),
    yawLeft: cat === 'helicopter' ? $t('pedal şeridini sola kaydır') : $t('yerde sol çubuğu sola it'),
    yawRight: cat === 'helicopter' ? $t('pedal şeridini sağa kaydır') : $t('yerde sol çubuğu sağa it'),
    yaw: cat === 'helicopter' ? $t('pedal şeridini sola / sağa kaydır') : $t('yerde sol çubuğu sola / sağa it'),
  };
}

// with the nose control turned round (settings) the other key raises it
const TURNED = { pitchUp: 'pitchDown', pitchDown: 'pitchUp' };
const real = (a) => (TURNED[a] && pitchInverted() ? TURNED[a] : a);

function build(device, cat) {
  const pad = device === 'pad', touch = device === 'touch';
  const L = touch ? touchLabels(cat) : pad ? PAD : KB;
  const HOLD = touch ? touchHold(cat) : PAD_HOLD;
  const name = (a) => { a = real(a); return a === 'pitch' && !pad && !touch && pitchInverted() ? `${KB.pitchUp} / ${KB.pitchDown}` : touch ? (a in L ? L[a] : a) : L[a] ?? KB[a] ?? a; };
  const k = {
    device, pad, touch, kb: !pad && !touch, mac: IS_MAC,
    get inverted() { return pitchInverted(); },
    /** Chip label(s) for an action ("X", "Shift / Z", "D-pad ↑", "TAKIM"). */
    label: name,
    /** "{X} tuşunu basılı tut" / "{RT} tetiğini basılı tut" / "sol çubuğu geri çek" / "gaz sürgüsünü yukarı it". */
    hold(a) {
      a = real(a);
      if (touch) return HOLD[a] || $t`{${L[a] ?? a}} düğmesini basılı tut`;
      if (pad) return PAD_HOLD[a] || $t`{${L[a]}} düğmesini basılı tut`;
      return $t`${orList(L[a])} tuşunu basılı tut`;
    },
    /** "{G} tuşuna bas" / "{D-pad ↑} düğmesine bas" / "{TAKIM} düğmesine dokun". */
    press(a) {
      a = real(a);
      if (touch) return HOLD[a] || $t`{${L[a] ?? a}} düğmesine dokun`;
      if (pad) return PAD_PRESS[a] || PAD_HOLD[a] || $t`{${L[a]}} düğmesine bas`;
      return $t`${orList(L[a])} tuşuna bas`;
    },
    /** Inline chip(s) for an action: "{X}" or "{B} / {Boşluk}". */
    chip: (a) => chipList(name(a)),
  };
  return k;
}
// "B / Boşluk" → "{B} ya da {Boşluk}" in sentences (either key does it), "{B} / {Boşluk}" as a chip group
const orList = (lbl) => String(lbl || '').split(/\s+\/\s+/).map((x) => `{${x}}`).join($t(' ya da '));
const chipList = (lbl) => String(lbl || '').split(/\s+\/\s+/).map((x) => `{${x}}`).join(' / ');

const SETS = new Map();
/** Key label set for the current device ('kb' | 'pad' | 'touch'); touch labels depend on the aircraft category. */
export function keySet(device, category = 'airliner') {
  const d = device === 'pad' || device === 'touch' ? device : 'kb';
  const cat = d === 'touch' && (category === 'fighter' || category === 'helicopter') ? category : d === 'touch' ? 'airliner' : '';
  const key = `${d}:${cat}`;
  if (!SETS.has(key)) SETS.set(key, build(d, cat));
  return SETS.get(key);
}

/** The 5–6 essential controls per aircraft category for the opening key card: [chip labels, Turkish caption].
 *  rudder: the flight needs it (a crosswind landing); on touch there is none in the air. */
export function essentialKeys(category, device, { rudder = false } = {}) {
  const k = keySet(device, category), l = k.label;
  if (category === 'helicopter') {
    return [[l('thr'), $t('Kolektif ↑ ↓')], [l('pitch'), 'Cyclic ↑ ↓'], [l('roll'), 'Cyclic ← →'],
      [l('yaw'), $t('Pedal')], [l('autopilot'), $t('Askıda tut')], [l('camera'), $t('Kamera')]];
  }
  if (category === 'fighter') {
    return [[l('thr'), k.touch ? $t('Gaz · MIL’i geçince art yakıcı') : k.pad ? $t('Gaz · 2. çekiş: art yakıcı') : $t('Gaz · 2. basış: art yakıcı')], [l('pitch'), $t('Burun ↓ / ↑')], [l('roll'), $t('Yatış')],
      [l('gear'), $t('İniş takımı')], [l('speedbrake'), $t('Hava freni')], [l('camera'), $t('Kamera')]];
  }
  return [[l('thr'), k.touch ? $t('Gaz · IDLE altı: ters itki') : $t('Gaz ↑ / ↓')], [l('pitch'), $t('Burun ↓ / ↑')], [l('roll'), $t('Yatış')], ...(rudder && !k.touch ? [[l('yaw'), $t('Dümen')]] : []),
    [l('gear'), $t('İniş takımı')], [l('flaps'), $t('Flap ↓ / ↑')], [l('autopilot'), $t('Otopilot')]];
}

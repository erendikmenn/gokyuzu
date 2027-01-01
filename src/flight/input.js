// Player input (P1): keyboard (KeyboardEvent.code, layout independent, Mac friendly) + standard-mapping gamepad.
//
//   createInput(target = window) -> { state, update(dt), on(action, cb), bindings, setAircraft(spec), setThrottle(v), easeThrottle(rate) }
//   state: { pitch, roll, yaw /* -1..1, + = nose up / roll right / yaw right */, throttle /* 0..1 lever; helicopter:
//            collective */, brake /* 0..1 */ }
//
// Keyboard axes ramp toward ±1 while held (a tap = small correction, a long hold = full deflection) and return quickly
// when released. The throttle lever moves at a constant rate while a throttle key is held; fighters have an
// afterburner detent at spec.abDetent: the lever stops at MIL and a fresh press of the throttle-up key goes into
// afterburner (and a fresh press of throttle-down leaves it). Digit keys are lever presets.
// Brakes are analog: B / Space ramp the pressure up while held. Fighters in the air: Space (and the pad's A) is the
// flare key instead (state.flare while held, a press that began in the air; src/app/flares.js), B stays the brake.
// Map: J opens / closes the navigation map (src/ui/map.js; M = mute, H = HUD are taken; J sits between them on the
// home row and has the same label on the US and Turkish Q layouts). Esc closes the map before it can pause.
// Direct cameras: Alt / Option + 1 … 7 fire on('cameraSelect', (id) => …) with the camera id (src/ui/camera-modes.js).
// Emergency: I fires 'emergency' (failures, CONTRACTS-SF.md §12: fire handle, alternate gear, APU, relight — the model picks
// the next useful item); it is also handed to window.__game.flight.command() here (the host routes only the classic
// system actions; the model ignores a second call in the same frame).
// Throttle sync: when the flight model publishes `pendingThrottle` (after a reset or an autopilot disconnect) the lever
// adopts it (window.__game.flight, or call setThrottle()).
// Touch source (phones / tablets, src/ui/touch.js): the on-screen stick, pedals and tilt write absolute axes into
// `input.touch` (added to the keyboard / gamepad axes), the throttle slider sets the lever with setTouchLever() (the
// slider handles the AB detent and the reverse range itself) and the buttons call trigger(action). setTouchMode(true)
// switches `bindings` (F1 help) to the touch controls. `kind` is the input device used last: 'kb' | 'pad' | 'touch'.
// No DOM access beyond addEventListener on `target`: safe to construct in Node with target = null.
import { IS_MAC } from '../core/platform.js';
import { pitchInverted } from '../core/settings.js';
import { CAMERA_ORDER, CAMERA_NAMES, CAMERA_KEY_MOD, cameraForDigit } from '../ui/camera-modes.js';   // direct camera keys
import { $t } from '../i18n/index.js';

// keyboard ramp rates (full deflection per second) per aircraft category: fighters ramp roll slower (their roll-rate
// command reaches 240-310°/s), helicopters get a gentler cyclic
const PRESS_RATES = {
  airliner: { pitch: 1.8, roll: 3.0, yaw: 3 },
  fighter: { pitch: 1.6, roll: 1.8, yaw: 3 },
  helicopter: { pitch: 1.5, roll: 2.0, yaw: 2.5 },
};
const AXIS_RELEASE_RATE = 7;
const AXIS_REVERSE_RATE = 10;

const THROTTLE_RATE = 0.45;          // lever travel per second (fixed wing)
const COLLECTIVE_RATE = 0.35;        // helicopter collective travel per second
const BRAKE_RATE = 4, BRAKE_RELEASE = 8;
const DEADZONE = 0.12;
const LONG_PRESS = 0.4;              // s: holding the speedbrake key this long makes it momentary

const AXES = {
  pitchUp: ['KeyS', 'ArrowDown'],           // pull back: nose up
  pitchDown: ['KeyW', 'ArrowUp'],
  rollLeft: ['KeyA', 'ArrowLeft'],
  rollRight: ['KeyD', 'ArrowRight'],
  yawLeft: ['KeyQ'],
  yawRight: ['KeyE'],
  throttleUp: ['ShiftLeft', 'ShiftRight', 'KeyX', 'Equal', 'NumpadAdd'],
  // Ctrl only on macOS: on Windows/Linux Ctrl+W (with W = nose down) closes the tab (src/core/platform.js)
  throttleDown: [...(IS_MAC ? ['ControlLeft', 'ControlRight'] : []), 'KeyZ', 'Minus', 'NumpadSubtract'],
  brake: ['KeyB', 'Space'],
};

const ACTION_KEYS = {
  KeyG: 'gear', KeyF: 'flapsDown', KeyV: 'flapsUp', KeyK: 'speedbrake', KeyN: 'reverser', KeyU: 'canopy',
  KeyL: 'lights', KeyO: 'autopilot', KeyJ: 'map', KeyI: 'emergency',
  KeyC: 'camera', Period: 'camera', Comma: 'cameraPrev', KeyT: 'view', KeyY: 'lookBack',
  KeyR: 'reset', KeyP: 'pause', Escape: 'pause', KeyH: 'hud', KeyM: 'mute', F1: 'help', Slash: 'help', IntlRo: 'help',
  Tab: 'menu', F2: 'refuel', F3: 'refuelPilot', F4: 'refuelFilm',
};

// standard gamepad
const GP = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16 };
const GP_ACTIONS = {
  [GP.B]: 'flapsDown', [GP.X]: 'flapsUp', [GP.Y]: 'camera', [GP.BACK]: 'reset', [GP.START]: 'pause',
  [GP.L3]: 'reverser', [GP.R3]: 'view', [GP.UP]: 'gear', [GP.DOWN]: 'speedbrake', [GP.LEFT]: 'autopilot', [GP.RIGHT]: 'hud',
  [GP.HOME]: 'help',
};
const GP_ACTION_LIST = Object.entries(GP_ACTIONS).map(([b, a]) => [Number(b), a]);

const DIGITS = {};
for (let i = 0; i <= 9; i++) { DIGITS[`Digit${i}`] = i; DIGITS[`Numpad${i}`] = i; }

// Windows / Linux: with Ctrl these are the browser's (reload, page zoom). Not the others: a player who takes Ctrl for the throttle holds it while
// flying (src/ui/hints.js), and Ctrl + F / P / 1 … 9 / W / S / D would open the find bar, the printer, another tab, … over the flight.
const BROWSER_KEYS = new Set(['KeyR', 'Digit0', 'Numpad0', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract']);
const HANDLED = new Set([...Object.values(AXES).flat(), ...Object.keys(ACTION_KEYS), ...Object.keys(DIGITS)]);
// Punctuation keys go by the character they type, not by their position (letters, digits, arrows and modifiers stay
// layout independent, by e.code): on the Turkish Q layout "." is the Slash key (it opened the help instead of the next
// camera), "," is Backslash (nothing), ç / ö sit on Period / Comma (they switched cameras), "-" is Equal (it raised the
// throttle) and "*" / "?" are Minus (throttle down, and the help). A press without a character (synthetic presses from
// the on-screen buttons, dead keys) keeps its position.
const PUNCT = new Set(['Minus', 'Equal', 'Comma', 'Period', 'Slash', 'Backslash', 'IntlRo', 'IntlBackslash', 'IntlYen', 'BracketLeft', 'BracketRight', 'Semicolon', 'Quote', 'Backquote']);
const BY_CHAR = { '-': 'Minus', _: 'Minus', '=': 'Equal', '+': 'Equal', '.': 'Period', '>': 'Period', ',': 'Comma', '<': 'Comma', '/': 'Slash', '?': 'Slash' };
/** The code a key press stands for (see PUNCT); 'Unbound' for punctuation the game does not use. */
export function logicalCode(e) {
  const code = e.code, k = e.key;
  if (!PUNCT.has(code) || typeof k !== 'string' || k.length !== 1) return code;
  return BY_CHAR[k] || 'Unbound';
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function rampAxis(value, target, dt, pressRate) {
  let rate;
  if (target === 0) rate = AXIS_RELEASE_RATE;
  else if (value * target < 0) rate = AXIS_REVERSE_RATE;
  else rate = pressRate;
  const d = target - value;
  const step = rate * dt;
  return Math.abs(d) <= step ? target : value + Math.sign(d) * step;
}

function deadzone(v) {
  const a = Math.abs(v);
  if (a < DEADZONE) return 0;
  const x = (a - DEADZONE) / (1 - DEADZONE);
  return Math.sign(v) * (0.35 * x + 0.65 * x * x * x); // expo: fine control near center
}

export function createInput(target = globalThis.window) {
  const down = new Set();
  const handlers = {};
  const state = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, flare: false, synced: 0 };   // synced: how often the game moved the lever (syncFromModel)
  const kb = { pitch: 0, roll: 0, yaw: 0, brake: 0 };
  const gpPrev = [];
  let gamepadConnected = false, padActions = () => true;
  const padKnown = [];              // by index: what each pad was last seen doing (choosePad); wait: a stick axis that rests at an end (readGamepad)
  let padStd = true, padUsed = null;   // whether the pads with the standard layout fly, or the others / the one of them that does
  let padSeen = false, padPollT = 0;   // a pad has been seen (per-frame polling) / seconds to the next probe
  let mode = 'airliner';            // 'airliner' | 'fighter' | 'helicopter'
  let detent = null;                // afterburner detent (fighters)
  let abArmed = false;              // fresh throttle-up press at the detent → allowed into AB
  let milArmed = false;             // fresh throttle-down press at the detent → allowed out of AB
  let speedbrakeDownAt = -1, brakeHeld = false, clock = 0;
  let gpTriggerIdle = true;
  let easing = 0;                   // lever travel per second back to idle (easeThrottle); any pilot input on the lever ends it
  const touch = { pitch: 0, roll: 0, yaw: 0, brake: 0, flare: false };   // touch source: absolute axes (src/ui/touch.js)
  let flaresOn = false, airborne = false, spaceFlare = false, padFlare = false, flareTap = false;   // flareTap: a press shorter than a frame still counts   // flare key (fighters, in the air)
  const flareKey = () => flaresOn && airborne;
  let touchMode = false;
  let lastKind = 'kb';

  const fire = (action, arg) => {
    for (const cb of handlers[action] || []) { try { cb(arg); } catch (e) { console.error(e); } }
    if (action === 'emergency') {
      const f = globalThis.__game && (globalThis.__game.view || globalThis.__game.flight);   // (sim split: a command through the FlightView)
      if (f && f.command) { try { f.command('emergency'); } catch (e) { console.error(e); } }
    }
  };
  const any = (codes) => codes.some((c) => down.has(c));

  function setLever(v) {
    state.throttle = clamp(v, 0, 1);
    abArmed = false; milArmed = false; easing = 0;
  }

  /** Move the lever by d, honouring the afterburner detent. */
  function moveLever(d) {
    easing = 0;
    let v = state.throttle + d;
    if (detent != null) {
      const at = Math.abs(state.throttle - detent) < 1e-6;
      if (d > 0 && state.throttle <= detent && v > detent && !(at && abArmed)) v = detent;
      if (d < 0 && state.throttle >= detent && v < detent && !(at && milArmed)) v = detent;
    }
    state.throttle = clamp(v, 0, 1);
  }

  const pressedAs = new Map();   // physical code → the code it pressed (logicalCode): its keyup releases the same one
  function onKeyDown(e) {
    if (e.metaKey) return;          // leave Cmd shortcuts to the browser / OS
    if (e.code === 'F4' && (e.altKey || e.ctrlKey)) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
    const code = pressedAs.get(e.code) || logicalCode(e);
    if (!IS_MAC && e.ctrlKey && !e.altKey && BROWSER_KEYS.has(code) && !down.has(code)) return;   // (Ctrl + Alt: AltGr; a key held before Ctrl stays the game's)
    const isHelpKey = e.key === '?';
    if (HANDLED.has(code) || isHelpKey) e.preventDefault();
    const fresh = !down.has(code);
    down.add(code);
    pressedAs.set(e.code, code);
    if (e.repeat || !fresh) return;
    if (code === 'Space') { spaceFlare = flareKey(); if (spaceFlare) flareTap = true; }   // (a press that began on the runway stays the brake)
    if (e.isTrusted !== false) lastKind = 'kb';   // (synthetic presses from on-screen buttons do not count)
    // afterburner detent: a new press at the detent passes through it
    if (detent != null && Math.abs(state.throttle - detent) < 1e-6) {
      if (AXES.throttleUp.includes(code)) abArmed = true;
      if (AXES.throttleDown.includes(code)) milArmed = true;
    }
    if (isHelpKey && code !== 'Slash' && code !== 'IntlRo') fire('help');
    // direct camera keys: Alt / Option + 1 … 7 → 'cameraSelect' with the camera id (src/ui/camera-modes.js); with Alt
    // the digit is not a throttle preset
    if (e.altKey && code in DIGITS) {
      const cam = cameraForDigit(DIGITS[code]);
      if (cam) fire('cameraSelect', cam);
      return;
    }
    const action = ACTION_KEYS[code];
    if (action) {
      if (action === 'speedbrake') speedbrakeDownAt = clock;
      fire(action, action === 'reset' ? 'keyboard' : undefined);
    }
    // An overlay may release control to this handler when the game is paused.
    // Keep the duel trigger out of the throttle presets even under F1 or the map.
    if (code in DIGITS && !(DIGITS[code] === 1 && extraBindings.has('duel'))) setLever(presetFor(DIGITS[code]));
  }

  function onKeyUp(e) {
    const code = pressedAs.get(e.code) || logicalCode(e);
    pressedAs.delete(e.code);
    const held = down.delete(code);
    if (code === 'Space') spaceFlare = false;
    // macOS does not send keyup for keys released while Cmd is held
    if (e.code === 'MetaLeft' || e.code === 'MetaRight') releaseAll();   // (Cmd + Space: the flare key too)
    // (only of a press that was the game's: a button of an open panel is pressed when Space is let go)
    if (held && HANDLED.has(code)) e.preventDefault();
    if (ACTION_KEYS[code] === 'speedbrake') releaseSpeedbrake(false);
  }
  function releaseSpeedbrake(interrupted) {
    if (speedbrakeDownAt < 0) return;
    speedbrakeDownAt = -1;
    const stow = brakeHeld || interrupted;
    brakeHeld = false;
    if (stow) fire('speedbrakeRelease');
  }
  const releaseAll = () => { down.clear(); pressedAs.clear(); spaceFlare = false; releaseSpeedbrake(true); };

  if (target && target.addEventListener) {
    target.addEventListener('gamepadconnected', () => { padSeen = true; });
    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('blur', releaseAll);
    const doc = target.document;
    if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', () => { if (doc.hidden) releaseAll(); });
  }

  /** Lever preset for a digit key: 1..9 = 10..90 % (fighters: 1..9 up to MIL), 0 = 100 % (TOGA / max AB). */
  function presetFor(d) {
    if (d === 0) return 1;
    if (detent != null) return (d / 9) * detent;
    return d / 10;
  }

  /** Which of the connected ones flies. Pads with the browser's standard layout and the others (joysticks) take turns: the kind moved last
   *  (a joystick beside a pad that lies there, or a pad beside the ghost of one that some keyboards show), standard until one is moved.
   *  Of one kind it is the first whose stick was ever moved out of the middle (a second pad, a joystick behind a keyboard's ghost), and stays
   *  that one: a throttle or pedals of their own beside a stick, which rest at an end, must not take the aircraft from it. */
  function choosePad(pads, dt) {
    let std = null, plain = null, stdMoved = false, plainMoved = false;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const a = p.axes, isStd = p.mapping === 'standard';
      let held = 0, k = padKnown[p.index], first = isStd ? std : plain;
      for (const b of p.buttons) if (b.pressed) held++;
      if (!k || k.id !== p.id) k = padKnown[p.index] = { id: p.id, held, at: [a[0] || 0, a[1] || 0, a[2] || 0, a[3] || 0], wait: [Math.abs(a[0] || 0) > 0.5 ? 1 : 0, Math.abs(a[1] || 0) > 0.5 ? 1 : 0] };
      let moved = held !== k.held;
      k.held = held;
      for (let i = 0; i < (isStd ? 4 : 2); i++) {
        const v = a[i] || 0;
        if (Math.abs(v - k.at[i]) > 0.3) { moved = true; if (i > 1 || !(k.wait[i] > 0)) k.used = true; }
        k.at[i] += (v - k.at[i]) * Math.min(1, dt);                 // where it stands, a second or two later
        if (i < 2 && k.wait[i] > 0) k.wait[i] = Math.abs(v) < 0.1 ? k.wait[i] - dt : 1;
      }
      if (!first || k.used && !padKnown[first.index].used) first = p;
      if (isStd) { std = first; stdMoved ||= moved; } else { plain = first; plainMoved ||= moved; }
    }
    if (padStd ? plainMoved && !stdMoved : stdMoved && !plainMoved) padStd = !padStd;
    const pad = padStd ? std || plain : plain || std;
    if (pad && padKnown[pad.index] !== padUsed) {
      if (padUsed) { gpPrev.length = 0; for (const b of pad.buttons) gpPrev.push(b.pressed); }      // (the button that chose it does nothing else)
      padUsed = padKnown[pad.index];
    }
    return pad;
  }

  function rememberButtons(buttons) {
    gpPrev.length = buttons.length;
    for (let i = 0; i < buttons.length; i++) gpPrev[i] = buttons[i].pressed;
  }

  function readGamepad(dt, frozen = false) {
    // navigator.getGamepads() costs a snapshot of every pad per call: before the page has seen a pad (the
    // 'gamepadconnected' event, which browsers fire with the first input from a pad; getGamepads() lists nothing
    // before that either) it is asked once a second, not every frame
    if (!padSeen) {
      padPollT -= dt;
      if (padPollT > 0) return null;
      padPollT = 1;
    }
    const nav = globalThis.navigator;
    let pads = null;
    try { pads = nav && nav.getGamepads ? nav.getGamepads() : null; } catch { pads = null; }
    const pad = pads ? choosePad(pads, dt) : null;
    gamepadConnected = !!pad;
    if (pad) padSeen = true;
    if (!pad) { gpPrev.length = 0; return null; }
    // Consume edges while the confirmation owns the controls. No delayed
    // reset, flare or throttle movement when the player cancels.
    if (frozen) { rememberButtons(pad.buttons); padFlare = false; return null; }
    // A joystick or wheel the browser has no standard layout for: its third and fourth axes are as often a throttle or
    // pedals that rest at one end (full rudder, a throttle that runs away), so only the stick's two count, and of those
    // none that is at an end when first read (a wheel with its pedals there), until it has stood in the middle for a second
    // (a stick that was being moved just then): `wait`, choosePad().
    const standard = pad.mapping === 'standard';
    const wait = padKnown[pad.index].wait;
    const ax = (i) => (standard || i < 2 && wait[i] <= 0 ? deadzone(pad.axes[i] || 0) : 0);
    const btn = (i) => pad.buttons[i] || { pressed: false, value: 0 };
    const pressed = (i) => btn(i).pressed;
    const edge = (i) => pressed(i) && !gpPrev[i];

    // throttle: triggers (analog) and right stick Y; the AB detent needs them released and moved again
    const rt = btn(GP.RT).value || 0, lt = btn(GP.LT).value || 0;
    const thr = rt - lt - ax(3);
    const at = detent != null && Math.abs(state.throttle - detent) < 1e-6;
    if (at && gpTriggerIdle) { if (thr > 0.2) abArmed = true; else if (thr < -0.2) milArmed = true; }
    // new again once let go below 0.1; used up when it has passed the detent, or when it is what brings the lever there. (A slow pull stands between
    // 0.1 and 0.2 for some frames: that alone does not use it up.)
    if (Math.max(rt, lt, Math.abs(ax(3))) < 0.1) gpTriggerIdle = true; else if (!at || Math.abs(thr) > 0.2) gpTriggerIdle = false;
    if (Math.abs(thr) > 0.05) moveLever(thr * (mode === 'helicopter' ? COLLECTIVE_RATE : THROTTLE_RATE) * 1.5 * dt);

    for (const [b, action] of GP_ACTION_LIST) if (edge(b)) { if (padActions()) fire(action); lastKind = 'pad'; }
    // A: the brake on the ground, the flare key in the air (fighters; a press that began in the air). (Read before
    // gpPrev takes this refresh's buttons.)
    if (edge(GP.A)) { padFlare = flareKey(); if (padFlare) flareTap = true; lastKind = 'pad'; }
    if (!pressed(GP.A)) padFlare = false;
    rememberButtons(pad.buttons);
    if (Math.abs(ax(0)) + Math.abs(ax(1)) + rt + lt > 0.3) lastKind = 'pad';
    return {
      flare: padFlare,
      pitch: ax(1),                       // stick back (+) = nose up
      roll: ax(0),
      yaw: ax(2) + (pressed(GP.RB) ? 1 : 0) - (pressed(GP.LB) ? 1 : 0),
      brake: padFlare ? 0 : btn(GP.A).value || (pressed(GP.A) ? 1 : 0),
    };
  }

  function syncFromModel() {
    // the flight model asks the lever to follow it after a reset / autopilot disconnect
    const g = globalThis.__game;
    const f = g && (g.view || g.flight);   // sim split: read from the FlightView, cleared with a command
    if (f && typeof f.pendingThrottle === 'number' && Number.isFinite(f.pendingThrottle)) {
      setLever(f.pendingThrottle); state.synced++;
      if (f.clearPendingThrottle) f.clearPendingThrottle(); else f.pendingThrottle = null;
    }
  }

  function update(dt, frozen = false) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    if (frozen) { readGamepad(dt, true); return; }
    clock += dt;
    // Tap toggles immediately. A long press applies until released even
    // when its first edge retracted a previously deployed speedbrake.
    if (speedbrakeDownAt >= 0 && !brakeHeld && clock - speedbrakeDownAt > LONG_PRESS) {
      brakeHeld = true;
      fire('speedbrakeHold');
    }
    syncFromModel();
    const k = (codes) => (any(codes) ? 1 : 0);
    const rate = PRESS_RATES[mode];
    kb.pitch = rampAxis(kb.pitch, k(AXES.pitchUp) - k(AXES.pitchDown), dt, rate.pitch);
    kb.roll = rampAxis(kb.roll, k(AXES.rollRight) - k(AXES.rollLeft), dt, rate.roll);
    kb.yaw = rampAxis(kb.yaw, k(AXES.yawRight) - k(AXES.yawLeft), dt, rate.yaw);
    const thr = k(AXES.throttleUp) - k(AXES.throttleDown);
    if (thr) moveLever(thr * (mode === 'helicopter' ? COLLECTIVE_RATE : THROTTLE_RATE) * dt);
    if (detent != null && Math.abs(state.throttle - detent) > 0.02) { abArmed = false; milArmed = false; }
    const b = spaceFlare ? k(['KeyB']) : k(AXES.brake);
    kb.brake = b ? Math.min(1, kb.brake + BRAKE_RATE * dt) : Math.max(0, kb.brake - BRAKE_RELEASE * dt);

    const gp = readGamepad(dt);
    if (touch.pitch || touch.roll || touch.yaw || touch.brake) lastKind = 'touch';
    state.pitch = clamp(kb.pitch + (gp ? gp.pitch : 0) + touch.pitch, -1, 1);
    state.roll = clamp(kb.roll + (gp ? gp.roll : 0) + touch.roll, -1, 1);
    state.yaw = clamp(kb.yaw + (gp ? gp.yaw : 0) + touch.yaw, -1, 1);
    state.brake = clamp(Math.max(kb.brake, gp ? gp.brake : 0, touch.brake), 0, 1);
    if (easing && !globalThis.__game?.paused) {
      state.throttle = state.brake > 0.05 ? 0 : Math.max(0, state.throttle - easing * dt);
      if (!state.throttle) easing = 0;
    }
    // (a Space / A press that began in the air stays the flare key after touchdown, never the brake, until released)
    // a tap shorter than a frame stays in state.flare until the game takes it (flareTaken(), each simulation step: the
    // pacer may draw refreshes without a step)
    if (touch.flareTap) { flareTap = true; touch.flareTap = false; }
    if (!flareKey()) flareTap = false;
    state.flare = flareKey() && (spaceFlare || flareTap || !!(gp && gp.flare) || !!touch.flare);
  }

  const bindings = [];
  // rows other modules add to the F1 help: [{ keys, touch, label }] (free-flight challenges: Enter / GÖREV)
  // Free-flight activities load independently.
  const extraBindings = new Map();
  const addExtras = (add, touchRows) => {
    for (const rows of extraBindings.values()) for (const b of rows) {
      const k = touchRows ? b.touch : b.keys;
      if (k) add(k, b.label);
    }
  };
  /** F1 help rows for the on-screen controls (labels match the buttons of src/ui/touch.js). */
  function buildTouchBindings(add, heli, ftr) {
    if (heli) {
      add($t('Sol çubuk'), $t`Cyclic: ileri / geri${turned ? $t(' (ters çevrili)') : ''}, sola / sağa (bırakınca ortalanır)`);
      add($t('Kolektif sürgüsü'), $t('Kolektif: yukarı it = yüksel, aşağı çek = alçal · bıraktığın yerde kalır'));
      add($t('PEDAL'), $t('Kuyruk rotoru: şeridi sola / sağa kaydır, bırakınca ortalanır'));
      add($t('ASKIDA TUT'), $t('Olduğu yerde asılı kalır, aç / kapat · hızlıyken hızı, irtifayı ve yönü tutar · rota varsa rotayı uçar'));
      add($t('İNİŞE GEÇ'), $t('Destekli iniş (destekli uçuş açıkken): helikopter yavaşlar, askıda kalır ve dikey iner'));
      add($t('DESTEKLİ UÇUŞ'), $t('Üstteki düğme: kapalıyken dokun → açılır · açıkken dokun → «Kapat» ile kapanır · Ayarlar → Destekli uçuş ile aynı ayar'));
      add($t('FREN'), $t('Tekerlek freni (basılı tut)'));
      add($t('ACİL'), $t('Arıza varken görünür: motor yangınında motoru kapatır ve söndürür'));
    } else {
      add($t('Sol çubuk'), $t`${ftr ? $t('Burun (g komutu) ve yatış') : $t('Burun ve yatış')} · ${turned ? $t('ileri it') : $t('geri çek')} = burun yukarı`);
      add($t('Sol çubuk ↔'), $t('Yerde burun tekerleğini de çevirir; havada dümeni uçak kendisi koordine eder'));
      add($t('Gaz sürgüsü'), $t('Gaz: yukarı it / aşağı çek · bıraktığın yerde kalır'));
      if (ftr) add('MIL', $t('Sürgü MIL çizgisinde durur; biraz daha yukarı it: art yakıcı'));
      else add('REV', $t('Yerde, rölantide sürgüyü IDLE çizgisinin altına çek: ters itki'));
      add($t('TAKIM'), $t('İniş takımı indir / topla'));
      add('FLAP ▲ / FLAP ▼', ftr ? $t('Flap: otomatik / iniş konumu') : $t('Flap bir kademe topla / indir'));
      add($t('H.FREN'), ftr ? $t('Hava freni aç / kapat') : $t('Spoiler / hava freni aç / kapat'));
      add('AP', ftr ? $t('Otopilot (irtifa / yön) aç / kapat') : $t('Otopilot + otomatik gaz aç / kapat (iniş takımı inikken ILS yaklaşma)'));
      add($t('AP açıkken'), $t('Çubuk irtifa ve yön hedefini, gaz sürgüsü hız hedefini değiştirir'));
      add($t('İNİŞE GEÇ'), $t('Destekli iniş (destekli uçuş açıkken): en yakın piste yaklaşır; takım, flap ve hız otomatik, sen yönlendirebilirsin'));
      add($t('DESTEKLİ UÇUŞ'), $t('Üstteki düğme: kapalıyken dokun → açılır · açıkken dokun → «Kapat» ile kapanır · Ayarlar → Destekli uçuş ile aynı ayar'));
      add($t('FREN'), $t('Tekerlek freni (basılı tut)'));
      if (ftr && flaresOn) add('FLARE', $t('Havada: gösteri flare\'ı at (sınırsız modda basılı tut)'));
      add($t('ACİL'), $t('Arıza varken görünür: yangında motoru kapat + söndür, takım inmezse alternatif indirme, APU, motoru yeniden çalıştır'));
    }
    add($t('KAMERA'), $t('Kamera değiştir'));
    add($t('KOKPİT'), $t('Kokpit / dış görünüm'));
    add($t('HARİTA'), $t('Harita: rota çiz, direkt git, piste yaklaş'));
    addExtras(add, true);
    add('❚❚', $t('Duraklat · Ayarlar · Yeniden başla · Ana menü'));
    add($t('Ekranın ortası'), $t('Sürükle: etrafa bak / kamerayı döndür · Çift dokun: ortala'));
    add($t('Eğim'), $t('Ayarlar → Kontroller → Eğimle kumanda: telefonu yatırarak uç'));
  }
  let turned = false;   // the rows were built for a nose control turned round (settings)
  function buildBindings() {
    bindings.length = 0; turned = pitchInverted();
    const heli = mode === 'helicopter', ftr = mode === 'fighter';
    const add = (keys, label) => bindings.push({ keys, label });
    if (touchMode) { buildTouchBindings(add, heli, ftr); return; }
    if (heli) {
      add('W / S  ·  ↑ / ↓', turned ? $t('Cyclic ileri / geri, ters çevrili (burun yukarı / aşağı)') : $t('Cyclic ileri / geri (burun aşağı / yukarı)'));
      add('A / D  ·  ← / →', $t('Cyclic sola / sağa'));
      add('Q / E', $t('Pedal (kuyruk rotoru) sola / sağa'));
      if (IS_MAC) {
        add('Shift / Z  ·  + / −', $t('Kolektif artır / azalt'));
        add('X / Ctrl', $t('Kolektif artır / azalt (Ctrl+ok tuşları masaüstü değiştirir)'));
      } else {
        add('X / Z  ·  + / −', $t('Kolektif artır / azalt'));
        add('Shift', $t('Kolektif artır'));
      }
      add('1 … 9  ·  0', $t('Kolektif %10 … %90  ·  %100'));
      add('O', $t('Askıda tut: olduğu yerde asılı kalır, aç / kapat · hızlıyken hızı, irtifayı ve yönü tutar · rota varsa rotayı uçar'));
      add('I', $t('Acil durum: motor yangınında motoru kapat ve söndür'));
      add($t('İNİŞE GEÇ'), $t('Destekli iniş (destekli uçuş açıkken ekrandaki düğme): helikopter yavaşlar, askıda kalır ve dikey iner'));
      add($t('DESTEKLİ UÇUŞ'), $t('Üstteki düğme (fareyle): kapalıyken tıkla → açılır · açıkken tıkla → «Kapat» ile kapanır · Ayarlar → Destekli uçuş ile aynı ayar'));
    } else {
      add('W / S  ·  ↑ / ↓', $t`Burun ${turned ? $t('yukarı / aşağı') : $t('aşağı / yukarı')}${ftr ? $t(' (g komutu)') : ''}`);
      add('A / D  ·  ← / →', $t('Sola / sağa yatış'));
      add('Q / E', $t('Dümen sola / sağa (yerde burun tekerleği)'));
      if (IS_MAC) {
        add('Shift / Z  ·  + / −', $t('Gaz artır / azalt'));
        add('X / Ctrl', $t('Gaz artır / azalt (Ctrl+ok tuşları masaüstü değiştirir)'));
      } else {
        add('X / Z  ·  + / −', $t('Gaz artır / azalt'));
        add('Shift', $t('Gaz artır'));
      }
      if (ftr) {
        add(extraBindings.has('duel') ? '2 … 9  ·  0' : '1 … 9  ·  0', $t('Gaz ön ayarı (9 = MIL / askeri güç)  ·  0 = tam art yakıcı'));
        add($t('Gaz tuşu MIL\'de'), $t('Art yakıcı: MIL kademesinde durur, bırakıp tekrar basınca art yakıcıya geçer'));
      } else add('1 … 9  ·  0', $t('Gaz %10 … %90  ·  %100 (TOGA)'));
      add('G', $t('İniş takımı indir / topla'));
      add('F / V', ftr ? $t('Flap: iniş konumu / otomatik') : $t('Flap bir kademe indir / topla'));
      add('K', ftr ? $t('Hava freni (bas: aç/kapa, basılı tut: geçici)') : $t('Spoiler / hava freni (bas: aç/kapa, basılı tut: geçici)'));
      if (!ftr) add('N', $t('Ters itki (yerde, rölantide) aç / kapat — sonra gaz = ters itki'));
      if (ftr) add('U', $t('Kanopi aç / kapa (yerde)'));
      add('O', ftr ? $t('Otopilot (irtifa / yön) aç / kapa') : $t('Otopilot + otomatik gaz aç / kapa (iniş takımı inikken ILS yaklaşma)'));
      add($t('Otopilot açıkken'), $t('W/S irtifa hedefi, A/D yön hedefi, gaz tuşları hız hedefi; yaklaşmada çubuk otopilotu kapatır'));
      add($t('Rota varken'), $t('O otopilotu rotada (LNAV) açar; A/D ile dönmek yön moduna (HDG) geçirir, rota haritada kalır'));
      add($t('İNİŞE GEÇ'), $t('Destekli iniş (destekli uçuş açıkken ekrandaki düğme): en yakın piste yaklaşır, takım / flap / hız otomatik · pistin önündeyken takımı indirmek (G) de başlatır'));
      add($t('DESTEKLİ UÇUŞ'), $t('Üstteki düğme (fareyle): kapalıyken tıkla → açılır · açıkken tıkla → «Kapat» ile kapanır · Ayarlar → Destekli uçuş ile aynı ayar'));
      add('I', $t('Acil durum: yangında motoru kapat + söndür · takım inmezse alternatif indirme · APU · motoru yeniden çalıştır'));
    }
    add($t('B / Boşluk'), heli ? $t('Tekerlek freni') : flaresOn ? $t('Fren (basılı tut) · havada Boşluk: flare') : $t('Fren (basılı tut)'));
    add('L', $t('Işıklar'));
    add('C  ·  , / .', $t('Kamera değiştir (önceki / sonraki)'));
    add(`${CAMERA_KEY_MOD} + 1 … ${CAMERA_ORDER.length}`, $t`Kameraya doğrudan geç: ${CAMERA_ORDER.map((id, i) => `${i + 1} ${CAMERA_NAMES[id]}`).join(' · ')}`);
    add(`${CAMERA_KEY_MOD} + ${CAMERA_ORDER.indexOf('birdseye') + 1}`, $t('Kuşbakışında tekrar bas: kuzey / uçuş yönü yukarıda · tekerlek: yükseklik · sürükle: kaydır · çift tık: ortala'));
    add('T', $t('Kokpit / dış görünüm'));
    add('Y', $t('Arkaya bak'));
    add('R', $t('Yeniden başla'));
    add($t('P / Esc'), $t('Duraklat'));
    add('H', $t('Göstergeleri gizle / göster'));
    add('J', $t('Harita: rota çiz, direkt git, piste yaklaş (Esc kapatır)'));
    addExtras(add, false);
    add('M', $t('Sesi kapat / aç'));
    add('F1 / ?', $t('Yardım'));
    add('Tab', $t('Ana menü'));
    add($t('Oyun kolu'), $t`Sol çubuk: ${heli ? 'cyclic' : $t('burun / yatış')} · Sağ çubuk: pedal / ${heli ? $t('kolektif') : $t('gaz')} · RT / LT: ${heli ? $t('kolektif') : $t('gaz')} · LB / RB: dümen`);
    add($t('Oyun kolu'), $t`${heli ? $t('A: fren · Y: kamera · D-pad ← havada asılı kalma, → HUD')
      : $t`A: fren${flaresOn ? $t(' (havada: flare)') : ''} · B / X: flap · Y: kamera · D-pad ↑ takım, ↓ hava freni, ← otopilot, → HUD${ftr ? '' : $t(' · L3: ters itki')}`} · R3: görünüm · Start: duraklat · Back: yeniden başla`);
  }
  buildBindings();

  return {
    state,
    update,
    on(action, cb) { (handlers[action] ||= []).push(cb); },
    get bindings() { if (turned !== pitchInverted()) buildBindings(); return bindings; },
    /** Adapt to the aircraft: fighter AB detent, helicopter collective. */
    setAircraft(spec) {
      speedbrakeDownAt = -1; brakeHeld = false;
      const cat = spec && spec.category;
      mode = cat === 'helicopter' ? 'helicopter' : cat === 'fighter' ? 'fighter' : 'airliner';
      detent = mode === 'fighter' && spec.abDetent ? spec.abDetent : null;
      setLever(0);
      kb.pitch = kb.roll = kb.yaw = 0;
      buildBindings();
    },
    /** Flares on this aircraft (fighters, src/app/flares.js hasFlares): Space / A in the air is the flare key. */
    setFlares(on) { const v = !!on; if (v !== flaresOn) { flaresOn = v; if (!v) { spaceFlare = false; padFlare = false; } buildBindings(); } },
    /** A simulation step has read state.flare: a latched short tap is used up. */
    flareTaken() { flareTap = false; },
    /** In the air (main.js, every frame): the flare key works there only. */
    setAirborne(v) { airborne = !!v; },
    /** Put the lever at v (0..1), e.g. to match the flight model after a reset. */
    setThrottle(v) { setLever(v); },
    /** Bring the lever back to idle gently, until the pilot moves it. The brakes close it at once. (the end of an automatic taxi) */
    easeThrottle(rate) { easing = rate; },
    get gamepadConnected() { return gamepadConnected; },
    /** Do the pad's buttons act? A function is asked at every press. (main.js: once the flight is on; the axes and `kind` are read all the same) */
    setPadActions(on) { padActions = typeof on === 'function' ? on : () => !!on; },
    get afterburnerDetent() { return detent; },
    /** Touch source (src/ui/touch.js): absolute axes −1..1 (brake 0..1), added to the keyboard / gamepad axes. */
    touch,
    /** Lever from the touch slider (0..1); the slider applies the AB detent / reverse range itself. */
    setTouchLever(v) { state.throttle = clamp(Number.isFinite(v) ? v : 0, 0, 1); abArmed = false; milArmed = false; easing = 0; lastKind = 'touch'; },
    /** Fire an action as if its key had been pressed (on-screen buttons). */
    trigger(action, arg) { lastKind = 'touch'; fire(action, arg); },
    /** Touch controls on / off: the F1 help lists the on-screen controls instead of the keys. */
    setTouchMode(on) { touchMode = !!on; if (touchMode) lastKind = 'touch'; buildBindings(); },
    get touchMode() { return touchMode; },
    /** Input device used last: 'kb' | 'pad' | 'touch'. */
    get kind() { return lastKind; },
    /** Extra F1 help rows [{ keys, touch, label }] from other modules (the key handling stays theirs). */
    setExtraBindings(list, group = 'flight') {
      if (Array.isArray(list) && list.length) extraBindings.set(group, list);
      else extraBindings.delete(group);
      buildBindings();
    },
  };
}

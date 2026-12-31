// The mission's own sounds (interface of a system: src/missions/systems/index.js). What there is: catalogue.js; what is said on the radio:
// radio-lines.js. No music.
//
//   mission: systems: [… 'sound'], sounds: ['chaff', …]   what this mission may play: fetched and decoded behind the loading screen. Without
//                                                   `sounds`: everything its other systems can ask for. What the definition shows by itself (an
//                                                   alarm, 09.05, a ship's answer, a fire, a hoist, the sea …) needs no name: soundsOf() in
//                                                   catalogue.js. A sound that was not named is fetched when it is first asked for (that time it
//                                                   may stay silent).
//   const snd = env.sys.sound;                      always write snd?.play(…): a mission works without it
//   snd.play(id, { x, y, z, gain })                 once. With a place: from there, late and dull by its distance (y: the ground when left out);
//                                                   without: aboard or in the headset
//   snd.loop(id, k, { x, y, z })                    as long as k > 0 (0 .. 1: strength; what it does is each sound's own); call it when something
//                                                   changed, not every frame
//   snd.quiet(k)                                    0 .. 1, near a monument: callouts, tones, clicks, the mask and the cabin's hiss go in about two
//                                                   seconds, a real warning (PULL UP) stays 6 dB lower; engines, wind, other aircraft and the place's own sounds stay
//   snd.radio(event, d)                             something happened that somebody says on the radio (radio-lines.js EVENTS). d: { who, dir, clock,
//                                                   n, brg (deg), km, ft }, as far as the event needs it, copied at once. → true: the radio writes and
//                                                   says it, the caller nothing; false: nobody says that here. `if (!snd?.radio?.('back')) say(…)`
//                                                   mission.radio: a list of the events there may be, or false; no radio on a commemorative flight
//   snd.breath(k)                                   how hard it is for the pilot beyond what g, stick and warnings say already (rarely needed)
// A name nobody knows is silent (one line in the console), a file that is not there is silent, a muted game costs nothing.
//
// What plays by itself
//   other aircraft   env.sys.air.crafts ({ type, pos, vel, throttle, burner, alive, visible }): distance, Doppler, the angle they are heard
//                    from, one's own canopy; faster than sound: nothing until the shock wave has passed
//   the mask         in a fighter's cockpit: load, stick, a radar's lock, somebody behind us (breath.js)
//
// Names: once — rwr-new rwr-clear radar-lock radar-lost lock-won hit-self hit-other regen chaff · scramble alarm-bell
//   siren-0905 ship-horn · step-done rock-ok answer false-alarm job-done wake · fire-flare fire-hiss tank-drop hoist-stop hook-on
//   door-in stretcher-in whistle
//   loops — rwr-search rwr-scan rwr-track lock-hold lock-held scan too-close · alarm-siren · fire-roar bucket-fill hoist sea
//   smoke-hiss mountain-wind snow-steps run-steps chute-flap · breath
import { SOUNDS, CUES, CRAFT, filesOf, tonesOf, soundsOf } from './catalogue.js';
import { createPlayer } from './player.js';
import { createRwr, createTicks, createSirens, createMask } from './cues.js';
import { createRadio } from './radio.js';
import { castOf, eventsOf, RECORDED } from './radio-lines.js';

export const objectives = {};
export const objectiveMax = {};

// asked for by the others and silent on purpose: the aircraft beside us are heard from env.sys.air.crafts, the breath is always there,
// the rotor's wash is a layer of the helicopter
const NOTHING = new Set(['wing-takeoff', 'duty-wait', 'wash-water']);
const WAIT = 5000;                 // ms the loading screen waits for sounds at most; the rest arrives in flight

export function create({ mission, env, state, camera, audio, touch, flight, hud, say, voiced = RECORDED }) {
  const cat = env.cat || state?.def?.spec?.category || 'fighter', fighter = cat === 'fighter', phone = !!touch;
  const player = createPlayer({ audio: audio || {}, category: cat, phone });
  const rwr = createRwr(player), sirens = createSirens(player, { phone }), mask = createMask(player, Math.random, phone ? 2 : 3);
  const ticks = { 'lock-hold': createTicks(player, 'beep'), 'lock-held': createTicks(player, 'rasp'), scan: createTicks(player, 'tick', 0.62, 0.3), 'too-close': createTicks(player, 'low', 0.55, 0.55) };
  const warned = new Set(), here = { x: 0, y: 0, z: 0 };
  const events = eventsOf(mission), heard = { g: 1, alarm: false, tone: 0, lock: 0, held: 0, still: false };
  const radio = events.length ? createRadio({ voice: player.radio, recorded: voiced, cast: castOf(mission), only: Array.isArray(mission.radio) ? events : null, thrifty: phone, show: (text, sec) => { if (hud && hud.showMessage) hud.showMessage(text, sec * 1000); else if (say) say(text, 'info'); } }) : null;
  const locks = [0, 0];                       // how far the one on us is, how far ours
  let start = null, hush = 0, hushTo = 0, locked = 0, held = 0, aiming = 0, own = 0, masked = false, down = false;

  const unknown = (id) => { if (!warned.has(id)) { warned.add(id); console.warn(`[missions] no sound called ${id}`); } };
  const ground = (x, z) => (env.groundAt ? env.groundAt(x, z) : 0);
  /** A place from { x, y, z }; without one: under the aircraft when the sound comes from outside. */
  function place(def, o, up = 1) {
    if (def && def.bus !== 'world' && def.bus !== 'jets') return null;
    if (o && Number.isFinite(o.x) && Number.isFinite(o.z)) { here.x = o.x; here.z = o.z; here.y = Number.isFinite(o.y) ? o.y : ground(o.x, o.z) + up; return here; }
    if (def && def.ext !== undefined) return null;                       // (our own doing: aboard)
    const f = flight(); if (!f || !f.position) return null;
    here.x = f.position.x; here.z = f.position.z; here.y = ground(here.x, here.z) + up; return here;
  }
  /** An airfield's siren when nobody says where: on a mast behind the shelters, 260 m from where the mission starts. */
  function mast(o) {
    if (o && Number.isFinite(o.x) && Number.isFinite(o.z)) return { x: o.x, y: Number.isFinite(o.y) ? o.y : ground(o.x, o.z) + 9, z: o.z };
    const f = start || (flight() && flight().position) || here, a = ((start && start.heading) || 0) + 2;   // (rad)
    const x = f.x + Math.sin(a) * 260, z = f.z - Math.cos(a) * 260;
    return { x, y: ground(x, z) + 9, z };
  }

  function stopThreats() {
    rwr.track(0); rwr.scan(0); player.loop('rwr-search', 0);
    for (const k in ticks) ticks[k].reset();
    locked = held = aiming = locks[0] = locks[1] = 0;
  }
  function silence(h) {
    const a = audio && audio.hush; if (!a) return;
    a.alerts = Math.pow(10, -6 * h / 20); a.info = h < 0.5; a.clicks = 1 - 0.85 * h; a.layers.ecs = 1 - 0.75 * h;
    if (masked) a.layers.breath = 0;                                     // (the aircraft's own even breathing makes room for this one)
  }

  return {
    async prepare() {
      const names = soundsOf(mission), air = (mission.systems || []).some((s) => s === 'air' || s === 'combat');
      const crafts = air ? [...new Set((mission.fleet || [{ type: 'f16' }]).map((c) => c.sound || c.type))] : [];
      const breaths = fighter ? filesOf(['breath']).filter((f) => !phone || !/_3$/.test(f)) : [];
      const files = [...new Set([...filesOf(names, crafts), ...breaths])];
      if (radio) radio.prepare(events, phone ? 7 : 5);                    // (behind the loading screen or a little later: who has no voice yet is written)
      const all = player.load(files, tonesOf(names)).then(() => { masked = fighter && player.has(breaths[0]); silence(hush); }, () => {});
      await Promise.race([all, new Promise((r) => setTimeout(r, WAIT))]);
    },
    reset(at) {
      start = at || start; stopThreats(); sirens.stop(); mask.reset(); if (radio) radio.reset(); down = false; player.reset(); rwr.reset(); hush = hushTo = 0; own = 0; silence(0);
    },
    play(id, o) {
      if (id === 'scramble') sirens.base(mast(o));
      else if (id === 'siren-0905') sirens.city({ ...(place({ bus: 'world' }, o, 15) || mast()) });
      else if (id === 'alarm-bell') { const m = mast(o); sirens.bell({ x: m.x - 45, y: m.y - 4, z: m.z + 30 }); }
      else if (id === 'rwr-new') { if (rwr.announced()) player.shot(o && o.kind === 'ground' ? 'rwr-ground' : id); }
      else if (id === 'radar-lock' && audio?.radarLock?.()) return;                                                        // (the F-16 says it)
      else if (SOUNDS[id] && !SOUNDS[id].loop) player.shot(id, place(SOUNDS[id], o), o && Number.isFinite(o.gain) ? o.gain : 1);
      else if (!NOTHING.has(id)) unknown(id);
    },
    loop(id, k, o) {
      k = Math.min(1, Math.max(0, Number(k) || 0));
      if (id === 'rwr-scan') rwr.scan(k);
      else if (id === 'rwr-track') { rwr.track(k); locked = k > 0 ? 0.45 : 0; }
      else if (ticks[id]) { ticks[id].set(k); if (id === 'lock-held') { held = k > 0 ? 0.5 + 0.4 * k : 0; locks[0] = k; } else if (id === 'lock-hold') { aiming = k > 0 ? 0.3 : 0; locks[1] = k; } }
      else if (id === 'alarm-siren') sirens.alarm(k, mast(o));
      else if (id === 'breath') own = k;
      else if (SOUNDS[id] && SOUNDS[id].loop) {
        player.loop(id, k, o || !player.placed(id) ? place(SOUNDS[id], o, 2) : null);                                  // (no place given: where it was)
      } else if (!NOTHING.has(id)) unknown(id);
    },
    quiet(k) { hushTo = Math.min(1, Math.max(0, Number(k) || 0)); },
    breath(k) { own = Math.min(1, Math.max(0, Number(k) || 0)); },
    radio: (event, d) => !!radio && radio.say(event, d),
    update(dt, s) {
      const f = flight(), cockpit = !!(state && state.cameraRig && state.cameraRig.view === 'cockpit');
      if (hush !== hushTo && dt > 0) {
        const d = dt / 1.8; hush = Math.abs(hushTo - hush) <= d ? hushTo : hush + Math.sign(hushTo - hush) * d;
        player.quiet(hush * hush * (3 - 2 * hush)); silence(hush);
      }
      if (dt > 0) {
        const close = ticks['too-close'].on;
        rwr.step(dt, close); sirens.step(dt);
        for (const k in ticks) ticks[k].step(dt, close && k !== 'too-close');                        // (one warning at a time)
        if (masked) mask.step(dt, f && Number.isFinite(f.gForce) ? f.gForce : 1, s ? s.roll : 0, Math.max(locked, held, aiming, own), cockpit && !(f && f.crashed) ? 1 - hush : 0);      // (after a crash nobody breathes)
      }
      if (radio && dt > 0) {
        if (f && f.crashed && !down) { down = true; radio.finish(false, true); }      // (also after the end of an exercise, while its last words are said)
        heard.g = f && Number.isFinite(f.gForce) ? f.gForce : 1; heard.alarm = !!(audio && audio.alertActive); heard.tone = player.tone; heard.still = hushTo > 0.5;
        heard.lock = Math.max(locks[0], locks[1] < 0.98 ? locks[1] : 0);      // (ours once complete goes on and on: that says nothing new)
        heard.held = locks[0];
        radio.step(dt, heard);
      }
      player.frame(dt, camera, f, cockpit, env.sys.air && env.sys.air.crafts);
    },
    finish(ok) { stopThreats(); if (radio) radio.finish(ok); },
    /** The last words of a run are being said (the result waits for them a moment). */
    busy: () => !!radio && (!!radio.speaking || radio.waiting > 0),
    names: () => [...Object.keys(SOUNDS), ...Object.keys(CUES), ...NOTHING],
    debug: () => ({ ...player.debug(), quiet: +hush.toFixed(2), drive: +mask.breath.drive.toFixed(2), strain: mask.breath.strain, sirens: sirens.on, radio: radio && { speaking: radio.speaking, heard: radio.heard, waiting: radio.waiting, under: player.radio.level }, types: Object.keys(CRAFT) }),
  };
}

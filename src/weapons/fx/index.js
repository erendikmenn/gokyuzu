// What weapons look like when they burn, smoke and burst. PICTURE ONLY: every place comes from whoever calls; nothing here knows
// where anything flies, what it meets or what that does. The sounds that go with it: sound.js. To look at: dev/weapons-fx.html.
//
//   const fx = createFx(scene, { quality, camera });  await fx.prepare(renderer);     behind the loading screen: everything compiled
//   fx.setWind(v)  fx.setLight({ sunColor, sunDir, ambient })                         (without setLight: the scene's own air)
//   const m = fx.motor({ radius, length, smoke, dark })     a flame and its trail; null when all are in use
//     m.move(p, dir, level, smoke)                          every frame: the nozzle, unit vector it goes, flame 0..1, smoke 0..1
//     m.end()                                               the flame is out; the trail stays until it has thinned away
//   fx.trail({ wide })  the same without a flame, dark: something that burns      fx.gun({ radius, smoke })  g.move(p, dir, on)  g.end()
//   fx.tracer(from, to, seconds)                            a line of light from one place to the other
//   fx.airBurst(p, v, size, fuel)   fx.groundBurst(p, size, fuel, colour, normal)   fx.waterBurst(p, size)   fx.debris(p, v, size, over)
//   fx.update(dt, anchor)                                   once per frame, last; anchor: the player's place
//   fx.clear()  fx.dispose()
//
// Five draws in all (trails behind the bursts, bursts, trails, streaks, motors), none while nothing burns. Pools of fixed size: when one is full the oldest
// piece goes, or motor() says null. No light is added to the scene: one more would compile every material anew.
import * as THREE from 'three';
import { createLight, tooFar, VEILS } from './pool.js';
import { createTrails, TRAIL } from './trail.js';
import { createMotors } from './motors.js';
import { createStreaks } from './streaks.js';
import { createBursts } from './bursts.js';

// bursts: at most `lit` rows stay; the rest is there so that the oldest burst can fade out while a new one begins
export const POOLS = { desktop: { bursts: 576, lit: 256, streaks: 64, motors: 16 }, phone: { bursts: 256, lit: 96, streaks: 32, motors: 8 } };
const START = 1, LONG = 600;                       // s: the clock begins here (0 marks an empty row), and begins again after this long, when nothing is in the air
const EARTH = [0.30, 0.235, 0.165];

export function createFx(scene, { quality = {}, camera }) {
  const preset = quality.deviceClass === 'phone' ? 'phone' : 'desktop', P = POOLS[preset], light = createLight(), wind = { value: new THREE.Vector3() }, veil = { value: Array.from({ length: VEILS }, () => new THREE.Vector4()) };
  const group = new THREE.Group(); group.name = 'weapon_fx'; scene.add(group);
  const trails = createTrails({ slots: P.motors, preset, light, wind, veil }), motors = createMotors({ slots: P.motors, light, veil }), streaks = createStreaks({ n: P.streaks, light });
  const bursts = createBursts({ n: P.bursts, lit: P.lit, light, wind, veil, streaks, camera, small: preset === 'phone' });
  const all = [trails, bursts, streaks, motors], home = trails.pool.mesh.position;
  for (const f of all) group.add(f.pool.mesh);
  let now = START;

  const slots = Array.from({ length: P.motors }, (_, k) => {
    const h = {
      used: false, use: 0, kind: 0, radius: 0.09, length: 3, smoke: 1, dark: 0, wide: 1,
      move(p, d, level = 1, smoke = level) {
        if (!h.used) return;
        if (h.kind === 1) {                          // a gun: level is whether it fires; each frame another flash
          if (level) motors.set(k, p, d, 0.35 + 0.65 * Math.abs(Math.sin(now * 311 + k)), h.radius, h.length * (0.7 + 0.5 * Math.abs(Math.sin(now * 173 + 2))), true, (now * 7.7) % 1); else motors.off(k);
          if (level) trails.emit(k, p, d, now, 0.42 * h.smoke, -1, 0.42); else trails.end(k, now);      // (what is seen of it by day: its smoke)
          return;
        }
        if (level > 0 && h.kind === 0) motors.set(k, p, d, level * (0.93 + 0.07 * Math.sin(now * 97 + k * 2)), h.radius, h.length * (0.75 + 0.25 * level), false, k * 0.37); else motors.off(k);
        trails.emit(k, p, d, now, smoke * h.smoke, h.dark, h.wide);
      },
      end() { if (!h.used) return; h.used = false; motors.off(k); trails.end(k, now); },
    };
    return h;
  });
  function take(kind) {
    for (let k = 0; k < slots.length; k++) { const h = slots[k]; if (!h.used && trails.idle(k, now)) { h.used = true; h.kind = kind; return h; } }
    return null;
  }

  /** A handle for this use alone: one kept after end() or clear() must not steer, or put out, what has the slot next. */
  const handle = (h) => { if (!h) return null; const use = ++h.use; return { move(p, d, level, smoke) { if (h.use === use) h.move(p, d, level, smoke); }, end() { if (h.use === use) h.end(); } }; };

  return {
    group, preset, pools: P,
    get time() { return now; },
    get active() { return trails.alive(now) || bursts.alive(now) || streaks.alive(now) || motors.lit > 0; },
    get cover() { return bursts.cover; },
    async prepare(renderer) {
      // compiled, then drawn once with nothing in it (no pixel: empty rows have no width): programs, pictures and buffers are on the card before the first use
      const was = all.map((f) => f.pool.mesh.visible); for (const f of all) f.pool.mesh.visible = true; trails.back.visible = true;
      try { if (renderer.compileAsync) await renderer.compileAsync(group, camera, scene); if (renderer.initTexture) for (const t of new Set(all.flatMap((f) => [f.pool.uniforms.tNoise, f.pool.uniforms.tLobes]))) if (t) renderer.initTexture(t.value);
        if (renderer.isWebGLRenderer) {
          const alone = new THREE.Scene(), auto = renderer.autoClear, shadow = renderer.shadowMap.autoUpdate; alone.fog = scene.fog; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; alone.add(group);
          try { renderer.render(alone, camera); } finally { scene.add(group); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = shadow; }
        }
      }
      finally { all.forEach((f, i) => { f.pool.mesh.visible = was[i]; }); }
    },
    /** For the frame behind the loading screen that draws everything once. */
    show(on) { for (const f of all) f.pool.mesh.visible = on; trails.back.visible = on; },
    setWind(v) { wind.value.copy(v); },
    setLight(o) { light.set(o); },
    motor({ radius = 0.09, length = 4.6, smoke = 1, dark = 0, wide = 1 } = {}) { const h = take(0); if (h) { h.radius = radius; h.length = length; h.smoke = smoke; h.dark = dark; h.wide = wide; } return handle(h); },
    trail({ wide = 1.2, dark = 1, smoke = 1 } = {}) { const h = take(2); if (h) { h.radius = 0; h.smoke = smoke; h.dark = dark; h.wide = wide; h.length = 0; } return handle(h); },
    gun({ radius = 0.09, length = 0.8, smoke = 1 } = {}) { const h = take(1); if (h) { h.radius = radius; h.length = length; h.smoke = smoke; } return handle(h); },
    tracer(a, b, seconds = 1, wide = 0.07) { streaks.add(a.x, a.y, a.z, (b.x - a.x) / seconds, (b.y - a.y) / seconds, (b.z - a.z) / seconds, now, 0.001, seconds, wide, 0.018, 0, 9, 3.4, 0.9, 0); },
    airBurst(p, v = null, size = 1, fuel = 0.2) { bursts.air(p, v, now, size, fuel); },
    groundBurst(p, size = 1, fuel = 0.4, colour = EARTH, normal = null) { bursts.ground(p, now, size, colour[0], colour[1], colour[2], fuel, normal); },
    waterBurst(p, size = 1) { bursts.water(p, now, size); },
    debris(p, v = null, size = 1, over = undefined) { bursts.debris(p, v, now, size, over); },
    update(dt, anchor = null) {
      if (dt > 0) now += dt;
      const a = trails.alive(now), b = bursts.alive(now), c = streaks.alive(now), d = motors.lit > 0;
      if (anchor && tooFar(anchor, home)) { const x = Math.round(anchor.x), y = Math.round(anchor.y), z = Math.round(anchor.z); for (let i = 0; i < 4; i++) all[i].pool.move(x, y, z, a || b || c || d); }
      trails.pool.mesh.visible = a; trails.back.visible = a && b; bursts.pool.mesh.visible = b; streaks.pool.mesh.visible = c; motors.pool.mesh.visible = d;
      if (!(a || b || c || d)) { if (now > LONG && !slots.some((h) => h.used)) { now = START; for (const f of all) f.rewind?.(); } return; }
      light.read(); bursts.budget(now, dt);
      for (let i = 0; i < 4; i++) { all[i].pool.uniforms.uTime.value = now; all[i].pool.flush(); }
    },
    clear() { for (const h of slots) h.used = false; for (const f of all) f.clear(); now = START; },
    dispose() { for (const f of all) (f.dispose ?? f.pool.dispose).call(f.dispose ? f : f.pool); group.removeFromParent(); },
  };
}
export { TRAIL };

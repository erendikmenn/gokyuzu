// Other aircraft in a mission and the pilots that fly them (interface: src/missions/systems/index.js; how one flies:
// craft.js; brains to give it: pilots.js; how they are drawn: fleet.js).
//
//   mission.fleet = [{ type: 'f16', paint: 'tr', n: 3 }, …]   everything this mission will ever show: its models, paints and
//                                                             programs are loaded and compiled in prepare()
//   air = env.sys.air
//   c = air.spawn({ id, type, paint, x, y, z, hdg, kt, brain })   an aircraft in flight (true airspeed, grid heading)
//   c.pos c.vel c.acc (Vector3) c.quat c.hdg c.pitch c.roll (deg) c.kt c.mach c.g c.burner 0..1 c.alive c.visible c.random()
//   c.brain = (c, dt, s) => { c.want = { x, y, z | hdg, alt | at, av, aa ; kt ; g … } }      (craft.js, once per step)
//   air.player      the player's aircraft in the same words (pos vel acc quat hdg pitch roll kt g T alive): a leader or a target
//   air.crafts      the ones there are (a hit one until it reaches the ground)
//   air.hit(c)      smoke, the pilot leaves it, it falls and is gone      air.remove(c)      just gone
//   air.wind        { x, z } m/s, the mission's steady wind: everybody's air moves with it
// A mission's own events come from its script (scripts.js: mission.air.script). reset() takes everything away: other systems
// spawn in their own reset(), which comes after this one's.
import { Vector3, Quaternion } from 'three';
import { Craft } from './craft.js';
import { TYPES } from './types.js';
import { KT, dirOf } from '../../util.js';

export { TYPES };
export const objectives = {};
export const objectiveMax = {};

const STEP = 1 / 60;

/** The player's aircraft as the other pilots see it, from the flight's view: his acceleration is measured, not asked for. */
function createPlayer(flight, type) {
  const was = new Vector3(), a = new Vector3(), end = new Vector3();
  let seen = false;
  const p = {
    id: 'player', player: true, T: TYPES[type] || TYPES.f16, pos: new Vector3(), vel: new Vector3(), acc: new Vector3(), quat: new Quaternion(),
    hdg: 0, pitch: 0, roll: 0, kt: 0, mach: 0, g: 1, burner: 0, alive: true, visible: true, onGround: false,
    read(dt) {
      const f = flight();
      if (!f || !f.position) return;
      end.copy(f.position); p.vel.copy(f.velocity); p.quat.copy(f.quaternion);
      p.pos.copy(end);
      p.hdg = Number(f.heading) || 0; p.pitch = Number(f.pitch) || 0; p.roll = Number(f.roll) || 0; p.g = f.gForce ?? 1; p.mach = f.mach || 0;
      p.kt = (f.airspeed || 0) / KT; p.onGround = !!f.onGround; p.alive = !f.crashed;
      p.burner = f.engines && f.engines[0] && f.engines[0].afterburner || 0;
      if (!(dt > 0)) { if (!seen) was.copy(p.vel); return; }
      if (!seen) { was.copy(p.vel); p.acc.set(0, 0, 0); seen = true; }
      a.copy(p.vel).sub(was).multiplyScalar(1 / dt); was.copy(p.vel);
      if (a.lengthSq() < 160 * 160) p.acc.lerp(a, 1 - Math.exp(-dt / 0.15));   // (a jump is a reset, not a turn)
    },
    /** Where he was `back` seconds before the end of this frame. */
    at(back) { p.pos.copy(end).addScaledVector(p.vel, -back); },
    clear() { seen = false; p.acc.set(0, 0, 0); },
  };
  return p;
}

/** The sky without pictures: what the tests fly, and what create() draws. */
export function createAir({ groundAt = null, flight = () => null, playerType = 'f16', wind = null, fleet = null } = {}) {
  const crafts = [], player = createPlayer(flight, playerType);
  let made = 0;
  const air = {
    crafts, player, wind, t: 0, fleet,
    spawn(o) {
      const c = new Craft({ wind, id: `ucak-${++made}`, ...o });
      crafts.push(c);
      if (air.fleet) air.fleet.add(c);
      return c;
    },
    remove(c) {
      const i = crafts.indexOf(c);
      if (i >= 0) crafts.splice(i, 1);
      c.alive = false; c.visible = false;
      if (air.fleet) air.fleet.remove(c);
    },
    hit(c) {
      if (!c.alive) return;
      c.alive = false; c.hitT = c.t; c.random0 = c.random() < 0.5 ? -1 : 1;
      c.lights.nav = c.lights.strobe = c.lights.landing = false;
      if (air.fleet) air.fleet.hit(c);
    },
    find: (id) => crafts.find((c) => c.id === id) || null,
    clear() {
      while (crafts.length) air.remove(crafts[crafts.length - 1]);
      made = 0; air.t = 0; player.clear();
    },
    /** dt s of everybody's flying, in steps of at most 1/60 s; s: the runtime's sample, for the brains. */
    step(dt, s = null) {
      player.read(dt);
      if (!(dt > 0)) return;
      const n = Math.max(1, Math.min(12, Math.ceil(dt / STEP - 1e-3))), h = Math.min(dt, 0.4) / n;
      for (let k = 1; k <= n; k++) {
        player.at(h * (n - k));
        air.t += h;
        for (let i = 0; i < crafts.length; i++) { const c = crafts[i]; if (c.alive && c.brain) c.brain(c, h, s); }
        for (let i = 0; i < crafts.length; i++) crafts[i].step(h, groundAt);
      }
      for (let i = crafts.length - 1; i >= 0; i--) if (!crafts[i].visible) air.remove(crafts[i]);   // (fallen)
    },
  };
  return air;
}

export function create(o) {
  const w = o.mission.weather, { dx, dz } = dirOf(w && w.windKt ? w.windFromDeg : 0), k = w && w.windKt ? -w.windKt * KT : 0;
  const air = createAir({ groundAt: o.env.groundAt, flight: o.flight, playerType: o.mission.aircraft, wind: k ? { x: dx * k, z: dz * k } : null });
  const list = o.mission.fleet || [], height = () => (globalThis.innerHeight || 1080) * Math.min(globalThis.devicePixelRatio || 1, (o.quality && o.quality.pixelRatio) || 2);
  air.prepare = async () => {
    if (!list.length || !o.loader || !o.scene) return;
    const { createFleet } = await import('./fleet.js');
    air.fleet = await createFleet({ scene: o.scene, loader: o.loader, quality: o.quality, night: !!o.mission.night, smoke: (o.mission.systems || []).includes('combat'), groundAt: o.env.groundAt }, list);
    if (o.compile) await o.compile(air.fleet.root);
  };
  air.reset = () => { air.clear(); if (air.fleet) air.fleet.clear(); };
  air.update = (dt, s) => {
    air.step(dt, s);
    if (air.fleet) air.fleet.update(dt, air.crafts, o.camera, air.player.pos, height());
  };
  return air;
}

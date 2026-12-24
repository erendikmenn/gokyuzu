// Commemorative and display flights (interface: src/missions/systems/index.js): silence near a monument, the display smoke
// over it, a heart in the sky with its picture from above, a place in a formation and the picture of it left empty. The objectives: objectives.js.
//
//   mission.show = {
//     quiet  { x, z, r }        warnings and music fade within r m of a point (all the way at 60 % of it): aircraft and wind stay
//     smoke  { x, z, r }        the livery's display smoke is on within r m of a point, unless the pilot has used his own switch
//     siren  { x, z, due }      the sirens of 09.05, `due` s after the start
//     flag   { id, due, m, s }  a landmark's flag goes m metres down its pole within s seconds of `due` (flag.js)
//     horn   { x, z }           a ship answers the greeting
//     mass   kg                 what the helicopter weighs (no cargo: a rotor with something to spare in thin air)
//     flight { type, paint, path, alt, kt, over }     a formation of four, the player number three (formation.js; needs 'air')
//   }
//   A figure objective brings its long-lived trail (trail.js); picture() draws it from above for the result card and "Paylaş".
import { clamp } from '../../util.js';
import { objectives, objectiveMax } from './objectives.js';
import { createTrail } from './trail.js';
import { createFormation } from './formation.js';
import { createFlag } from './flag.js';
import { SMOKE_COLORS } from '../../../app/smoke.js';
import { aerialParams } from '../../../world-sf/environment-atmosphere.js';

export { objectives, objectiveMax };

/** The colour of a figure's smoke in the light of the day: sun and air as environment-atmosphere.js keeps them ([r, g, b]). */
export const smokeLight = (sun, air) => sun.map((v, i) => Math.min(1.25, v * 0.32 + (air ? air[i] : 0.35) * 0.9));

export function create(o) {
  const { mission, env, state, scene, camera, audio } = o, show = mission.show || {};
  if (show.flight && !env.sys.air) throw new Error(`${mission.id}: a formation needs the air system`);
  const figureDef = mission.objectives.find((d) => d.type === 'figure');
  const trail = figureDef ? createTrail(scene) : null, flag = show.flag ? createFlag(scene, show.flag) : null;
  const formation = show.flight ? createFormation(show.flight, { env, spec: state.def.spec, flight: o.flight }) : null;
  let quiet = 0, voice = null, mine = -1, lit = false, count = 0, rung = false, veil = false;

  /** k 0..1: warnings and music down, by the mission's sounds if it has them, else on the voice channel. */
  function hush(k) {
    // (near the monument of a commemorative flight a warning's word stands small and white: src/ui/missions-hud.js)
    if (mission.tribute && typeof document !== 'undefined' && veil !== k > 0.5) document.documentElement.classList.toggle('gkq-silent', veil = k > 0.5);
    const S = env.sys.sound;
    if (S && S.quiet) { S.quiet(k); return; }
    const q = Math.round(k * 20) / 20;
    if (q === quiet || !audio || !audio.setVolumes) { quiet = q; return; }
    if (quiet === 0 || voice == null) voice = audio.volumes ? audio.volumes.voice : 1;
    quiet = q;
    audio.setVolumes({ voice: voice * (1 - 0.8 * q) });   // (a real warning is still there, from far away)
  }
  /** The livery's smoke; once the pilot has touched the switch it is his. */
  function smoke(on) {
    const s = state.smoke;
    if (!s || s.on !== mine) return;
    s.on = mine = on ? 0 : -1;
  }
  const near = (p, s) => Math.hypot(s.x - p.x, s.z - p.z);
  function weigh() { const f = show.mass && o.flight && o.flight(); if (f && f.setMass) f.setMass(show.mass); }

  const sys = {
    formation, trail, flag, figure: null, greeted: false,
    async prepare() { weigh(); },   // (before the first start: the collective is trimmed for it)
    reset() {
      weigh();
      mine = -1; count = 0; rung = false; sys.greeted = false;
      if (mission.tribute && audio && audio.hush) audio.hush.crash = false;   // (the screen goes dark without a sound)
      if (state.smoke && (mission.tribute || trail)) state.smoke.hinted = true;   // (the mission says when there is smoke)
      if (trail) { trail.clear(); trail.at(figureDef.x, figureDef.y, figureDef.z); }
      if (formation) formation.reset();
      if (flag) flag.reset();
      hush(0);
    },
    update(dt, s, phase) {
      const run = phase === 'run' && dt > 0;
      if (show.quiet) hush(phase === 'run' || phase === 'ending' ? clamp((show.quiet.r - near(show.quiet, s)) / (0.4 * show.quiet.r), 0, 1) : quiet);
      if (show.smoke && run) smoke(near(show.smoke, s) < show.smoke.r);
      if (show.siren && run && !rung && s.t >= show.siren.due) { rung = true; env.sys.sound?.play?.('siren-0905', show.siren); }
      if (flag && run) flag.update(s.t);
      if (show.horn && run && !rung && sys.greeted) { rung = true; env.sys.sound?.play?.('ship-horn', show.horn); }
      if (formation) formation.update(dt);
      const f = trail && sys.figure;
      if (!f || !run) return;
      if (!lit && aerialParams.sunColor) {
        lit = true;
        const c = aerialParams.sunColor, a = aerialParams.ambient;
        trail.light(smokeLight(c, a));
      }
      if (f.count < count) trail.clear();                 // (he began again)
      count = f.count;
      if (f.drawing && f.status === 'active') {
        smoke(true);
        const m = state.smoke;
        trail.add(s.x, s.y - 1, s.z, s.t, m && m.on >= 0 ? SMOKE_COLORS[m.colors[m.on]] || SMOKE_COLORS.white : m ? null : SMOKE_COLORS.white);
      }
    },
    control(inp, dt) { return formation ? formation.control(inp, dt) : inp; },
    finish() { if (show.quiet) hush(show.quiet.r ? 1 : 0); },
    /** For the card → a canvas, else null: the figure from above, once it is drawn; the formation from below, a place empty in it.
     *  render(): the scene through the camera, now. */
    picture(render) {
      const f = sys.figure, L = formation && formation.lead;
      if (!(f && f.shape) && !L || typeof document === 'undefined') return null;
      const p = camera.position.clone(), q = camera.quaternion.clone(), fov = camera.fov, far = camera.far, W = 1200, H = 630;
      const fleet = L && env.sys.air.fleet, look = (h) => { camera.updateMatrixWorld(true); if (fleet) fleet.update(0, env.sys.air.crafts, camera, env.sys.air.player.pos, h); };
      if (L) formation.seen(camera);
      else {
        const down = 66 * Math.PI / 180, high = f.line.h * 1.62, back = high / 2 / Math.tan(19 * Math.PI / 180);
        trail.widen(4.5);          // (a line of about 3 px on the card)
        camera.position.set(figureDef.x - f.ax.dx * back * Math.cos(down), figureDef.y + back * Math.sin(down), figureDef.z - f.ax.dz * back * Math.cos(down));
        camera.lookAt(figureDef.x, figureDef.y - 120, figureDef.z);
      }
      look(H);
      camera.fov = L ? 28 : 38; camera.far = Math.max(far, 60000); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      // (the ground is chosen for the place one looks from and brings only a few new tiles into each frame)
      const ground = !L && state.world && state.world.terrain;
      if (ground && ground.update) for (let i = 0; i < 12; i++) ground.update(0.05, camera);
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      try {
        const g = render(), k = Math.max(W / g.width, H / g.height);
        c.getContext('2d').drawImage(g, (g.width - W / k) / 2, (g.height - H / k) / 2, W / k, H / k, 0, 0, W, H);
      } finally {
        camera.position.copy(p); camera.quaternion.copy(q); camera.fov = fov; camera.far = far; camera.updateProjectionMatrix(); look(globalThis.innerHeight || H);
      }
      return c;
    },
  };
  return sys;
}

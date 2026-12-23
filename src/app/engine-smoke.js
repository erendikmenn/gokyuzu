// The dark exhaust trail of an old turbojet: the F-4E 2020's J79s. Same trails as the display smoke (./smoke.js) in a
// system of its own: thin, short-lived, always on by itself; thickest at high dry power, almost gone with the
// afterburner burning the soot. How dark it is and when is a judgement by eye, not from the data sheet.
import * as THREE from 'three';
import { createSmoke } from './smoke.js';

/** aircraft → exhaust exits in the body frame (m), used where the model has no node `nozzle_1` / `nozzle_2`. */
export const SMOKY = { f4: [[-0.72, -0.25, 4.7], [0.72, -0.25, 4.7]] };
const SOOT = [0.075, 0.062, 0.05];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Thickness 0–1 of one engine's trail. n1 as a fraction; no trail standing still (it would pile up behind the nozzle). */
export function sootDensity(engine, airspeed) {
  if (!engine || engine.running === false || !(engine.n1 > 0)) return 0;
  return (0.12 + 0.88 * smooth(0.7, 0.98, engine.n1)) * (1 - 0.9 * smooth(0, 0.35, engine.afterburner || 0)) * smooth(20, 45, airspeed);
}

/** null for an aircraft with a clean exhaust, and on phones (one more full-width transparent strip in the chase view). */
export function createEngineSmoke(scene, id, { phone = false } = {}) {
  const points = SMOKY[id];
  if (!points || phone) return null;
  const smoke = createSmoke(scene, { preset: 'desktop', maxEmitters: points.length });
  smoke.mesh.name = 'engine_smoke';
  const u = smoke.material.uniforms;
  u.uLife.value = 9; u.uW0.value = 0.35; u.uGrow.value = 0.55; u.uSink.value = 0; u.uOpacity.value = 0.42; u.uNear.value = 7;
  const emitters = points.map(() => smoke.emitter()), colors = points.map(() => [...SOOT, 0]);   // (fourth number: density)
  const at = new THREE.Vector3();
  let object = null, nodes = [], time = 0;
  return {
    smoke,
    update(rigNow, flight, dt, light) {
      if (object !== rigNow.object) {   // (the full model replaces its stand-in in flight)
        object = rigNow.object; nodes = points.map((_, i) => object.getObjectByName(`nozzle_${i + 1}`) || null);
      }
      if (light?.sunColor) smoke.setLighting(light);
      object.updateWorldMatrix(true, false);   // (getWorldPosition brings a nozzle's own parents up to date)
      points.forEach((p, i) => {
        const d = flight.crashed ? 0 : sootDensity(flight.engines?.[i], flight.airspeed);
        if (nodes[i]) nodes[i].getWorldPosition(at); else at.set(...p).applyMatrix4(object.matrixWorld);
        colors[i][3] = d;
        emitters[i].emit(at, d > 0.03, colors[i]);
      });
      time += dt;
      smoke.update(time);
    },
    clear() { smoke.clear(); },
    dispose() { smoke.dispose(); },
  };
}

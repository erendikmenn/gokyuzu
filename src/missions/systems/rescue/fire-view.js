// The forest fire as one sees it: flames, sparks, the smoke column, burnt ground, pines, steam where water lands, the falling
// water itself. Everything follows fire-sim.js; nothing here decides anything.
import * as THREE from 'three';
import { createPuffs, createFlames, createSheet } from './fx.js';
import { createBurnt, createForest } from './ground.js';
import { rng, clamp } from '../../util.js';

const TREES = 'assets/sf/city/packs/trees/species_lod1.glb';
/** How much of it: phones and the low preset fewer pieces, each a little larger. */
export const SIZE = {
  low: { stems: 2, smoke: 30, s0: 42, s1: 132, dense: 0.74, veil: 10, flames: 96, sparks: 20, pines: 620, clumps: 3, near: 60, step: 16, steam: 14, sheet: 56 },
  medium: { stems: 2, smoke: 46, s0: 33, s1: 116, dense: 0.70, veil: 14, flames: 160, sparks: 40, pines: 1200, clumps: 6, near: 72, step: 12, steam: 26, sheet: 110 },
  high: { stems: 3, smoke: 84, s0: 28, s1: 100, dense: 0.56, veil: 32, flames: 260, sparks: 80, pines: 2000, clumps: 6, near: 130, step: 9, steam: 36, sheet: 170 },
};

/** The column: how long a puff lives (s), how high it gets (m), how much of the climb comes early. */
export const COLUMN = { life: 92, rise: 640, quick: 0.3 };

export async function createFireView(o) {
  const { sys, spec, env, loader, scene, quality, touch, world } = o, fire = sys.fire, F = spec.fire, wind = sys.wind;
  const Z = SIZE[touch || quality.id === 'low' ? 'low' : quality.id === 'medium' ? 'medium' : 'high'];
  const origin = new THREE.Vector3(F.x, env.groundAt(F.x, F.z), F.z), r = rng(77), group = new THREE.Group(); group.name = 'forest_fire';
  const at = new THREE.Group(); at.position.copy(origin); group.add(at);

  const flames = createFlames({ fire, flames: Z.flames, sparks: Z.sparks, origin });
  // a puff begins over a burning cell, the hotter the likelier: the low smoke all along the front, the column over a few places in it, so
  // that each puff rises into the one before it
  const birth = (part) => (i, v) => {
    let k = part(i) * Math.max(0.001, total), c = 0; for (; c < fire.n - 1; c++) { k -= fire.s[c]; if (k <= 0) break; }
    v.set(fire.x[c] - origin.x + (r() - 0.5) * 7, fire.y[c] - origin.y + 3 + 5 * r(), fire.z[c] - origin.z + (r() - 0.5) * 7, total > 0.3 ? clamp(0.30 + 0.75 * fire.s[c], 0, 1) * clamp(0.25 + strength * 0.8, 0, 1) : 0);
  };
  let total = 1, strength = 1;
  const sum = () => { total = 0; for (let i = 0; i < fire.n; i++) total += fire.s[i]; strength = fire.strength; };
  sum();
  const smoke = createPuffs({ n: Z.smoke, ...COLUMN, s0: Z.s0, s1: Z.s1, near: 16, lean: 0.42, dense: Z.dense, seed: 5, wind, from: [0.10, 0.086, 0.074], to: [0.42, 0.40, 0.38], glow: [2.3, 0.56, 0.07], cool: 42 }, birth((i) => (i % Z.stems + 0.5 + (r() - 0.5) * 0.3) / Z.stems));
  // the thick smoke low over the front, between the flames and the column
  const veil = createPuffs({ n: Z.veil, life: 17, rise: 74, s0: 20, s1: 56, near: 14, lean: 0.75, dense: 0.66, seed: 6, wind, from: [0.075, 0.062, 0.052], to: [0.27, 0.25, 0.23], glow: [3.6, 1.04, 0.16], cool: 32 }, birth((i) => (i * 0.618034 + r() * 0.08) % 1));
  // steam: where water came down, for a few seconds
  const spots = Array.from({ length: 24 }, () => ({ x: 0, y: 0, z: 0, sig: 0, t: 0 })); let last = -1, calm = 0;
  const steam = createPuffs({ n: Z.steam, life: 6, rise: 34, s0: 4.5, s1: 21, near: 8, lean: 0.6, dense: 0.5, seed: 9, wind, from: [0.78, 0.80, 0.82], to: [0.86, 0.88, 0.9] }, (i, v) => {
    const s = last >= 0 ? spots[Math.floor(r() * spots.length)] : null;
    if (!s || s.t <= 0) { v.set(0, -500, 0, 0); return; }
    v.set(s.x + (r() - 0.5) * s.sig * 2, s.y + 1, s.z + (r() - 0.5) * s.sig * 2, 0.55 + 0.45 * r());
  });
  const burnt = createBurnt({ fire, tex: flames.tex, origin, groundAt: env.groundAt, step: Z.step, smooth: !!quality.antialias });
  const sheet = createSheet(Z.sheet);
  sheet.uniforms.uWind.value.set(wind.x, 0, wind.z);

  const gltf = await loader.loadGLTF(TREES); let node = null; gltf.scene.traverse((q) => { if (q.name === 'pine_lod1') node = q; });
  const forest = node ? createForest({ scene: node, fire, origin, groundAt: env.groundAt, isWater: world.isWater, n: Z.pines, clumps: Z.clumps, near: Z.near, mid: Z.near * 3.6, shadows: quality.id === 'high' && quality.shadows && !touch, camera: o.camera }) : null;
  if (forest) { group.add(forest.group); group.userData.trees = forest.list; }
  at.add(flames.mesh, smoke.mesh, veil.mesh, steam.mesh);
  group.add(burnt.mesh, sheet.mesh);
  scene.add(group);

  return {
    group,
    reset() {
      sum(); origin.y = env.groundAt(F.x, F.z); at.position.copy(origin); if (forest) forest.group.position.copy(origin); burnt.mesh.position.copy(origin);
      flames.cells(true); burnt.all(); if (forest) forest.reset(); smoke.reset(true); veil.reset(true);
      for (const s of spots) s.t = 0; last = -1; steam.reset(false); steam.mesh.visible = true; sheet.reset(); flames.mesh.visible = true;
    },
    update(dt, s, wash, card) {
      if (dt > 0) sum();
      if (fire.settle(4)) flames.cells();
      flames.update(dt); flames.mesh.visible = total > 0.05 || !(dt > 0);
      smoke.update(dt); veil.update(dt); burnt.settle(24); burnt.update(dt); sheet.update(dt, card);
      if (forest) { forest.settle(quality.id === 'low' || touch ? 6 : 12, dt); forest.wash(s.x, s.z, wash); }
      calm -= dt; for (const q of spots) q.t -= dt;
      if (calm > 0) steam.update(dt); else if (dt > 0) steam.mesh.visible = false;
    },
    steam(p) {
      last = (last + 1) % spots.length; const q = spots[last];
      q.x = p.x - origin.x; q.z = p.z - origin.z; q.y = env.groundAt(p.x, p.z) - origin.y; q.sig = p.sig; q.t = 2.2;
      if (!(calm > 0)) { steam.reset(false); steam.mesh.visible = true; } calm = 9;
    },
    /** One piece of the falling water: from the foot of the bucket at (x, y, z). */
    sheet(x, y, z, vx, vz, tf) { const h = Math.max(2, y - env.groundAt(x, z)), n = Z.sheet > 100 ? 4 : 2; for (let i = 0; i < n; i++) sheet.emit(x, y, z, vx, vz, h, tf); },
  };
}

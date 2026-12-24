// A landmark's flag goes down to half-mast: its cloth is a piece of its own in every model of it (a name ending in _cloth or
// _flag), moved down along the pole. Nothing is drawn or loaded for it; the monument itself (src/world-sf/landmarks.js, a
// group that stands still and is never recomposed) is left alone.
import { clamp } from '../../util.js';

const CLOTH = /_(cloth|flag)$/;

/** def: { id: the landmark's, due s, m: how far down, s: how long it takes } */
export function createFlag(scene, def) {
  let group = null, down = 0, models = 0;
  const flag = {
    get down() { return down; },
    reset() { flag.set(0); },
    update(t) { flag.set(def.m * clamp((t - def.due) / def.s, 0, 1)); },
    set(m) {
      group ||= scene.getObjectByName(`landmark_${def.id}`) || null;
      const n = group ? group.children.length : 0;
      if (m === down && n === models) return;   // (a nearer model that arrives later gets its flag where it is by now)
      down = m; models = n;
      for (let i = 0; i < n; i++) for (const o of group.children[i].children) if (CLOTH.test(o.name)) { o.position.y = -m; o.updateMatrixWorld(true); }
    },
  };
  return flag;
}

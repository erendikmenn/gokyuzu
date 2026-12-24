// A quality picked in flight (settings, or the memory budget's step down). The world follows at once, but for the shadows and the water: the
// programs are made for those two, and a change of them asked every material for another one in a single frame, 3.2 s on an integrated card.
// They follow when the other programs are linked (src/core/program-switch.js); until then the world keeps what the present ones are for,
// whoever sets a quality meanwhile. ?qlink=0: at once, as before.
import { lighterScene } from '../core/quality.js';
import { loadCode } from '../core/load-code.js';

const KEPT = ['shadows', 'water', 'shadowMapSize', 'shadowCascades'];

/**
 * @param {object} o
 * @param {object} o.state   { world, lighter } of main.js; `qualityLink` is written here (tests, diagnosis)
 * @param {object} o.quality the preset everything was made for so far
 * @param {boolean} o.links  link ahead (not on the node path, not with ?qlink=0)
 * @param {() => void} o.rigs            makes the aircraft's shadow-only parts (they are made while shadows are on)
 * @param {() => void} o.shadowsChanged  the next frame draws the shadow map anew
 */
export function createLiveQuality({ renderer, scene, camera, state, quality, links, rigs, shadowsChanged, linkAhead = null }) {
  const drawn = {}, keep = (q) => { for (const k of KEPT) drawn[k] = q[k]; };
  const pending = (q) => q.shadows !== drawn.shadows || q.water !== drawn.water;
  let turn = 0;
  keep(quality);

  /** The world as `q` has it, lighter where fewer pixels were not enough, with the shadows and the water of the present programs. What casts
   *  under either of the two does so already, or still: only so are the programs of its shadows among those that are linked. */
  function show(q) {
    const l = state.lighter ? lighterScene(q) : q;
    state.world?.setQuality?.(links && pending(q) ? { ...l, ...drawn } : l, !!(q.shadows || (links && drawn.shadows)));
  }
  /** From the next frame on: what the programs depend on, and all of `q`. */
  function draw(q) {
    const changed = q.shadows !== drawn.shadows;
    if (changed) {
      renderer.shadowMap.enabled = q.shadows;
      if (q.shadows) rigs();
      scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    }
    shadowsChanged();   // (also a map of another size: in a picture that stands still it would be missing for two seconds)
    keep(q);
    show(q);
    // (three draws the shadow map before it counts the lights of the frame, so the first map with shadows asked for depth programs "without a
    // shadow", none of those linked ahead: the lights are counted here)
    if (changed && q.shadows && links) renderer.compile({ traverse() {}, traverseVisible() {} }, camera, scene);
  }
  async function link(q, still) {
    linkAhead ??= (await loadCode(() => import('../core/program-switch.js'))).linkAhead;
    const { waterLevel } = await loadCode(() => import('../world-sf/terrain-material.js'));
    const { sun, shadowsOn } = state.world.environment, water = waterLevel(q.water), t = performance.now();
    let was = null;
    if (!still()) return;
    if (q.shadows && !renderer.shadowMap.enabled) {   // (the aircraft's shadow-only parts: nothing casts yet, only their programs are wanted)
      renderer.shadowMap.enabled = true;
      try { rigs(); } finally { renderer.shadowMap.enabled = false; }
    }
    state.qualityLink = await linkAhead({
      renderer, scene, camera, still,
      // (twice: the world has a sweep of its own every second, and one that is under way began without the programs of this change)
      use: async () => { await state.world.sweep(); await state.world.sweep(); },
      on(some) {
        was = { shadows: renderer.shadowMap.enabled, cast: sun.castShadow, defines: [] };
        renderer.shadowMap.enabled = q.shadows; sun.castShadow = q.shadows !== false && shadowsOn;
        for (const o of some) { const d = o.material.defines; if (d && d.SF_WATER !== undefined && d.SF_WATER !== water) { was.defines.push([d, d.SF_WATER]); d.SF_WATER = water; } }
      },
      off() {
        renderer.shadowMap.enabled = was.shadows; sun.castShadow = was.cast;
        for (const [d, v] of was.defines) d.SF_WATER = v;
      },
    });
    state.qualityLink.ms = Math.round(performance.now() - t);
  }
  return {
    drawn, show,
    /** Resolves when the picture is all of `q`, or when another one was picked meanwhile. */
    set(q) {
      const mine = ++turn;
      state.lighter = false;
      if (!links || !pending(q) || !state.world?.environment) { draw(q); return Promise.resolve(); }
      show(q);
      return link(q, () => mine === turn).catch((e) => console.warn('[app] quality', e)).then(() => { if (mine === turn) draw(q); });
    },
  };
}

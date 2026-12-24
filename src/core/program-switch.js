// A setting the programs are made for (shadows on or off, how the water is drawn) can change in flight: the player picks another quality, or
// the card's memory runs short and the budget steps it down. Every material then asked for another program in the one frame after it: the
// picture stood still for 3.2 s on an integrated card. Here those programs are linked while the picture goes on with the present ones, and
// each is used for the first time on its own; three keeps both sets, so the change itself is a frame like any other.
// (WebGLRenderer. The setting is turned over only while renderer.compile looks at it, and back again before anything is drawn.)
import { compileAll } from './shadow-programs.js';

const SLICE = 6, TICK_USE_MS = 4, PASSES = 3;   // (one at a time where the browser links while the page waits: Firefox)

/** The drawn objects of `scene`, one for each program they can ask for: material, kind of object, what its geometry carries. */
export function kinds(scene) {
  const out = [], seen = new Set();
  scene.traverse((o) => {
    if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    const g = o.geometry, at = g ? Object.keys(g.attributes).sort().map((k) => k + g.attributes[k].itemSize).join() : '';
    const kind = `${o.isMesh ? 'm' : o.isPoints ? 'p' : o.isLine ? 'l' : 's'} ${!!o.isInstancedMesh} ${!!o.instanceColor} ${!!o.morphTexture} ${!!o.isBatchedMesh} ${!!o._colorsTexture} ${!!o.isSkinnedMesh} `
      + `${!!o.castShadow} ${!!o.receiveShadow} ${!!o.userData.shadowProxy} ${o.customDepthMaterial?.uuid} ${at} ${g ? Object.keys(g.morphAttributes).join() : ''}`;
    for (const m of [].concat(o.material)) {
      const key = m && `${m.uuid} ${kind}`;
      if (!m || seen.has(key)) continue;
      seen.add(key);
      out.push(o.material === m ? o : Object.create(o, { material: { value: m, writable: true } }));
    }
  });
  return out;
}

/**
 * Links every program `scene` will be drawn with after a change, over many ticks.
 * @param {object} o
 * @param {(some: THREE.Object3D[]) => void} o.on   makes the change (renderer.shadowMap.enabled, a light's castShadow, the defines of these
 *   objects' materials); `off` takes it back
 * @param {() => void} o.off
 * @param {() => boolean} [o.still]   false: no longer wanted
 * @param {() => Promise} [o.use]     uses linked programs for the first time, a few a tick (warm-queue.js sweep)
 * @returns {Promise<{ kinds: number, programs: number, passes: number }>}
 */
export async function linkAhead({ renderer, scene, camera, on, off, still = () => true, use = async () => {}, most = 20000, wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => performance.now() }) {
  const out = { kinds: 0, programs: 0, passes: 0 }, until = now() + most, link = async (o, c, s) => { renderer.compile(o, c, s); };
  const slice = renderer.extensions?.has('KHR_parallel_shader_compile') === false ? 1 : SLICE;
  // (what streams in meanwhile is made for the present setting: looked through again until nothing new is found)
  for (let pass = 0; pass < PASSES && still() && now() < until; pass++) {
    const had = new Set(renderer.info.programs), list = kinds(scene);
    out.passes++; out.kinds = list.length;
    for (let i = 0; i < list.length && still();) {
      const end = now() + TICK_USE_MS;
      do {
        const some = list.slice(i, i += slice), walk = { traverse: (fn) => some.forEach(fn), traverseVisible() {} };
        const both = () => compileAll(renderer, walk, camera, scene, link).catch(() => {});
        try { on(some); both(); } finally { off(); both(); }   // (the second time finds the present programs again and makes them current)
      } while (i < list.length && now() < end);
      await wait(16);
    }
    const fresh = renderer.info.programs.filter((p) => !had.has(p));
    out.programs += fresh.length;
    if (!fresh.length) break;
    while (still() && now() < until && fresh.some((p) => p.program && !p.isReady())) await wait(30);
    if (still()) await use();
  }
  return out;
}

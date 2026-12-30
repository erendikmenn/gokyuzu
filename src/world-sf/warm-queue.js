// Things that arrive in flight (landmark LODs, trees, airport buildings) made ready for their first draw a bit at a time:
// compileAsync only waits for the link. At its first use three still reads every program's logs and uniforms back (each
// read waits for the GPU process) and uploads every texture, all in the frame that first shows the object: 60 ms for a
// bridge on a fast Mac. Here about one program or a few MB of textures per tick, before the object is shown.

import { textureStrips } from '../core/texture-strips.js';

const TICK_MS = 16, TICK_BYTES = 4 << 20, TICK_USE_MS = 1;

/** Textures of an object's materials that are loaded but not on the GPU yet, each once. */
export function pendingTextures(obj, properties) {
  const out = new Set();
  obj.traverse((o) => {
    for (const m of o.material ? [].concat(o.material) : []) for (const v of Object.values(m)) {
      if (v && v.isTexture && !v.isRenderTargetTexture && v.version > 0 && v.image && !properties.get(v).__webglTexture) out.add(v);
    }
  });
  return [...out];
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {object} o
 * @param {() => boolean} o.active    false: nothing is paced (behind the loading screen, whose frames draw everything)
 * @param {() => boolean} o.textures  upload textures ahead too (not where GPU memory is short: they go up when drawn)
 * @param {(ms: number) => Promise} [o.wait]
 * @param {() => number} [o.now]
 * @returns {{ warm: (obj: THREE.Object3D, soon?: boolean) => Promise, sweep: () => Promise }} warm resolves when the object is
 *   ready; objects are served in order. soon: it is about to be drawn, its textures go up too (others may never need them),
 *   'now': also where memory is short, the next frame needs all of them. sweep: the same
 *   for every program linked by now and not used yet, whenever no object waits.
 */
export function createWarmQueue(renderer, { active, textures, wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => performance.now() }) {
  let tail = Promise.resolve(), waiting = 0, sweeping = null;
  const gl = () => renderer.getContext(), lost = () => gl().isContextLost();
  const usable = () => active() && renderer.isWebGLRenderer && !!renderer.properties;
  /** A program's first use. three's own check reads three logs back before the uniforms, each a wait of its own; it is off
   *  (main.js), a link that failed is reported here. */
  function use(p) {
    p.__warm = true;
    p.getUniforms();
    if (gl().getProgramParameter(p.program, gl().LINK_STATUS) === false && !lost()) console.error(`THREE.WebGLProgram: Shader Error ${p.type} ${p.name}: ${gl().getProgramInfoLog(p.program)}`);
  }
  async function usePrograms(list, giveWay = false) {
    let end = -Infinity;
    for (const p of list) {
      if (p.__warm || !p.program || !p.isReady()) continue;   // (another object's, released, or still linking: a later sweep)
      while (giveWay && waiting) await tail;   // (an object about to be shown goes first)
      if (now() >= end) { await wait(TICK_MS); if (lost()) return; end = now() + TICK_USE_MS; }   // (one that was drawn already costs nothing)
      if (!p.__warm && p.program) use(p);
    }
  }
  async function warm(obj, soon) {
    const job = typeof soon === 'object' ? soon : null;
    if (job?.stopped) return;
    const programs = new Set();
    obj.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) { const p = renderer.properties.get(m).currentProgram; if (p) programs.add(p); } });
    await usePrograms(programs);
    if (job?.stopped) return;
    const up = soon === 'now' || (soon && textures()) ? textureStrips(renderer, pendingTextures(obj, renderer.properties)) : null;
    if (job) job.upload = up;
    try {
      while (up && up.left && !lost()) {
        await wait(TICK_MS);
        if (lost() || job?.stopped) return;
        try { up.step(TICK_BYTES); } catch { /* the first draw tries again */ }
      }
    } finally {
      if (job) job.upload = null;
    }
  }
  return {
    warm(obj, soon = false) {
      if (!usable()) return Promise.resolve();
      waiting++;
      return (tail = tail.then(() => warm(obj, soon)).catch(() => {}).then(() => { waiting--; }));
    },
    sweep() {
      if (sweeping) return sweeping;
      if (!usable() || !renderer.info.programs.some((p) => !p.__warm)) return Promise.resolve();
      return (sweeping = usePrograms([...renderer.info.programs], true).catch(() => {}).then(() => { sweeping = null; }));
    },
  };
}

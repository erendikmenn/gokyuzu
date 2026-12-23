// Texture memory policy (robustness; wired by main.js through src/core/gpu-guard.js):
//  - GLBs loaded through the shared loader: textures larger than quality.textureMaxSize are downscaled once at load
//    (tablets / phones / integrated GPUs: a 4096² aircraft atlas is 89 MB of GPU memory with mipmaps, 22 MB at 2048²)
//  - with quality.releaseImages, sweep(scene) drops the decoded CPU copy (ImageBitmap / <img>, as large as the GPU copy
//    and kept for the page's lifetime by three.js) of every image texture in the scene once all textures sharing it are
//    on the GPU. Nothing needs it again: after a WebGL context loss the game reloads into the same flight instead of
//    restoring in place (src/core/gpu-guard.js). Canvas / video / data textures are never touched.
// Rules for code with image textures in the scene: do not dispose() one and draw it again, and do not clone() it after
// its first frame (a released texture has no image to upload from). needsUpdate on a released texture is ignored
// unless a new image was assigned (e.g. an anisotropy change applies from the next load).
// KTX2 textures (tools/assets/textures.mjs: aircraft, landmarks, airport buildings; full mip chain, ≤ 4096²) cannot be
// resized, so the cap drops their top mip levels instead (no work, no quality loss beyond the smaller size). Block
// compression takes 0.5–1 byte per texel instead of 4, so on phones and tablets (quality.deviceClass) the same memory
// budget allows twice the side: their cap is 2 × textureMaxSize (phone cockpit 1024 instead of 512, tablet 4096
// instead of 2048). Desktop classes keep textureMaxSize (same look as before, a quarter of the memory), and so does any
// device whose transcoder fell back to RGBA. With releaseImages the transcoded CPU copy is dropped after upload too.

const KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap',
  'displacementMap', 'lightMap', 'specularMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap',
  'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap', 'specularIntensityMap', 'specularColorMap',
  'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap'];

function texturesOf(root, compressed = false) {
  const bySource = new Map();
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!m) continue;
      for (const k of KEYS) {
        const t = m[k];
        if (!t || !t.isTexture || t.isDataTexture || !t.source) continue;
        if (compressed ? !isPlainCompressed(t) : t.isCompressedTexture) continue;
        let set = bySource.get(t.source);
        if (!set) bySource.set(t.source, (set = new Set()));
        set.add(t);
      }
    }
  });
  return bySource;
}
/** A 2D block-compressed (or transcoded-to-RGBA) texture with its mip chain in `mipmaps` (KTX2Loader output). */
const isPlainCompressed = (t) => !!t.isCompressedTexture && !t.isCompressedArrayTexture && !t.isCompressedCubeTexture && Array.isArray(t.mipmaps) && t.mipmaps.length > 0;
const RGBA = 1023;   // THREE.RGBAFormat: KTX2Loader's fallback when no compressed format is supported (4 bytes per texel)

/**
 * Drop the top mip levels of KTX2 textures larger than the cap (see the header). Textures sharing a source (clones,
 * the loader's shared KTX2 files) are handled once; a texture already at or below the cap is left alone.
 */
function capCompressed(root, limit, mobile, stats) {
  for (const [source, set] of texturesOf(root, true)) {
    const first = set.values().next().value;
    const cap = first.format === RGBA || !mobile ? limit : 2 * limit;
    const levels = first.mipmaps;
    let k = 0;
    while (k < levels.length - 1 && Math.max(levels[k].width, levels[k].height) > cap) k++;
    if (!k) continue;
    const w = levels[0].width, h = levels[0].height;
    let bytes = 0;
    for (let i = 0; i < k; i++) bytes += levels[i].data ? levels[i].data.byteLength : 0;
    for (const t of set) {
      t.mipmaps = t.mipmaps.slice(k);
      t.userData.downscaledFrom = [w, h];
      t.needsUpdate = true;
    }
    if (source.data && typeof source.data === 'object') { source.data.width = levels[k].width; source.data.height = levels[k].height; }
    stats.downscaled++;
    stats.savedMB += bytes / 1048576;
  }
}

/** Downscaled copy of a decoded image (ImageBitmap / HTMLImageElement / canvas) or null when not needed / possible. */
export async function shrinkImage(img, maxSize) {
  const w = img && (img.naturalWidth || img.width), h = img && (img.naturalHeight || img.height);
  if (!w || !h || Math.max(w, h) <= maxSize) return null;
  const s = maxSize / Math.max(w, h);
  const nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s));
  if (typeof createImageBitmap === 'function') {
    try {
      const b = await createImageBitmap(img, { resizeWidth: nw, resizeHeight: nh, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      if (b.width === nw && b.height === nh) return b;
      if (b.close) b.close();
    } catch { /* resize options unsupported: canvas below */ }
  }
  try {
    const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(nw, nh) : Object.assign(document.createElement('canvas'), { width: nw, height: nh });
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, nw, nh);
    if (typeof createImageBitmap === 'function') {
      const b = await createImageBitmap(c, { premultiplyAlpha: 'none' });
      if (!(typeof OffscreenCanvas === 'function' && c instanceof OffscreenCanvas)) { c.width = c.height = 0; }   // free the canvas backing store
      return b;
    }
    return c;
  } catch { return null; }
}

function freeze(tex) {
  // a released texture keeps its GPU copy: ignore re-upload requests while it has no image (a newly assigned image
  // uploads normally; for a compressed texture: newly assigned mipmaps)
  const hasData = tex.isCompressedTexture ? () => tex.mipmaps && tex.mipmaps.length > 0 && !!tex.mipmaps[0].data : () => !!(tex.source && tex.source.data);
  Object.defineProperty(tex, 'needsUpdate', {
    configurable: true, get() { return false; },
    set(v) { if (v === true && hasData()) { tex.version++; tex.source.needsUpdate = true; } },
  });
}
const isImage = (d) => !!d && ((typeof ImageBitmap !== 'undefined' && d instanceof ImageBitmap) || (typeof HTMLImageElement !== 'undefined' && d instanceof HTMLImageElement));
const MIN_PIXELS = 256 * 256;   // small images are not worth the bookkeeping

/**
 * createTexturePolicy(renderer, getQuality, backend) → { plugin, sweep(), stats } (backend: src/core/renderer-backend.js)
 *   plugin   GLTFLoader plugin factory: loader.register(policy.plugin)
 *   sweep(scene)  releases the CPU images whose textures are all on the GPU (call every few seconds)
 */
export function createTexturePolicy(renderer, getQuality, backend = null) {
  const stats = { downscaled: 0, savedMB: 0, released: 0, releasedMB: 0 };
  const maxTex = () => Math.min((renderer && renderer.capabilities && renderer.capabilities.maxTextureSize) || 16384, (getQuality() || {}).textureMaxSize || 16384);

  async function apply(root) {
    const limit = maxTex();
    const cls = (getQuality() || {}).deviceClass;
    capCompressed(root, limit, cls === 'phone' || cls === 'tablet', stats);
    const jobs = [];
    for (const [source, set] of texturesOf(root)) {
      const img = source.data;
      if (!img) continue;
      jobs.push((async () => {
        const small = await shrinkImage(img, limit).catch(() => null);
        if (small) {
          const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          stats.downscaled++;
          stats.savedMB += ((w * h - small.width * small.height) * 4 * 4 / 3) / 1048576;
          source.data = small;
          for (const t of set) { t.needsUpdate = true; t.userData.downscaledFrom = [w, h]; }
          if (img.close) img.close();
        }
      })());
    }
    await Promise.all(jobs);
  }

  /** Release the CPU copies of uploaded image textures found in `root` (every texture sharing a source must be uploaded). */
  function sweep(root) {
    const q = getQuality() || {};
    if (!q.releaseImages || !renderer || !root) return;
    // uploaded at its current version (src/core/renderer-backend.js; the WebGL renderer's own properties without one)
    const props = backend ? null : renderer.properties;
    const isReady = backend ? (t) => backend.textureReady(t) : (t) => { const p = props.get(t); return !!p.__webglTexture && p.__version === t.version; };
    const bySource = new Map();
    const visit = (t) => {
      if (!t || !t.isTexture || !t.source || t.isRenderTargetTexture || t.userData.keepData) return;
      const d = t.source.data;
      if (isPlainCompressed(t)) {
        if (!t.mipmaps[0].data || t.mipmaps[0].width * t.mipmaps[0].height < MIN_PIXELS) return;
      } else if (!isImage(d) || (d.naturalWidth || d.width) * (d.naturalHeight || d.height) < MIN_PIXELS) return;
      let set = bySource.get(t.source);
      if (!set) bySource.set(t.source, (set = new Set()));
      set.add(t);
    };
    root.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        if (!m) continue;
        for (const k of KEYS) visit(m[k]);
        if (m.envMap) visit(m.envMap);
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) visit(u.value);
      }
    });
    for (const [source, set] of bySource) {
      let ready = true;
      for (const t of set) {
        if (!isReady(t)) { ready = false; break; }
      }
      if (!ready) continue;
      const first = set.values().next().value;
      if (isPlainCompressed(first)) {
        // KTX2: the transcoded levels (shared by clones) are not needed once on the GPU
        let bytes = 0;
        for (const m of first.mipmaps) bytes += m.data ? m.data.byteLength : 0;
        for (const t of set) { t.mipmaps = []; freeze(t); }
        stats.released++;
        stats.releasedMB += bytes / 1048576;
        continue;
      }
      const img = source.data;
      const w = img.naturalWidth || img.width || 0, h = img.naturalHeight || img.height || 0;
      source.data = null;
      if (img.close) img.close();
      for (const t of set) freeze(t);
      stats.released++;
      stats.releasedMB += (w * h * 4) / 1048576;
    }
  }

  return {
    stats,
    /** GLTFLoader plugin (loader.gltf.register(policy.plugin)). */
    plugin: () => ({ name: 'gokyuzu_texture_policy', afterRoot: (result) => apply(result.scene || (result.scenes && result.scenes[0]) || { traverse() {} }) }),
    apply,
    sweep,
  };
}

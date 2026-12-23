// KTX2 (Basis Universal) copies of the game's standalone textures, opt-in with ?tex=ktx2 (docs/perf/ktx2-inventory.md).
// The GLB-embedded textures are KTX2 already (tools/assets/textures.mjs). The city facade atlas and the airport ground
// set are plain WebP / JPEG; tools/textures/encode_ktx2.py writes KTX2 copies (local evaluation, .cache/ktx2/, served
// by tools/serve.mjs as an overlay of /assets/) and lists them in assets/ktx2-manifest.json. Without the flag nothing
// here runs: no manifest request, no KTX2 download, the existing loaders unchanged.
// With the flag a texture loads as KTX2 only when the manifest lists it (no probing by 404); a missing manifest, a
// failed download or a failed transcode returns null and the caller keeps its PNG / JPEG / WebP path. The transcode
// uses the game's shared KTX2Loader (createAssetLoader().ktx2: transcoder files served locally from three's
// examples/jsm/libs/basis/, detectSupport done for the WebGL and the node renderer), through parse() so the result
// is never shared between callers (each one frees its own transcoded levels after upload).
import { assetData } from './assets.js';

const MANIFEST = 'assets/ktx2-manifest.json';

/** True when the page asked for KTX2 standalone textures (?tex=ktx2). */
export function ktx2Wanted() {
  try { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('tex') === 'ktx2'; } catch { return false; }
}

let manifest = null, manifestP = null;
/** The manifest (files: { 'assets/<source path>': { ktx2, codec, srgb, flipped, … } }), loaded once; {} when missing. */
export function ktx2Manifest() {
  if (!manifestP) {
    manifestP = assetData(MANIFEST, 'json').then((m) => (manifest = (m && m.files) || {})).catch((e) => {
      console.warn('[ktx2] no manifest, using the original textures:', (e && e.message) || e);
      return (manifest = {});
    });
  }
  return manifestP;
}
// requested at import under the flag (one round trip before the first texture needs it)
if (ktx2Wanted()) ktx2Manifest();

/** 'assets/sf/city/atlas/atlas_albedo.webp?v=…' (page-relative, root-relative or absolute) → its manifest key. */
function keyOf(url) {
  const p = String(url).split(/[?#]/)[0];
  const i = p.indexOf('assets/');
  return i >= 0 ? p.slice(i) : null;
}

/** Manifest entry of a source texture URL: synchronously (null until the manifest has loaded, or when unlisted). */
function ktx2Entry(url) {
  if (!ktx2Wanted() || !manifest) return null;
  const k = keyOf(url);
  return (k && manifest[k]) || null;
}

/** Same, waiting for the manifest. */
export async function ktx2EntryAsync(url) {
  if (!ktx2Wanted()) return null;
  await ktx2Manifest();
  return ktx2Entry(url);
}

/** Transcoded KTX2 texture for `entry` (a CompressedTexture / CompressedArrayTexture), or null on any failure. */
export async function loadKTX2(entry, ktx2Loader, tag = 'ktx2') {
  if (!entry || !ktx2Loader) return null;
  const url = keyOf(entry.ktx2) || entry.ktx2;
  try {
    const buf = await assetData(url, 'arrayBuffer');
    const bytes = buf.byteLength, t0 = performance.now();   // (parse transfers the buffer to the transcoder worker)
    const tex = await new Promise((resolve, reject) => ktx2Loader.parse(buf, resolve, reject));
    tex.userData.ktx2 = { url, codec: entry.codec, transcodeMs: Math.round(performance.now() - t0), bytes };
    return tex;
  } catch (e) {
    console.warn(`[${tag}] KTX2 ${url} failed, using the original:`, (e && e.message) || e);
    return null;
  }
}

/**
 * Drop a compressed texture's transcoded levels once uploaded (three keeps them otherwise). A later needsUpdate is a
 * no-op on both backends, but a dispose() followed by another draw would find no levels (WebGL throws in texStorage):
 * the callers never dispose these textures while still drawing them.
 */
export function releaseAfterUpload(tex) {
  const prev = tex.onUpdate;
  tex.onUpdate = (t) => {
    if (prev) prev(t);
    if (tex.mipmaps && tex.mipmaps.length) tex.mipmaps = [];
    tex.onUpdate = null;
  };
  return tex;
}

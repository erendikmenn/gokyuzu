// Liveries: a paint scheme on the same model. A livery package is a tiny GLB (blender/common/livery_glb.py) with one
// material per atlas of the model carrying only the new base-colour map, converted to KTX2 by tools/assets/textures.mjs
// like every exported GLB (phones load its .phone.glb: 1024² levels). Applying it swaps material.map on the rig's
// materials of the same name (the exterior's `skin`, the LOD's `skin_lod`): same meshes, same draw calls, the merged
// static parts (merge-static.js) keep their material objects, so the swap reaches them too.
//
// The published display-team liveries (SoloTürk, Türk Yıldızları: blender/aircraft/*/liveries/, ASSETS-LICENSE.md
// "Display-team liveries") and any local brand livery are built by the asset scripts: a model only names the index the
// asset build writes next to its GLBs, model.liveriesUrl → { <id>: { name, swatch: [c0, c1], url (relative to the
// index), materials: { <name>: { color, roughness, metalness } }, hide: [node names], hideMaterials: [material names],
// smoke: { color | colors, points: [[x, y, z], ...] } } }. A missing index means the standard paint only.
import { assetData } from '../core/assets.js';
import { cutParts } from './cut-parts.js';

const indexes = new Map();   // liveriesUrl → Promise<index>

/** Load (once) the livery index of a definition and keep it on def.liveries ({} without one). */
export function loadLiveryIndex(def) {
  const url = def && def.model && def.model.liveriesUrl;
  if (!url) { if (def) def.liveries = {}; return Promise.resolve({}); }
  if (!indexes.has(url)) {
    indexes.set(url, assetData(url, 'json').then((j) => {
      const out = {};
      for (const [id, e] of Object.entries(j || {})) if (e && e.url && /^[a-z0-9_-]+$/i.test(id)) out[id] = { ...e, url: new URL(e.url, url).href };
      return out;
    }).catch(() => ({})));
  }
  return indexes.get(url).then((ix) => { def.liveries = ix; return ix; });
}

/**
 * The livery a flight wears when none was chosen (`livery` null): the index entry marked `default: true` (a brand
 * livery that is the real scheme of the type, e.g. a display team's), else '' (the standard paint); after loadLiveryIndex.
 */
export function defaultLivery(def) {
  const L = (def && def.liveries) || {};
  return Object.keys(L).find((id) => L[id].default === true) || '';
}

/** The livery ids a definition offers ('' = the standard paint first); after loadLiveryIndex. */
export function liveryIds(def) {
  return ['', ...Object.keys((def && def.liveries) || {})];
}

/** Livery spec of a definition, or null for the standard paint / an unknown id; after loadLiveryIndex. */
export function liverySpec(def, id) {
  const L = def && def.liveries;
  return (id && L && L[id]) ? { id, ...L[id] } : null;
}

/**
 * Load a livery package: { spec, maps: Map<material name, Texture> } (null for the standard paint). The textures are
 * shared by every rig the livery is applied to (stand-in, full model).
 */
export async function loadLivery(loader, def, id) {
  const spec = liverySpec(def, id);
  if (!spec) return null;
  const maps = new Map();
  if (spec.url) {
    const gltf = await loader.loadGLTF(spec.url);
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) if (m && m.map && !maps.has(m.name)) maps.set(m.name, m.map);
    });
  }
  return { spec, maps };
}

/**
 * Paint a rig (its exterior or LOD stand-in) with a loaded livery, or put the standard paint back (livery null);
 * returns the number of materials changed. GLTF materials are shared through the loader's cache, so the first change
 * keeps the original map / colour / roughness / metalness on material.userData.liveryOrig and node visibility on
 * object.userData.liveryVis: painting another rig of the same model, or restoring, starts from the standard paint.
 * bare: without its missiles (commemorative flights), in any paint; the empty launchers stay.
 */
export const MISSILES = ['missile', 'seeker_dome', 'band_yellow', 'band_brown'];
/** The F-16's missiles have their nozzles in the airframe's trim (tools/assets/f16/exterior.mjs); the ends of the launchers beside them stay. */
const NOZZLES = { node: 'trim_body', cuts: [-1, 1].map((s) => ({ box: [[s > 0 ? 4.72 : -4.95, -0.16, 2.3], [s > 0 ? 4.95 : -4.72, 0.12, 2.5]] })) };
export function applyLivery(rig, livery, { bare = false } = {}) {
  if (!rig) return 0;
  const spec = livery ? livery.spec : null;
  const maps = livery ? livery.maps : new Map();
  const seen = new Set(), away = [...(spec && spec.hideMaterials || []), ...(bare ? MISSILES : [])];
  let n = 0;
  rig.object.traverse((o) => {
    const hideNode = !!(spec && spec.hide && spec.hide.includes(o.name) && !rig.carried?.has(o.name));   // (carried: a chosen store, ../weapons/hang.js)
    const hideMat = away.length > 0 && !!o.isMesh && [].concat(o.material).some((m) => m && away.includes(m.name));
    if (hideNode || hideMat) {
      if (o.userData.liveryVis === undefined) o.userData.liveryVis = o.visible;
      o.visible = false;
    } else if (o.userData.liveryVis !== undefined) {
      o.visible = o.userData.liveryVis;
      delete o.userData.liveryVis;
    }
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      const tex = maps.get(m.name);
      const p = spec && spec.materials && spec.materials[m.name];
      const orig = m.userData.liveryOrig;
      if (!tex && !p) {   // not painted by this livery: back to the standard paint if an earlier one changed it
        if (orig) { restore(m, orig); delete m.userData.liveryOrig; n++; }
        continue;
      }
      if (!orig) m.userData.liveryOrig = { map: m.map, color: m.color ? m.color.getHex() : null, roughness: m.roughness, metalness: m.metalness };
      else restore(m, orig);
      if (tex && m.map !== tex) {
        // the package's texture comes from a GLB too: same flipY / colour space as the one it replaces
        if (m.map) { tex.wrapS = m.map.wrapS; tex.wrapT = m.map.wrapT; tex.anisotropy = m.map.anisotropy; }
        m.map = tex;
        m.needsUpdate = true;
      }
      if (p) {
        if (p.color && m.color) m.color.set(p.color);
        if (typeof p.roughness === 'number') m.roughness = p.roughness;
        if (typeof p.metalness === 'number') m.metalness = p.metalness;
      }
      n++;
    }
  });
  const trim = rig.object.getObjectByName(NOZZLES.node);
  if (trim && (bare || trim.userData.whole)) cutParts(trim, bare ? NOZZLES.cuts : null);
  rig.livery = spec ? spec.id : '';
  return n;
}

function restore(m, o) {
  if (m.map !== o.map) { m.map = o.map; m.needsUpdate = true; }
  if (o.color !== null && m.color) m.color.setHex(o.color);
  m.roughness = o.roughness;
  m.metalness = o.metalness;
}

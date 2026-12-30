// W4 airports: parked aircraft at stands, ground service vehicles, windsocks and flood masts.
// Models: assets/sf/airports/props.glb (blender/airports/build_props.py): top-level nodes = prop types, origin on the
// ground (aircraft: nose-wheel contact point, nose -Z). All props.glb parts share one vertex-coloured material and are
// drawn by ONE BatchedMesh per airport (per-instance livery colour on the tails, per-instance visibility for LOD).
// The aircraft agents' LOD models (model.lodUrl) replace the props LODs for the aircraft closest to the camera; their
// untextured materials are collapsed into one vertex-coloured part so each agent LOD costs only a few draw calls.
import * as THREE from 'three';
import { optionalAirportManifest } from './airport-manifest.js';
import { nightCoat } from '../aircraft/night-skin.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isNetworkError } from '../core/assets.js';
import { loadCode } from '../core/load-code.js';
import { airportFiles } from './airports_ground.js';
import { setColliderOff } from './colliders.js';
import { proxyCaster, proxyGeometry, proxiesSupported, shadowProxy, shadowSideOf } from '../core/shadow-proxy.js';
import { LodBatch } from '../core/lod-batch.js';
import { coarser, loadSimplifier } from '../core/simplify.js';
import { inSlices, nextFrame } from '../core/slices.js';

const ROOT = new URL('../../', import.meta.url).href;
const NEAR_DIST = 900;
const NEAR_TRI_BUDGET = 0.7e6;

// ---------------------------------------------------------------- deterministic RNG
function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
/** Uniform [0, 1) from a position (quantized to 25 cm) and a type name: the same stand keeps its rank whatever the list. */
function stableRank(x, z, type) {
  let h = Math.imul(Math.round(x * 4), 73856093) ^ Math.imul(Math.round(z * 4), 19349663);
  for (let k = 0; k < type.length; k++) h = Math.imul(h ^ type.charCodeAt(k), 16777619);
  const r = rng(h >>> 0);
  r();
  return r();
}

// tail colours (sRGB hex) of the plain aircraft: colour schemes only. The names and marks of real airlines are part of the livery packages.
const TAILS_NARROW = ['#1b3a78', '#0e2a5a', '#0b6f78', '#7a1422', '#1f4fb0', '#f0b21a', '#e9ecef', '#0d1d44', '#3b73c4', '#1a1a1d', '#7fa6cf', '#1e5c3a'];
const TAILS_WIDE = ['#b3121c', '#0d1d44', '#e9ecef', '#1b3a78', '#006654', '#1a1a1d', '#8a1a2c', '#7fa6cf', '#c8102e', '#274b8c'];

// aircraft metrics for placement / collisions (along = metres forward of the nose wheel)
const AC = {
  airliner_narrow: { fus: [-13.7, 18.8, 2.0, 1.9, 11.8], wing: [-13.0, 3.6, 17.9, 1.0, 5.0] },
  airliner_wide: { fus: [-24.6, 31.4, 3.0, 2.5, 17.0], wing: [-22.0, 6.0, 30.0, 1.6, 7.5] },
  fighter_f16: { fus: [-2.5, 7.6, 4.8, 0.3, 4.9] },
  fighter_f22: { fus: [-3.85, 9.5, 6.8, 0.3, 5.1] },
  heli_uh60: { fus: [-2.2, 7.7, 1.3, 0.2, 4.0], rotor: [0, 8.2, 8.2, 3.0, 3.9] },
  // propsExtra (blender/airports/build_props_tr.py)
  ga_high: { fus: [-2.6, 3.7, 0.6, 0.3, 2.7], wing: [-1.3, 0.8, 5.5, 1.9, 2.4] },
  ga_low: { fus: [-2.4, 3.3, 0.6, 0.3, 2.3], wing: [-1.6, 0.9, 5.3, 0.7, 1.4] },
  bizjet: { fus: [-5.2, 7.4, 1.0, 0.6, 5.1], wing: [-6.0, 2.2, 7.9, 1.0, 2.4] },
  trainer: { fus: [-2.9, 4.9, 0.7, 0.4, 3.6], wing: [-2.4, 1.1, 5.2, 1.0, 1.8] },
  transport: { fus: [-9.5, 14.9, 2.3, 0.8, 7.0], wing: [-7.8, 2.4, 20.1, 4.6, 6.1] },
};
const LIGHT = { ga: 1, trainer: 1, transport: 1 };   // stand classes drawn from propsExtra, where the map has it
/** A light aircraft for a stand of a flying club or a base; a business jet only where its wings have room. */
function lightType(s, stands, r) {
  if (s.cls !== 'ga') return s.cls;
  if (r < 0.14 && stands.every((o) => o === s || Math.hypot(o.x - s.x, o.z - s.z) > 19)) return 'bizjet';
  return r < 0.6 ? 'ga_high' : 'ga_low';
}
const AGENT_ID = { airliner_narrow: ['a320neo', 'b737'], fighter_f16: ['f16'], fighter_f22: ['f22'], heli_uh60: ['uh60'] };

// ---------------------------------------------------------------- geometry helpers
const CARS = [[.36, '#e6e7e6'], [.52, '#a9adb0'], [.7, '#54585c'], [.83, '#17191b'], [.9, '#7c1a1c'], [.97, '#23406b'], [1, '#6b5d48']];
const carColor = (p) => { const k = stableRank(p.x, p.z, 'color'); return new THREE.Color(CARS.find((c) => k <= c[0])[1]); };

function toFloat(a) {
  if (a.array instanceof Float32Array && !a.normalized) return a;
  const n = a.count, k = a.itemSize, out = new Float32Array(n * k);
  for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) out[i * k + c] = a.getComponent(i, c);
  return new THREE.BufferAttribute(out, k);
}

/** Indexed geometry with exactly position, normal and a float RGBA colour attribute (fallback colour if missing). */
function normColorGeo(geo, fallback) {
  let g = geo.index ? geo.clone() : geo.clone();
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 4);
  const src = g.attributes.color;
  for (let i = 0; i < n; i++) {
    if (src) {
      col[4 * i] = src.getX(i); col[4 * i + 1] = src.getY(i); col[4 * i + 2] = src.getZ(i);
      col[4 * i + 3] = src.itemSize > 3 ? src.getW(i) : 1;
    } else {
      col[4 * i] = fallback.r; col[4 * i + 1] = fallback.g; col[4 * i + 2] = fallback.b; col[4 * i + 3] = 1;
    }
  }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.setAttribute('position', toFloat(g.attributes.position));
  g.setAttribute('normal', toFloat(g.attributes.normal));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(g.index.array), 1));
  g.morphAttributes = {};
  g.clearGroups();
  g.userData = {};   // (clone() hands on the source's object)
  return g;
}

// ---------------------------------------------------------------- props.glb library
// The host owns the source GLB. Region-local batches, lit materials and
// optional country models have the lifetime of their own map loader.
const libraries = new WeakMap();
let loggedMissing = false;
/** Prop types of one GLB by name, into `lib`; returns the material most of them share. */
function readLibrary(gltf, lib) {
      let shared = null;
      gltf.scene.updateMatrixWorld(true);
      for (const node of gltf.scene.children) {
        const inv = node.matrixWorld.clone().invert();
        const parts = [];
        node.traverse((o) => {
          if (!o.isMesh) return;
          const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
          let name = o.name;
          for (let p = o; p && p !== node; p = p.parent) if (/_tail|_lamp/.test(p.name)) name = p.name;
          const lamp = /_lamp/.test(name);
          if (!lamp && !o.material.map && !shared) shared = o.material;
          geo.userData.shared = true;
          parts.push({ geo, mat: lamp ? o.material.clone() : o.material, tail: /_tail/.test(name), lamp });
        });
        lib.set(node.name, parts);
      }
      return shared;
}
/** The light and military aircraft of a country with many small fields: only downloaded by a field that parks one. */
function loadExtra(ctx, entry) {
  const url = ROOT + airportFiles.propsExtra;
  if (!entry.extra || url !== entry.extraUrl) {
    entry.extraUrl = url;
    const task = ctx.loader.loadGLTF(url).then((gltf) => { readLibrary(gltf, entry.lib); });
    entry.extra = task;
    task.catch((e) => {
      if (isNetworkError(e)) { if (entry.extra === task) entry.extra = null; }
      else console.info('[airports] propsExtra', e.message);
    });
  }
  return entry.extra;
}
function loadLibrary(ctx) {
  const url = ROOT + airportFiles.props;
  const cached = libraries.get(ctx.loader);
  if (cached?.url === url) return cached.task;
  const source = ctx.airportPropsLoader ?? ctx.loader;
  const task = source.loadGLTF(url).then((gltf) => {
    const lib = new Map(), shared = readLibrary(gltf, lib);
    // the batch material: vertex colours x per-instance colour
    const bmat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: shared ? shared.roughness : 0.6, metalness: shared ? shared.metalness : 0.1,
    });
    bmat.name = 'apt-props';
    if (ctx.night) nightCoat(bmat);
    return { lib, bmat, extraLost: 0 };
  });
  libraries.set(ctx.loader, { url, task });
  task.catch((e) => {
    if ((isNetworkError(e) || e.name === 'AbortError') && libraries.get(ctx.loader)?.task === task) libraries.delete(ctx.loader);
  });
  return task;
}

// ---------------------------------------------------------------- agent LODs (optional)
const agentLibraries = new WeakMap();
/** Where the nose wheel of an aircraft model touches the ground: its contact_nose node, or, for a model exported without one, the
 *  place its flight data gives (a helicopter without a nose wheel: under its origin). */
export function noseContact(scene, spec) {
  scene.updateMatrixWorld(true);
  const contact = new THREE.Vector3(), v = new THREE.Vector3();
  let found = false, minY = Infinity;
  scene.traverse((o) => {
    if (!/^contact_/.test(o.name)) return;
    o.getWorldPosition(v);
    minY = Math.min(minY, v.y);
    if (/^contact_nose_?$/.test(o.name)) { contact.copy(v); found = true; }
  });
  if (found) return contact;
  if (!isFinite(minY)) minY = new THREE.Box3().setFromObject(scene).min.y;
  const nose = spec?.contacts?.find?.((c) => c.kind === 'nose');
  return contact.set(0, minY, nose ? nose.position.z : 0);
}
/** One aircraft model as what a field draws of it, as a generator (src/core/slices.js): 21 ms in one go on a laptop. */
export function* partsOf(id, scene, contact) {
  const textured = new Map();       // material -> [geo]   (maps / transparency kept as their own parts)
  const flat = [];                  // untextured opaque parts -> one vertex-coloured part
  let tris = 0, rough = 0, metal = 0, wsum = 0;
  const meshes = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (let a = o; a; a = a.parent) if (a.visible === false || /^interior$|screen_|_blur$/i.test(a.name)) return;
    meshes.push(o);
  });
  for (const o of meshes) {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const mat = mats[0];
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    geo.translate(-contact.x, -contact.y, -contact.z);
    const t = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    tris += t;
    if (mat.map || mat.transparent || mat.opacity < 1 || mat.alphaTest > 0) {
      if (!textured.has(mat)) textured.set(mat, []);
      textured.get(mat).push(geo);
    } else {
      flat.push(normColorGeo(geo, mat.color.clone().multiplyScalar(mat.emissive && mat.emissive.getHex() ? 1.2 : 1)));
      rough += (mat.roughness ?? 0.6) * t; metal += (mat.metalness ?? 0) * t; wsum += t;
    }
    yield;
  }
  const parts = [];
  if (flat.length) {
    const merged = mergeGeometries(flat, false);
    if (merged) {
      merged.computeBoundingSphere();
      merged.userData.shared = true;   // (all fields draw this one: unloading a field leaves it)
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: wsum ? rough / wsum : 0.6, metalness: wsum ? metal / wsum : 0.1 });
      m.name = `apt-${id}-flat`;
      parts.push({ geo: merged, mat: m });
    }
    yield;
  }
  for (const [mat, geos] of textured) {
    const norm = [];
    for (const g0 of geos) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {};
      for (const k of Object.keys(g.attributes)) g.setAttribute(k, toFloat(g.attributes[k]));
      norm.push(g);
      yield;
    }
    const merged = mergeGeometries(norm, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.userData.shared = true;
    parts.push({ geo: merged, mat });
    yield;
  }
  return parts.length ? { parts, tris } : null;
}
function loadAgentLod(id, ctx) {
  const base = ctx.assets ? ctx.assets + 'airports/' : airportFiles.base;
  let agentCache = agentLibraries.get(ctx.loader);
  if (!agentCache) agentLibraries.set(ctx.loader, agentCache = new Map());
  const key = base + ':' + id + ':' + (ctx.airportLodOverride?.[id] || '');
  if (!agentCache.has(key)) {
    agentCache.set(key, (async () => {
      try {
        // <map>/airports/manifest.json lists which agent LOD files existed at build time (no 404 probes)
        const man = await optionalAirportManifest(ctx.loader, base);
        if (man.lods && man.lods[id] === false && !(ctx.airportLodOverride && ctx.airportLodOverride[id])) return null;
        const mod = await loadCode(() => import(`../aircraft/${id}/model.js`));
        const rel = (ctx.airportLodOverride && ctx.airportLodOverride[id]) || (mod.model && mod.model.lodUrl);
        if (!rel) return null;
        const url = new URL(rel, ROOT).href;
        // no HEAD probe (Chromium reports HEAD/range probes as aborted); a missing file rejects -> props LOD stays
        const gltf = await ctx.loader.loadGLTF(url);
        const scene = gltf.scene, contact = noseContact(scene, (await loadCode(() => import(`../aircraft/${id}/spec.js`))).default);
        return await inSlices(partsOf(id, scene, contact), nextFrame);
      } catch (e) {
        agentCache.delete(key);
        if (!isNetworkError(e)) return null;
        throw e;
      }
    })());
  }
  return agentCache.get(key);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);

/**
 * The props batch where WebGL has no WEBGL_multi_draw (Firefox; also WebGPU on the node path, which has no multi-draw):
 * three.js then draws a BatchedMesh one instance at a time,
 * in the view and again in every shadow pass (SFO: 1,418 draw calls per frame against 360 in Chrome). This draws the
 * same instances as one InstancedMesh per part geometry, with the calls of the BatchedMesh used here (addGeometry,
 * addInstance, setMatrixAt, setColorAt, setVisibleAt, computeBoundingSphere). Hidden instances are left out of the
 * instance buffers: a change marks its part, flush() (updateProps, every frame; computeBoundingSphere) rewrites it.
 * ?multidraw=0 takes this path in any browser (A/B).
 */
class InstancedBatch extends THREE.Group {
  constructor(material) {
    super();
    this.material = material;
    this.geos = [];            // gid → geometry
    this.inst = [];            // iid → gid
    this.mat = [];             // iid → Matrix4 elements (Float32Array(16))
    this.col = [];             // iid → [r, g, b]
    this.vis = [];             // iid → visible
    this.meshes = [];          // gid → InstancedMesh
    this.dirty = new Set();    // gids to rewrite
  }
  addGeometry(g) { this.geos.push(g); return this.geos.length - 1; }
  addInstance(gid) { this.inst.push(gid); this.mat.push(new Float32Array(16)); this.col.push([1, 1, 1]); this.vis.push(true); this.dirty.add(gid); return this.inst.length - 1; }
  setMatrixAt(iid, m) { this.mat[iid].set(m.elements); this.dirty.add(this.inst[iid]); }
  setColorAt(iid, c) { const k = this.col[iid]; k[0] = c.r; k[1] = c.g; k[2] = c.b; this.dirty.add(this.inst[iid]); }
  setVisibleAt(iid, v) { v = !!v; if (this.vis[iid] !== v) { this.vis[iid] = v; this.dirty.add(this.inst[iid]); } }
  computeBoundingSphere() { this.flush(); }
  flush() {
    if (!this.dirty.size) return;
    if (!this.meshes.length) {   // first flush: one InstancedMesh per part, sized for all of its instances
      this.byGid = this.geos.map(() => []);
      this.inst.forEach((gid, iid) => this.byGid[gid].push(iid));
      const cap = this.byGid.map((l) => l.length);
      this.meshes = this.geos.map((g, gid) => {
        const im = new THREE.InstancedMesh(g, this.material, Math.max(1, cap[gid]));
        im.name = `${this.name}-${gid}`;
        im.castShadow = this.castShadow; im.receiveShadow = this.receiveShadow;
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap[gid]) * 3), 3);
        this.add(im);
        return im;
      });
      for (let gid = 0; gid < this.geos.length; gid++) this.dirty.add(gid);
    }
    for (const gid of this.dirty) {
      const im = this.meshes[gid], M = im.instanceMatrix.array, C = im.instanceColor.array;
      let n = 0;
      for (const iid of this.byGid[gid]) {
        if (!this.vis[iid]) continue;
        M.set(this.mat[iid], n * 16);
        const k = this.col[iid]; C[n * 3] = k[0]; C[n * 3 + 1] = k[1]; C[n * 3 + 2] = k[2];
        n++;
      }
      im.count = n;
      im.visible = n > 0;
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
      if (n) im.computeBoundingSphere();
    }
    this.dirty.clear();
  }
}
/** ?aptshadowproxy=0: every part casts itself again (A/B). */
const proxiesOn = () => typeof location === 'undefined' || new URLSearchParams(location.search).get('aptshadowproxy') !== '0';
const noMultiDraw = (renderer) => (typeof location !== 'undefined' && new URLSearchParams(location.search).get('multidraw') === '0')
  || !!(renderer && renderer.extensions && !renderer.extensions.has('WEBGL_multi_draw'));

/** Instanced set for an agent LOD (one InstancedMesh per part). */
class NearSet {
  constructor(name, parts, capacity, group, renderer) {
    this.meshes = parts.map((pt) => {
      const im = new THREE.InstancedMesh(pt.geo, pt.mat, Math.max(1, capacity));
      im.name = `apt-prop-${name}`;
      im.count = 0;
      im.castShadow = true;
      im.receiveShadow = true;
      im.visible = false;
      group.add(im);
      return im;
    });
    // every part is one shadow draw per cascade (9 per airliner type, both cascades: 36 at LTFM): the opaque parts cast
    // through one shadow-only InstancedMesh per face side with the same instances (src/core/shadow-proxy.js)
    const bySide = new Map();
    if (proxiesOn()) for (const im of this.meshes) if (proxyCaster(im, { instanced: true })) { const k = shadowSideOf(im.material); if (!bySide.has(k)) bySide.set(k, []); bySide.get(k).push(im); }
    for (const [side, list] of bySide) {
      if (list.length < 2) continue;
      if (!proxiesSupported(renderer)) break;   // (node path: no proxy, no geometry copy)
      const px = shadowProxy(renderer, proxyGeometry(list.map((im) => im.geometry)), side, Math.max(1, capacity));
      if (!px) break;
      px.name = `apt-prop-${name}-shadow`;
      px.count = 0;
      px.visible = false;
      group.add(px);
      for (const im of list) im.castShadow = false;
      this.meshes.push(px);
    }
  }
  set(list) {
    for (const im of this.meshes) {
      im.count = list.length;
      list.forEach((it, i) => {
        _q.setFromAxisAngle(UP, -it.h);
        im.setMatrixAt(i, _m.compose(_p.set(it.x, it.y, it.z), _q, _s));
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.visible = list.length > 0;
    }
  }
}

/** Start downloading props.glb now (createAirports: in parallel with the terrain of the start, see there). */
export function prefetchProps(ctx) { loadLibrary(ctx).catch(() => {}); }

// (out here: the boxes stay when their airport is let go, and a function written inside buildProps would keep all of it)
function standOn(c, terrain, x, z) { c.ground = () => terrain.getHeight(x, z); c.anchor = [x, z]; }

/** The aircraft, vehicles and lamps standing on a field; null where the map has none. Throws when the connection is lost (airports.js asks
 *  again; `clear` false by then: not now, the boxes would appear on the player). */
export async function buildProps(meta, ctx, colliders, clear = () => true) {
  const L = await loadLibrary(ctx).catch((e) => { if (isNetworkError(e)) throw e; if (!loggedMissing) console.info('[airports] props.glb', e.message); loggedMissing = true; return null; });
  if (!L) return null;
  const { lib, bmat } = L;
  const [ox, oz] = meta.origin;
  const group = new THREE.Group();
  group.name = `apt-props-${meta.icao}`;
  group.position.set(ox, 0, oz);
  const ground = (x, z) => ctx.terrain.getHeight(x + ox, z + oz);

  // ---------------- placements
  const aircraft = new Map();      // type -> [{x,y,z,h,color,pref}]
  const items = [];                // [{type, x, y, z, h, color?}] everything drawn from props.glb
  const addV = (type, x, z, h) => { if (lib.has(type)) items.push({ type, x, y: ground(x, z), z, h }); };
  const stands = meta.stands || [];
  if (airportFiles.propsExtra && (stands.some((s) => s.occ && LIGHT[s.cls]) || (meta.props || []).some((p) => p.t === 'family_car'))) await loadExtra(ctx, L).catch(() => loadExtra(ctx, L)).catch((e) => { if (isNetworkError(e) && ++L.extraLost < 5) throw e; });   // (a file that never comes does not keep the others)
  if (!clear()) return undefined;
  stands.forEach((s, i) => {
    const r = rng(i * 7919 + 17 + (meta.icao.charCodeAt(1) << 8));
    const h = s.h * Math.PI / 180;
    const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    const at = (along, right) => [s.x + fx * along + rx * right, s.z + fz * along + rz * right];
    const cls = s.cls || 'narrow';
    let type;
    if (cls === 'wide' || cls === 'cargo_wide') type = 'airliner_wide';
    else if (cls === 'fighter' || cls === 'fighter_has') type = s.model === 'f22' ? 'fighter_f22' : 'fighter_f16';
    else if (cls === 'heli') type = 'heli_uh60';
    else if (LIGHT[cls] && airportFiles.propsExtra) type = lightType(s, stands, stableRank(s.x, s.z, cls));
    else type = 'airliner_narrow';
    if (s.occ && lib.has(type)) {
      const tails = type === 'airliner_wide' ? TAILS_WIDE : TAILS_NARROW;
      const color = new THREE.Color().setStyle(tails[Math.floor(r() * tails.length)], THREE.SRGBColorSpace);
      const y = ground(s.x, s.z);
      const it = { type, x: s.x, y, z: s.z, h, color, pref: s.model, ac: true };
      if (!aircraft.has(type)) aircraft.set(type, []);
      aircraft.get(type).push(it);
      items.push(it);
      const a = AC[type];
      for (const key of ['fus', 'wing', 'rotor']) {
        const b = a[key];
        if (!b) continue;
        const [cx, cz] = at(b[0], 0);
        // its height goes with the ground under the aircraft, as the buildings' does (colliders.js addAirport): the field is
        // built on coarse terrain, and the aircraft is set down again when the fine one is there, up to 9 m away
        const c = colliders.addBox(cx + ox, cz + oz, h, b[1], b[2], b[3], b[4], type === 'heli_uh60' ? 'park halindeki helikopter' : 'park halindeki uçak');
        if (c) {
          standOn(c, ctx.terrain, s.x + ox, s.z + oz);
          (it.coll || (it.coll = [])).push(c);
        }
      }
    }
    // service vehicles
    if (type === 'airliner_narrow' || type === 'airliner_wide') {
      const W = type === 'airliner_wide';
      const k = W ? 1.0 : 0;
      if (s.occ) {
        if (r() < 0.8) {
          const lat = W ? 10 : 7.5;
          const a0 = W ? -18 : -11;
          addV('baggage_tractor', ...at(a0, lat), h);
          const nc = 1 + Math.floor(r() * 3);
          for (let c = 0; c < nc; c++) addV('baggage_cart', ...at(a0 - 3.4 - c * 3.6, lat), h);
        }
        if (r() < 0.55) addV('catering_truck', ...at(W ? -10.5 : 0.8, W ? 9.5 : 7.8), h - Math.PI / 2);
        if (r() < 0.4) addV('fuel_truck', ...at(W ? -24 : -13.5, W ? 15 : 10.5), h + (r() < 0.5 ? 0 : Math.PI));
        if (r() < 0.35) addV('tug', ...at(W ? 6 : 4.5, 0), h + Math.PI);
        if (r() < 0.5) addV('gpu', ...at(W ? 3 : 2.2, -3.5), h + Math.PI / 2);
        if (!s.jb && r() < 0.8) addV('stairs_truck', ...at(W ? -0.5 : 0.6, W ? -7.5 : -5.8), h + Math.PI / 2);
        if (!s.jb && r() < 0.25) addV('bus', ...at(W ? 10 : 12, -14 - k * 4), h + Math.PI / 2);
      }
      if (r() < 0.16) addV('car', ...at(W ? 14 : 11, (r() - 0.5) * 30), h + (r() < 0.5 ? 1 : -1) * Math.PI / 2);
      if (r() < 0.035) addV('bus', ...at(W ? 16 : 14, (r() - 0.5) * 24), h + (r() < 0.5 ? 1 : -1) * Math.PI / 2);
    } else if (type === 'fighter_f16' || type === 'fighter_f22') {
      if (r() < 0.45) addV('hmmwv', ...at(5 + r() * 3, 6 + r() * 2), h + 2.1);
      if (s.occ && r() < 0.6) addV('gpu', ...at(-1.5, -3.2), h + Math.PI / 2);
      if (s.occ && r() < 0.2) addV('fuel_truck_mil', ...at(-4, 9), h);
    } else if (type === 'heli_uh60' && r() < 0.3) {
      addV('hmmwv', ...at(-6, 12), h + 1.2);
    }
  });
  for (const p of meta.props || []) {
    if (p.t === 'family_car') {      // the car parks: the usual mix of colours, always the same car in the same bay
      if (lib.has(p.t)) items.push({ type: p.t, x: p.x, y: ground(p.x, p.z), z: p.z, h: (p.h || 0) * Math.PI / 180, color: carColor(p) });
      continue;
    }
    let hd = (p.h || 0) * Math.PI / 180;
    if (p.t === 'windsock' && !p.h) hd = 115 * Math.PI / 180;      // prevailing WNW wind -> sock points ESE
    addV(p.t, p.x, p.z, hd);
  }

  // ---------------- one BatchedMesh for every props.glb part (lamps: separate emissive InstancedMesh)
  const geoIds = new Map();          // type -> [{gid, tail}]
  const batchGeos = [];
  const lampParts = [];
  for (const type of new Set(items.map((it) => it.type))) {
    const list = [];
    for (const pt of lib.get(type)) {
      if (pt.lamp) { lampParts.push({ type, pt }); continue; }
      const g = normColorGeo(pt.geo, pt.mat.color || WHITE);
      batchGeos.push(g);
      list.push({ g, pt, tail: pt.tail });
    }
    geoIds.set(type, list);
  }
  let nV = 0, nI = 0, nInst = 0;
  for (const g of batchGeos) { nV += g.attributes.position.count; nI += g.index.count; }
  for (const it of items) nInst += geoIds.get(it.type).length;
  const batch = noMultiDraw(ctx.renderer) ? new InstancedBatch(bmat) : new LodBatch(Math.max(1, nInst), Math.max(3, nV), Math.max(3, nI), bmat);
  batch.name = `apt-props-batch-${meta.icao}`;
  batch.castShadow = true;
  batch.receiveShadow = true;
  for (const list of geoIds.values()) for (const e of list) e.gid = batch.addGeometry(e.g);
  for (const it of items) {
    _q.setFromAxisAngle(UP, -it.h);
    _m.compose(_p.set(it.x, it.y, it.z), _q, _s);
    it.ids = [];
    for (const e of geoIds.get(it.type)) {
      const iid = batch.addInstance(e.gid);
      batch.setMatrixAt(iid, _m);
      batch.setColorAt(iid, e.tail && it.color ? it.color : WHITE);
      it.ids.push(iid);
    }
  }
  batch.computeBoundingSphere();
  group.add(batch);
  const lamps = [];
  for (const { type, pt } of lampParts) {
    const list = items.filter((it) => it.type === type);
    const im = new THREE.InstancedMesh(pt.geo, pt.mat, list.length);
    list.forEach((it, i) => { _q.setFromAxisAngle(UP, -it.h); im.setMatrixAt(i, _m.compose(_p.set(it.x, it.y, it.z), _q, _s)); });
    im.computeBoundingSphere();
    group.add(im);
    if (!lamps.includes(pt.mat)) lamps.push(pt.mat);
  }

  // agent LODs for the nearest aircraft are optional and loaded later (addAgentLods) so they never delay the start
  const nearSets = [];
  let count = 0;
  for (const l of aircraft.values()) count += l.length;
  // re-grounding job (see airports_drape.js): items keep x/z; y and the batch matrices follow the terrain
  const s2 = [0, 0];
  const drapeJob = {
    n: items.length,
    sample(i) { s2[0] = items[i].x + ox; s2[1] = items[i].z + oz; return s2; },
    apply(i, h) {
      const it = items[i];
      if (Math.abs(it.y - h) <= 0.03) return false;
      it.y = h;
      _q.setFromAxisAngle(UP, -it.h);
      _m.compose(_p.set(it.x, it.y, it.z), _q, _s);
      for (const iid of it.ids) batch.setMatrixAt(iid, _m);
      return true;
    },
    done() { batch.computeBoundingSphere(); for (const e of nearSets) for (const it of e.list) it.near = undefined; },
  };
  const lampMeshes = [];
  group.traverse((o) => { if (o.isInstancedMesh && lamps.includes(o.material)) lampMeshes.push(o); });
  // per-item rank for density thinning: the item's place among the aircraft (or among the vehicles) ordered by a hash
  // of its own position and type, so a fraction f keeps exactly round(f × n) of them and a data edit elsewhere moves
  // at most a few across the threshold (it was a random number from the item's index in the list: any edit before it
  // reshuffled which aircraft low presets / phones keep, and the kept count wandered: LTFM 170 → 179 on phones)
  for (const group of [items.filter((it) => it.ac), items.filter((it) => !it.ac)]) {
    group.map((it) => [stableRank(it.x, it.z, it.type), it]).sort((a, b) => a[0] - b[0]).forEach(([, it], k, all) => { it.rank = (k + 0.5) / all.length; });
  }
  return { object: group, batch, parts: [...geoIds.values()].flat(), items, aircraft, nearSets, lamps, lampMeshes, drapeJob, timer: 0, origin: [ox, oz], lastDay: -1, aircraftCount: count };
}

const _cam = new THREE.Vector3();
export function updateProps(p, dt, camPos, day) {
  if (!p) return;
  if (p.batch.flush) p.batch.flush();   // (InstancedBatch: instance buffers after visibility / matrix changes)
  const d = Math.round(day * 20) / 20;
  if (d !== p.lastDay) {
    p.lastDay = d;
    for (const m of p.lamps) m.emissiveIntensity = 0.15 + (1 - d) * 4.0;
  }
  if (!p.nearSets.length) return;
  p.timer -= dt;
  if (p.timer > 0) return;
  p.timer = 0.5;
  const [ox, oz] = p.origin;
  _cam.set(camPos.x - ox, camPos.y, camPos.z - oz);
  for (const e of p.nearSets) {
    const scored = e.list.map((it, i) => ({ it, i, d: Math.hypot(it.x - _cam.x, it.z - _cam.z, it.y - _cam.y) }));
    scored.sort((a, b) => a.d - b.d);
    const nearLists = e.near.map(() => []);
    let tris = 0;
    for (const s of scored) {
      if (s.it.hidden) continue;
      let k = e.near.findIndex((n) => n.id === s.it.pref);
      if (k < 0) k = s.i % e.near.length;
      const n = e.near[k];
      const ns = p.nearScale ?? 1;
      const near = s.d < NEAR_DIST * ns && tris + n.tris < NEAR_TRI_BUDGET * ns;
      if (near) { nearLists[k].push(s.it); tris += n.tris; }
      if (s.it.near !== near) {
        s.it.near = near;
        for (const iid of s.it.ids) p.batch.setVisibleAt(iid, !near);
      }
    }
    e.near.forEach((n, k) => n.set.set(nearLists[k]));
  }
}

// quality: keep only a fraction of the parked aircraft / service vehicles (floodlights and windsocks always stay).
// Hidden aircraft also stop colliding.
const ALWAYS = new Set(['floodlight', 'windsock']);
export function setPropsDensity(p, acFrac, vehFrac, lodScale = 1) {
  if (!p) return;
  p.nearScale = lodScale;          // distance (and triangle budget) for the aircraft agents' detailed LODs
  const k = lodScale < 1 ? lodScale * lodScale : lodScale;   // (pixels of error and smallest size: more on the lower presets)
  p.batch.errorPx = 0.4 / k; p.batch.smallestPx = 0.7 / k; p.batch.errorTexels = 0.5 / Math.min(1, k);
  for (const it of p.items) {
    const keep = ALWAYS.has(it.type) || it.rank < (it.ac ? acFrac : vehFrac);
    it.hidden = !keep;
    for (const iid of it.ids) p.batch.setVisibleAt(iid, keep && !it.near);
    if (it.coll) for (const c of it.coll) setColliderOff(c, !keep);   // (also tells the sim worker's world mirror)
  }
  for (const e of p.nearSets) for (const it of e.list) it.near = undefined;
  p.timer = 0;
}

/** Coarser copies of the props for the distance and for the shadow map (background, after the game has started). At SFO's
 *  runway end every parked airliner stands 1.6 km away or farther: 461,000 triangles in the view and 404,000 in the shadow
 *  map for what 60,000 and 50,000 show. Made once per prop type and shared by all fields. ?aptlod=0: never (A/B). */
const VIEW_ERRORS = [0.05, 0.15, 0.4], SHADOW_ERRORS = [0.1, 0.25, 0.45];   // m
export async function addPropLevels(p, pause = () => null) {
  if (!p.batch.addLevels || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('aptlod') === '0')) return;
  const S = await loadSimplifier();
  if (!S) return;
  for (const { g, pt } of p.parts) {
    if (pt.levels) continue;
    pt.levels = { view: await coarser(S, g, VIEW_ERRORS, { pause }), shadow: await coarser(S, g, SHADOW_ERRORS, { shadow: true, pause }) };
  }
  await pause();
  p.batch.addLevels(p.parts.map(({ gid, pt }) => ({ gid, ...pt.levels })));
}

/** Load the aircraft agents' LOD models (background, after the game has started) and hook them into the near set. Throws when one was
 *  lost with the connection, after the others: called again it brings what is missing. */
export async function addAgentLods(p, ctx) {
  if (!p) return;
  let lost = null;
  for (const [type, list] of p.aircraft) {
    const had = p.nearSets.find((e) => e.type === type), entry = had || { type, list, near: [] };
    for (const id of AGENT_ID[type] || []) {
      if (entry.near.some((n) => n.id === id)) continue;
      const lod = await loadAgentLod(id, ctx).catch((e) => { lost = e; });
      if (!lod) continue;
      if (ctx.night && !lod.lit) { lod.lit = true; for (const { mat } of lod.parts) if (!mat.transparent) nightCoat(mat); }      // (all fields draw these)
      const set = new NearSet(`${type}-${id}`, lod.parts, list.length, p.object, ctx.renderer);
      if (ctx.precompile) for (const im of set.meshes) await ctx.precompile(im);   // shaders before the first draw
      entry.near.push({ id, set, tris: lod.tris });
    }
    if (entry.near.length && !had) p.nearSets.push(entry);
  }
  p.timer = 0;
  if (lost) throw lost;
}

// W4 airports: buildings (terminals, piers, hangars, garages, towers, jet bridges, military structures) from the
// Blender-built GLB assets/sf/airports/<icao>_buildings.glb. Every top-level node is one building whose origin sits on
// its footprint anchor at ground level; at runtime each node is dropped on the terrain, then all meshes are merged per
// material (few draw calls). Night: window materials (userData / name containing "glass" or "win") glow.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isNetworkError } from '../core/assets.js';
import { airportFiles } from './airports_ground.js';
import { proxyCaster, proxyGeometrySteps, proxiesSupported, shadowSideOf } from '../core/shadow-proxy.js';
import { casterProxy } from '../core/caster-batch.js';
import { drain, inSlices } from '../core/slices.js';

// One World flight can visit several different airport libraries. Capture
// the root before awaiting the request, even when a previous scene is closing.
const manifests = new Map();
export function assetManifest(loader, base = airportFiles.base) {
  if (!manifests.has(base)) {
    const pending = loader.loadJSON(base + 'manifest.json').catch((e) => {
      manifests.delete(base);
      if (isNetworkError(e)) throw e;
      return {};
    });
    manifests.set(base, pending);
  }
  return manifests.get(base);
}

/** again: the field may be unloaded and come back (its GLB is not kept in the loader's cache then). pause: waits for the next frame: in one
 *  go İstanbul's terminals took 46-69 ms, just after the start. */
export async function loadBuildings(meta, ctx, { again = false, pause = async () => {} } = {}) {
  const icao = meta.icao.toLowerCase();
  const base = ctx.assets ? ctx.assets + 'airports/' : airportFiles.base;
  const man = await assetManifest(ctx.loader, base);
  const file = man.buildings && man.buildings[icao];
  const root = new THREE.Group();
  root.name = `apt-buildings-${meta.icao}`;
  const [ox, oz] = meta.origin;
  root.position.set(ox, 0, oz);
  let emissive = [];
  const drapeGroups = [], textures = new Set();
  if (file) {
    const gltf = await ctx.loader.loadGLTF((ctx.map?.airportBases?.[icao] || base) + file, { cache: !again, pause });
    const casters = [];
    await pause();
    const merged = await inSlices(mergeSteps(gltf.scene, meta, ctx, { groups: drapeGroups, casters }), pause);
    for (const p of casters) { await pause(); const cut = await inSlices(p.cutSteps(), pause); await pause(); p.recut(cut); }
    for (const m of merged) root.add(m);
    emissive = collectEmissive(merged.filter((m) => !m.userData.shadowProxy));
    if (again) {   // the merged meshes are copies: the parts go now, the file's own (not shared) pictures with the field
      gltf.scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      for (const { material: m } of merged) for (const t of [m.map, m.emissiveMap, m.normalMap, m.roughnessMap, m.metalnessMap]) if (t && !t.userData.keepData) textures.add(t);
    }
  } else {
    const m = fallbackExtrusions(meta, ctx);
    root.add(m);
  }
  return { object: root, emissive, lastDay: -1, drapeGroups, textures: [...textures] };
}

/** Drop every top-level node onto the terrain (its origin = footprint anchor), then merge meshes by material. casters: takes the shadow proxies
 *  whose triangles the caller sorts (caster-batch.js recut); without it that is done here. */
export const groundAndMerge = (scene, meta, ctx, how) => drain(mergeSteps(scene, meta, ctx, how));

// Shorten an occupied arm to its parked length when the parked plane
// is replaced by the player. The outer 2.5 m on each end are rigid:
// keep the surveyed pivot, cabin, wheels and bellows at their own size.
// Only alter the private batch copy, never cached GLB vertices.
export function retractTunnel(geometry, {rx,rz,dx,dz,length}) {
  const p=geometry.attributes.position, scale=1/Math.hypot(dx,dz);
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), z=p.getZ(i);
    const along=((x-rx)*dx+(z-rz)*dz)*scale;
    const t=Math.min(1,Math.max(0,(along-2.5)/(length-5)));
    p.setX(i,x-dx*t);
    p.setZ(i,z-dz*t);
  }
}

/** groundAndMerge as a generator (slices.js): stops after every building and every material. */
export function* mergeSteps(scene, meta, ctx, { castShadow = true, groups = null, casters = null, proxy = shadowProxyOn() } = {}) {
  const [ox, oz] = meta.origin;
  const byMat = new Map();
  scene.updateMatrixWorld(true);
  const nodeInfo = [];
  for (const node of scene.children.slice()) {
    const ax = node.position.x, az = node.position.z;
    const arm = node.name.startsWith('jetbridge_') && meta.jetbridges?.[Number(node.name.slice(10))]?.retract;
    const g = ctx.terrain.getHeight(ax + ox, az + oz);
    node.position.y += g;
    node.updateMatrixWorld(true);
    const info = { ax: ax + ox, az: az + oz, g, ranges: [] };
    nodeInfo.push(info);
    node.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      let geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      if (arm) retractTunnel(geo,arm);
      if (Array.isArray(o.material)) {
        // split multi-material meshes by group
        for (const grp of geo.groups) {
          const sub = subGeometry(geo, grp.start, grp.count);
          push(byMat, mats[grp.materialIndex], sub, info);
        }
      } else push(byMat, o.material, geo, info);
    });
    yield;
  }
  const out = [];
  const bySide = new Map();   // shadow side → [{ mesh, entries, starts }] (casters for one shadow proxy)
  for (const [mat, entries] of byMat) {
    const norm = entries.map((e) => normalizeGeo(e.geo));
    yield;
    const merged = mergeGeometries(norm, false);
    if (!merged) continue;
    yield;
    let start = 0;
    const starts = [];
    norm.forEach((g, k) => {
      const count = g.attributes.position.count;
      entries[k].info.ranges.push([merged, start, count]);
      starts.push([start, count]);
      start += count;
    });
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, mat);
    m.name = `apt-bld-${mat.name || 'mat'}`;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    out.push(m);
    if (castShadow && proxy && proxyCaster(m)) {
      const k = shadowSideOf(mat);
      if (!bySide.has(k)) bySide.set(k, []);
      bySide.get(k).push({ mesh: m, entries, starts });
    }
    yield;
  }
  // every material's mesh is one shadow draw per cascade: the buildings cast through one shadow-only proxy per face
  // side instead (src/core/shadow-proxy.js; the same shadow map), draped with them (its ranges join the nodes' groups)
  for (const [side, list] of bySide) {
    if (list.length < 2) continue;
    if (!proxiesSupported(ctx.renderer)) break;   // (node path: the meshes keep casting, no geometry copy)
    const geo = yield* proxyGeometrySteps(list.map((c) => c.mesh.geometry));
    yield;
    const p = casterProxy(ctx.renderer, geo, side);
    if (!p) break;   // (node path: the meshes keep casting)
    if (p.recut) { if (casters) casters.push(p); else p.recut(); }
    let base = 0;
    for (const c of list) {
      c.mesh.castShadow = false;
      c.starts.forEach(([start, count], k) => c.entries[k].info.ranges.push([geo, base + start, count]));
      base += c.mesh.geometry.attributes.position.count;
    }
    p.name = `apt-bld-shadow-${side}`;
    out.push(p);
  }
  if (groups) groups.push(...nodeInfo.filter((n) => n.ranges.length));
  return out;
}

/** ?aptshadowproxy=0: every material's mesh casts itself again (A/B). */
function shadowProxyOn() {
  return typeof location === 'undefined' || new URLSearchParams(location.search).get('aptshadowproxy') !== '0';
}

function push(map, mat, geo, info) {
  if (!map.has(mat)) map.set(mat, []);
  map.get(mat).push({ geo, info });
}

function subGeometry(geo, start, count) {
  const g = geo.index ? geo.clone() : geo.clone();
  if (g.index) {
    const idx = g.index.array.slice(start, start + count);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.clearGroups();
  return g;
}

function normalizeGeo(g) {
  let geo = g.index ? g : g;
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  if (!geo.index) {
    const n = geo.attributes.position.count;
    const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
  } else if (!(geo.index.array instanceof Uint32Array)) {
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.index.array), 1));
  }
  geo.morphAttributes = {};
  return geo;
}

function collectEmissive(meshes) {
  const out = [];
  for (const m of meshes) {
    const mat = m.material;
    if (mat.emissiveMap || /glass|win|night|lamp|light/i.test(mat.name)) {
      const NIGHT = { fac_terminal: 1.1, fac_glass: 1.0, fac_office: 1.2, fac_garage: 1.0, fac_mil_stucco: 1.0, glass_cab: 0.8, glass_cab_ist: 0.8 };
      mat.userData.nightMax = mat.userData.nightMax ?? NIGHT[mat.name] ?? (mat.emissiveMap ? 1.2 : 1.0);
      if (!mat.emissiveMap && mat.emissive && mat.emissive.getHex() === 0) mat.emissive.set(0xffc98a);
      out.push(mat);
    }
  }
  return out;
}

export function updateBuildingLights(b, day, dist, cam) {
  const v = Math.round((1 - day) * 50) / 50;
  if (v === b.lastDay) return;
  b.lastDay = v;
  for (const mat of b.emissive) mat.emissiveIntensity = v * mat.userData.nightMax;
  void dist; void cam;
}

// ---------------------------------------------------------------- fallback (before the Blender GLB exists)
const COLORS = { terminal: 0xc9ccd0, pier: 0xd4d7da, hangar: 0xe2e3e0, garage: 0xa9a7a0, tower_cab: 0x6c7e8c, office: 0xb8b4aa,
  industrial: 0xbcb6a8, service: 0xb0aa9c, hotel: 0xc8c0b0, station: 0xc0c4c8, cargo: 0xc4c0b4, fire: 0xb86a52 };

function fallbackExtrusions(meta, ctx) {
  const [ox, oz] = meta.origin;
  const groups = new Map();
  for (const b of meta.buildings || []) {
    const g = ctx.terrain.getHeight(b.anchor[0] + ox, b.anchor[1] + oz) + (b.lift || 0);
    const geo = extrude(b.poly, b.holes || [], g + (b.minh || 0) - (b.minh ? 0 : 2 + (b.lift || 0)), g + b.h);
    if (!geo) continue;
    const col = COLORS[b.kind] || 0xbbbbbb;
    if (!groups.has(col)) groups.set(col, []);
    groups.get(col).push(geo);
  }
  const grp = new THREE.Group();
  for (const [col, geos] of groups) {
    const m = new THREE.Mesh(mergeGeometries(geos.map(normalizeGeo)), new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, side: THREE.DoubleSide }));
    m.castShadow = true; m.receiveShadow = true;
    grp.add(m);
  }
  return grp;
}

export function extrude(poly, holes, y0, y1) {
  const contour = poly.map(([x, z]) => new THREE.Vector2(x, z));
  if (contour.length < 3) return null;
  if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  const hs = holes.map((h) => { const v = h.map(([x, z]) => new THREE.Vector2(x, z)); if (!THREE.ShapeUtils.isClockWise(v)) v.reverse(); return v; });
  const tris = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = contour.concat(...hs);
  const pos = [], idx = [];
  for (const p of all) pos.push(p.x, y1, p.y);
  for (const t of tris) idx.push(t[0], t[2], t[1]);
  const ring = (pts, flip) => {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const k = pos.length / 3;
      pos.push(a.x, y0, a.y, b.x, y0, b.y, b.x, y1, b.y, a.x, y1, a.y);
      if (flip) idx.push(k, k + 2, k + 1, k, k + 3, k + 2); else idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  };
  ring(contour, true);
  for (const h of hs) ring(h, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const ng = geo.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

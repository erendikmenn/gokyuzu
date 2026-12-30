// The ground under a long flight (src/world-sf/terrain.js, terrain-batch.js): random courses at 60 to 900 kt over a made-up country of 33 km, with
// connections lost, files that are not there, no memory, qualities changed. The card is a stand-in that keeps what is copied to it, and what is drawn is
// read back from there: every point in view lies on one tile, no hole and no two; every tile has its own heights, its parent's to rise from, and its own
// picture in its place; what can be had in detail comes; the ground the aircraft stands on is the one drawn; and what was passed is given back.
// Run: node tests/terrain-streaming.test.mjs [seed] [--alpine|--atlas]
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { net, seconds, noMemory, NS, NV } from './small-world.mjs';
import { createTerrain } from '../src/world-sf/terrain.js';
console.warn = console.info = () => {};

const DEPTH = 6, ROOT = 32768, MIN = -ROOT / 2, Q = 64, TILE = 8 + NS * NS * 2 + ((NS * NS + 7) >> 3) + NV * NV;
const experiment = process.argv.includes('--atlas') ? 'atlas' : process.argv.includes('--alpine') ? 'alpine' : '';
const alpine = !!experiment;
const mix = (a, b, c) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const land = (x, z) => 260 + 240 * Math.sin(x / 2100) * Math.cos(z / 2900) + 90 * Math.sin(x / 700 + z / 500) + 12 * Math.sin(x / 90) * Math.sin(z / 110);
const height = (x, z) => Math.max(0, land(x, z));
const errAt = (L) => 400 / 3 ** L;
const splits = (L, i, j) => L < 3 || (L < DEPTH && mix(L + 40, i, j) > 0.12);                          // (some ground is not to be had finer)
const pictured = (L, i, j) => L < 2 || mix(L + 80, i, j) > 0.2;                                          // (nor every tile with a picture)

const nodes = [], known = new Map(), id = (L, i, j) => `${L}/${i}_${j}`;
(function grow(L, i, j) { const n = { L, i, j, size: ROOT / 2 ** L, kids: splits(L, i, j), img: pictured(L, i, j) }; n.x0 = MIN + i * n.size; n.z0 = MIN + j * n.size; nodes.push(n); known.set(id(L, i, j), n);
  if (n.kids) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) grow(L + 1, 2 * i + a, 2 * j + b); })(0, 0, 0);
const ranks = []; for (const n of nodes) { n.rank = (ranks[n.L] ??= []).length; ranks[n.L].push(n); }
const parentOf = (n) => (n.L ? known.get(id(n.L - 1, n.i >> 1, n.j >> 1)) : null);

/** A tile's file, and the heights that come out of it: one sample more than the grid on every side, in steps of its own. */
const made = new Map();
function heights(n) {
  let m = made.get(n); if (m) return m;
  const v = new Float64Array(NS * NS), d = n.size / Q; let lo = Infinity, hi = -Infinity;
  for (let b = 0; b < NS; b++) for (let a = 0; a < NS; a++) { const h = height(n.x0 + (a - 1) * d, n.z0 + (b - 1) * d); v[b * NS + a] = h; lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const head = new Float32Array([lo, Math.max(hi - lo, 0.01) / 65535]), q = Uint16Array.from(v, (h) => Math.round((h - head[0]) / head[1])), y = new Float32Array(NS * NS), wet = new Uint8Array((NS * NS + 7) >> 3);
  for (let k = 0; k < q.length; k++) { y[k] = head[0] + q[k] * head[1]; if (v[k] === 0) wet[k >> 3] |= 128 >> (k & 7); }
  made.set(n, m = { head, q, y, wet, lo, hi });
  if (made.size > 700) made.delete(made.keys().next().value);
  return m;
}
const vertex = (n, a, b) => heights(n).y[(b + 1) * NS + a + 1];
function tileFile(n) {
  const { head, q, wet } = heights(n), b = new ArrayBuffer(TILE);
  new Float32Array(b, 0, 2).set(head); new Uint16Array(b, 8, NS * NS).set(q); new Uint8Array(b, 8 + NS * NS * 2, wet.length).set(wet); new Uint8Array(b, 8 + NS * NS * 2 + wet.length).fill(n.i * 7 + n.j * 13 & 255);
  return b;
}

const pictures = new Set();
globalThis.createImageBitmap = async (b) => { const name = await b.text(), p = { width: 512, height: 512, name, close() { assert.ok(pictures.delete(p), `${name} closed twice`); } }; pictures.add(p); return p; };

/** The card: textures are what was copied to them. A picture is its name, an array a name per layer and mip level, the heights numbers. */
function card() {
  const held = new Map(), own = new Set(), g = { held, version: new Map(), H: null, N: null, copies: 0 };
  const keep = (t) => { if (held.has(t)) return held.get(t); const m = t.isDataArrayTexture ? { layers: [] } : t.image?.name ? { name: t.image.name } : {}; held.set(t, m); own.add(t); t.addEventListener('dispose', () => { held.delete(t); own.delete(t); }); return m; };
  const rows = (from, to, at) => { const d = to.image, w = from.image.width, h = from.image.height, n = from.image.data.length / w / h, m = keep(to); m.data ??= new from.image.data.constructor(d.width * d.height * n);
    assert.ok(at.x + w <= d.width && at.y + h <= d.height, 'written beside the atlas');
    for (let r = 0; r < h; r++) m.data.set(from.image.data.subarray(r * w * n, (r + 1) * w * n), ((at.y + r) * d.width + at.x) * n); };
  g.renderer = {
    capabilities: { getMaxAnisotropy: () => 8, isWebGL2: true, maxTextureSize: 8192 }, extensions: { has: () => false }, domElement: { clientHeight: 900, addEventListener() {}, removeEventListener() {} }, properties: { get: () => ({}) }, state: { bindTexture() {}, activeTexture() {} },
    getContext: () => ({ getExtension: () => null, isContextLost: () => false }), initTexture: keep,
    copyTextureToTexture(from, to, box, at, l0 = 0, l1 = 0) {
      g.copies++;
      if (from.image?.data instanceof Float32Array) { g.H = to; const s = at.y / NV * (to.image.width / NV) + at.x / NV; g.version.set(s, (g.version.get(s) || 0) + 1); rows(from, to, at); return; }
      if (from.image?.data instanceof Uint8Array && from.image.width === NV) {
        if (from.format === THREE.RedFormat) { assert.ok(alpine); g.shelter = to; } else g.N = to;
        rows(from, to, at); return;
      }
      if (from.isDataArrayTexture && to.image.width > 1 && !l0) g.moved = (g.moved || 0) + 1;
      const m = keep(to), src = held.get(from), name = from.isDataArrayTexture ? src.layers[box.min.z]?.[l0] : src?.name;
      if (to.image.width === 1) return;
      assert.ok(src, 'copied from a texture that is gone');
      assert.ok(at.z > 0 && at.z < to.image.depth, `layer ${at.z} of ${to.image.depth}`);
      (m.layers[at.z] ??= [])[l1] = name;
    },
  };
  return g;
}

function files(r) {
  net.files.clear(); net.log.length = 0; net.down = false; net.delay = 40;
  net.files.set('terrain/index.json', { rootSize: ROOT, rootMinX: MIN, rootMinZ: MIN, tileBytes: TILE,
    nodes: nodes.map((n) => { const { lo, hi } = heights(n); return [n.L, n.i, n.j, n.kids ? 1 : 0, errAt(n.L), Math.floor(lo - errAt(n.L)), Math.ceil(hi + errAt(n.L)), 0, n.img ? 1 : 0]; }) });
  for (const f of ['waves_lo.png', 'waves.png', 'detail.png', 'water_depth.png']) net.files.set(f, 'x');
  net.files.set('terrain/index.bin', 'damaged'); net.files.set('terrain/pins.bin', 'damaged');
  const trouble = { p: 0, gone: new Set(), full: new Map() };
  const odd = (n) => { if (!trouble.p || n.L < 3) return null; const u = id(n.L, n.i, n.j), k = trouble.full.get(u) || 0; if (k < 2 && r() < trouble.p)   /* (the third failure in a row gives a tile up) */ { trouble.full.set(u, k + 1); return noMemory(); } return null; };
  net.files.set('.bin', (u, o) => { const L = +/h\/(\d+)\.bin$/.exec(u)[1], n = ranks[L][+/bytes=(\d+)-/.exec(o.headers.Range)[1] / TILE]; return odd(n) || tileFile(n); });
  net.files.set('.webp', (u) => { const n = known.get(/img\/(.*)\.webp$/.exec(u)[1]); if (trouble.gone.has(n)) return null; return odd(n) || id(n.L, n.i, n.j); });
  return trouble;
}

/** What is drawn: every tile in the scene with where its heights and its picture come from. */
function drawn(t, g) {
  const out = [], W = g.H ? g.H.image.width : 0, H = g.H && g.held.get(g.H).data, row = W / NV, layers = (tex, l) => g.held.get(tex)?.layers?.[l] || ['nothing'];
  for (const o of t.object.children) {
    if (!o.visible || !/^terrain /.test(o.name)) continue;
    assert.equal(!!o.material.userData.atlas, experiment === 'atlas');
    if (o.isInstancedMesh) {
      assert.equal(o.material.userData.uniforms.uGeoShelter?.value, g.shelter);
      assert.equal(!!g.shelter, alpine);
      const a = o.geometry.attributes, M = o.instanceMatrix.array;
      for (let k = 0; k < o.count; k++) {
        const s0 = a.iTile.getW(k), slot = s0 < 0 ? -s0 - 1 : s0, ox = (slot % row) * NV, oz = Math.floor(slot / row) * NV, layer = a.iTex.getY(k);
        out.push({ x0: M[k * 16 + 12] + o.position.x, z0: M[k * 16 + 14] + o.position.z, size: a.iTile.getX(k) * Q, morph: a.iTile.getZ(k), half: / half$/.test(o.name), stamp: `s${slot}:${g.version.get(slot)}`, y: (i, j) => H[((oz + j) * W + ox + i) * 2], py: (i, j) => H[((oz + j) * W + ox + i) * 2 + 1],
          xf: [a.iImg.getX(k), a.iImg.getY(k), a.iImg.getZ(k), a.iImg.getW(k)], picture: layer ? layers(o.material.userData.uniforms.uImgArr.value, layer) : null });
      }
    } else if (o.isMesh) {
      const u = o.material.userData.uniforms, P = o.geometry.attributes.position, Y = o.geometry.attributes.parentY;
      assert.equal(o.geometry.attributes.shelter?.count, alpine ? P.count : undefined);
      out.push({ x0: o.position.x, z0: o.position.z, size: P.getX(NV - 1), morph: u.uMorph.value, half: false, stamp: o.geometry.uuid, y: (i, j) => P.getY(j * NV + i), py: (i, j) => Y.getX(j * NV + i), mesh: true,
        xf: u.uImgXform.value.toArray(), picture: u.uImgArr ? layers(u.uImgArr.value, u.uImgLayer.value) : new Array(10).fill(g.held.get(u.uImg.value)?.name) });
    }
  }
  return out;
}

async function flight(seed, { search = '', phone = false, minutes = 4, tiles = 520, trouble = true } = {}) {
  location.search = alpine ? search + (search ? '&' : '?') + 'terrainExp=' + experiment : search;
  let q = seed * 7919 + 1; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, span = (a, b) => a + (b - a) * r();
  Math.random = r;
  const bad = files(r), g = card(), Q0 = { terrainError: 1, imageryMaxLevel: 0, maxImageryTiles: tiles, water: 'high', anisotropy: 8, deviceClass: phone ? 'phone' : 'desktop' };
  if (trouble) for (const n of nodes) if (n.L > 3 && n.img && mix(n.L + seed, n.i + 7, n.j) < 0.004) bad.gone.add(n);
  const presets = phone ? [{ id: 'low', ...Q0, terrainError: 1.6, imageryMaxLevel: -2, maxImageryTiles: 60 }, { id: 'medium', ...Q0, terrainError: 1.3, imageryMaxLevel: -1, maxImageryTiles: 90 }]
    : [{ id: 'high', ...Q0 }, { id: 'ultra', ...Q0, terrainError: 0.8 }, { id: 'medium', ...Q0, terrainError: 1.3, imageryMaxLevel: -1, maxImageryTiles: Math.round(tiles / 2) }, { id: 'high', ...Q0, maxImageryTiles: Math.round(tiles / 8) }];
  let preset = presets[0], x = span(-6000, 6000), z = span(-6000, 6000);
  pictures.clear();
  const t = await createTerrain({ quality: preset, renderer: g.renderer, focus: { x, z }, playable: true, region: {}, runways: { airports: [] }, landmarks: { landmarks: [] }, packs: {}, loader: {} });
  await t.ready;
  const atlas = Math.min(Math.round(t.quality.maxTiles * 1.1) + 32, +/terrainslots=(\d+)/.exec(search)?.[1] || Infinity);
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 1, 60000), look = new THREE.Vector3(), ray = new THREE.Vector3(), seen = new Map(), late = new Map(), what = { looks: 0, tiles: 0, levels: new Set(), half: 0, mesh: 0, most: 0, pictures: new Set() };
  let head = span(0, 6.28), turn = 0, kt = 0, agl = 0, pitch = 0, tLeg = 0, lost = 0, calm = 0, clock = 0;
  const say = (m) => `flight ${seed}${search}, ${clock.toFixed(1)} s, ${Math.round(x)} / ${Math.round(z)}, ${Math.round(kt)} kt, ${Math.round(agl)} m: ${m}`;
  const homes = Array.from({ length: 4 }, () => [span(-13000, 13000), span(-13000, 13000)]);
  let rest = false, cut = !trouble;
  while (clock < minutes * 60 + 110) {
    const dt = span(0.03, 0.1);
    if (clock > minutes * 60 && !rest) { rest = true; kt = 90; turn = 0.25; agl = 120; pitch = -0.1; net.down = false; lost = bad.p = 0; }   // (a slow circle without trouble: now everything comes)
    if (!cut && clock > minutes * 60 - 15) { cut = true; [x, z] = [span(-13000, 13000), span(-13000, 13000)]; net.down = true; lost = 99; tLeg = 20; agl = 150; }   // (the last place is reached without a connection)
    if (!rest && (tLeg -= dt) < 0) { tLeg = span(8, 40); kt = span(60, 900); turn = r() < 0.5 ? 0 : span(-0.2, 0.2); agl = r() < 0.6 ? span(4, 250) : span(250, 5000); pitch = span(-0.5, 0.25);
      if (r() < 0.15) [x, z] = homes[Math.floor(r() * 4)];   // (a new start, maybe where it was before)
      if (r() < 0.3) { preset = presets[Math.floor(r() * presets.length)]; t.setQuality(preset); calm = 0; }
      if (trouble && r() < 0.35) { net.down = true; lost = span(3, 50); }
      bad.p = trouble && r() < 0.3 ? 0.1 : 0; }
    if (lost > 0 && (lost -= dt) <= 0) net.down = false;
    calm = net.down || bad.p ? 0 : calm + dt;
    if (Math.abs(x) > 14500 || Math.abs(z) > 14500) head = Math.atan2(-x, z) + span(-0.5, 0.5);
    head += turn * dt; x += Math.sin(head) * kt * 0.5144 * dt; z -= Math.cos(head) * kt * 0.5144 * dt; clock += dt;
    cam.position.set(x, height(x, z) + agl, z); cam.lookAt(look.set(x + Math.sin(head) * 100, cam.position.y + Math.tan(pitch) * 100, z - Math.cos(head) * 100));
    t.update(dt, cam);
    await seconds(dt);
    if (r() > 0.25) continue;
    // ---- the picture of this frame ----
    what.looks++;
    const D = drawn(t, g), at = new Set();
    for (const d of D) {
      const L = Math.round(Math.log2(ROOT / d.size)), i = (d.x0 - MIN) / d.size, j = (d.z0 - MIN) / d.size, n = known.get(id(L, i, j));
      assert.ok(n, say(`a tile that does not exist: ${id(L, i, j)} (${d.size} m)`)); d.n = n;
      assert.ok(!at.has(n), say(`${id(L, i, j)} is drawn twice`)); at.add(n);
      what.levels.add(L); what.tiles++; if (d.half) what.half++; if (d.mesh) what.mesh++;
      assert.ok(d.morph >= 0 && d.morph <= 1, say(`rises to ${d.morph}`));
      if (seen.get(d.stamp) !== n) {   // (every vertex, once per tile that comes to the card)
        seen.set(d.stamp, n);
        const p = parentOf(n), oi = (n.i & 1) * 32, oj = (n.j & 1) * 32;
        for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) {
          if (d.y(a, b) !== vertex(n, a, b)) assert.fail(say(`${id(L, i, j)} vertex ${a},${b} is at ${d.y(a, b)}, not ${vertex(n, a, b)}`));
          const a0 = oi + (a >> 1), b0 = oj + (b >> 1), rise = !p ? vertex(n, a, b) : (vertex(p, a0, b0) + vertex(p, a0 + (a & 1), b0 + (b & 1))) / 2;
          if (Math.abs(d.py(a, b) - rise) > 0.02) assert.fail(say(`${id(L, i, j)} vertex ${a},${b} rises from ${d.py(a, b)}, its parent is at ${rise}`));
        }
      }
      let s = n; while (s && !(s.img && s.L <= DEPTH + Math.min(0, preset.imageryMaxLevel))) s = parentOf(s);
      assert.ok(d.picture && d.picture.length === 10 && d.picture.every((m) => m === id(s.L, s.i, s.j)), say(`${id(L, i, j)} has the picture ${JSON.stringify(d.picture)}, not ${id(s.L, s.i, s.j)}`));
      const f = [1 / s.size, 1 / s.size, (n.x0 - s.x0) / s.size, (n.z0 - s.z0) / s.size];
      assert.ok(f.every((v, k) => Math.abs(v - d.xf[k]) < 1e-6), say(`${id(L, i, j)}: its picture lies at ${d.xf}, not ${f}`));
      what.pictures.add(id(s.L, s.i, s.j));
    }
    what.most = Math.max(what.most, D.length);
    const over = (px, pz) => D.filter((d) => px >= d.x0 && px < d.x0 + d.size && pz >= d.z0 && pz < d.z0 + d.size);
    for (let k = 0; k < 40; k++) {   // (lines of sight, many of them along the edges of the picture, to where they meet the ground)
      const e = [span(-1, 1), span(-1, 1)]; if (k & 1) e[k >> 1 & 1] = k & 4 ? 0.998 : -0.998;
      ray.set(e[0], e[1], 0.5).unproject(cam).sub(cam.position).normalize();
      let a = 0, b = 0; while (b < 14000 && cam.position.y + ray.y * b > height(x + ray.x * b, z + ray.z * b)) { a = b; b += 15 + b * 0.01; }
      if (b >= 14000) continue;
      for (let m = 0; m < 12; m++) { const c = (a + b) / 2; if (cam.position.y + ray.y * c > height(x + ray.x * c, z + ray.z * c)) a = c; else b = c; }
      const px = x + ray.x * b, pz = z + ray.z * b;
      if (Math.abs(px) > ROOT / 2 || Math.abs(pz) > ROOT / 2) continue;
      const o = over(px, pz); what.rays = (what.rays || 0) + 1;
      assert.equal(o.length, 1, say(`${o.length} tiles at ${Math.round(px)} / ${Math.round(pz)}, ${Math.round(b)} m ahead (${o.map((d) => id(d.n.L, d.n.i, d.n.j))})`));
    }
    // detail: what the rule asks for is there after a while without trouble
    for (const n of late.keys()) if (!at.has(n)) late.delete(n);   // (it was fine enough, or far away: the wait begins anew when it is coarse again)
    const K = 900 / (2 * Math.tan(Math.PI / 6));
    for (const { n } of D) {
      const { lo, hi } = heights(n), dx = Math.max(n.x0 - x, 0, x - n.x0 - n.size), dz = Math.max(n.z0 - z, 0, z - n.z0 - n.size), dy = Math.max(lo - cam.position.y, 0, cam.position.y - hi), dist = Math.max(1, Math.hypot(dx, dy, dz));
      const kids = n.kids && [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => known.get(id(n.L + 1, 2 * n.i + a, 2 * n.j + b)));
      const coarse = kids && dist < 1100 && !kids.some((c) => bad.gone.has(c)) && errAt(n.L) * K / dist > 3 * preset.terrainError * 1.3;
      if (!coarse || calm < 1) { late.delete(n); continue; }
      if (!late.has(n)) late.set(n, clock);
      assert.ok(clock - late.get(n) < 85, say(`${id(n.L, n.i, n.j)} stays coarse, ${Math.round(dist)} m away, for ${Math.round(clock - late.get(n))} s`));
    }
    // the ground under the wheels is the one drawn
    const under = over(x, z)[0];
    if (under && !under.n.kids && under.morph === 1) {
      const d = under.size / Q, u = (x - under.x0) / d, v = (z - under.z0) / d, a = Math.min(63, Math.floor(u)), b = Math.min(63, Math.floor(v)), fu = u - a, fv = v - b, A = under.y(a, b), Dd = under.y(a + 1, b + 1);
      const y = fv > fu ? A + (under.y(a, b + 1) - A) * (fv - fu) + (Dd - A) * fu : A + (under.y(a + 1, b) - A) * (fu - fv) + (Dd - A) * fv;
      assert.ok(Math.abs(t.getHeight(x, z) - y) < 0.02, say(`the wheels stand at ${t.getHeight(x, z)}, the ground is drawn at ${y}`)); what.stood = (what.stood || 0) + 1;
    }
    const b = t.batch && t.batch();
    // what is kept: no more than the budget, or than what the slow circle needs with the coarse levels (85 tiles, never given back), after a minute of it
    const room = Math.min(t.quality.maxTiles, b ? atlas - 32 : Infinity);
    what.kept = Math.max(what.kept || 0, t.stats.loaded);
    if (clock > minutes * 60 + 60) { assert.ok(t.stats.loaded <= Math.max(room, 85 + 1.6 * t.stats.selected) + 10, say(`${t.stats.loaded} tiles are kept, the budget is ${room}`)); assert.ok(t.stats.textures <= Math.max(preset.maxImageryTiles, 85 + 1.6 * t.stats.selected) + 10, say(`${t.stats.textures} pictures are kept, the budget is ${preset.maxImageryTiles}`)); }
    const open = [...pictures].filter((p) => p.name.includes('/')).length, wait = t.stats.pending + t.stats.inflight + 1, kept = D.length && b && b.layers >= t.stats.textures;
    if (kept) assert.ok(open <= wait + 4 + bad.full.size, say(`${open} pictures are open, ${wait} tiles are on their way`));   // (one whose heights did not come leaves its picture to the garbage collector)
    if (b) assert.ok(b.layers <= Math.round(tiles * 1.1) + 8, say(`${b.layers} pictures are kept`));
  }
  net.down = false; t.dispose(); await seconds(90);   // (what was on its way comes, and belongs to nobody)
  if (g.shelter) assert.ok(!g.held.has(g.shelter), say('the shelter atlas stayed on the card'));
  const left = [...g.held.keys()].filter((k) => k.isDataArrayTexture || k.image?.name?.includes('/'));
  assert.equal(left.length, 0, say(`${left.length} pictures stay on the card after the flight`));
  what.moved = g.moved || 0;
  return what;
}

const only = +process.argv[2] || 0;
const show = (name, w) => console.log(`PASS  ${name}: ${w.looks} looks, ${w.tiles} tiles (${w.half} on the half grid, ${w.mesh} meshes), up to ${w.most} at once, levels ${[...w.levels].sort().join('')}, ${w.pictures.size} pictures, ${w.stood} times over the finest ground, ${w.rays} lines of sight, ${w.kept} tiles kept, ${w.moved} pictures moved`);
show('desktop', await flight(only || 1));
show('phone', await flight(only || 2, { phone: true }));
show('a small atlas and few pictures', await flight(only || 3, { search: '?terrainslots=60', tiles: 40 }));
show('one mesh per tile', await flight(only || 4, { search: '?terrainbatch=0', minutes: 2 }));
process.exit(0);

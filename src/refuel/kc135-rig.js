// Boeing KC-135R Stratotanker rig for the refuelling activity.
//
// Frame: metres, nose -Z, up +Y, right wing +X. The origin is the fuselage
// reference centre, halfway along the 41.53 m overall length on the axis of the
// 3.66 m upper lobe. With the gear down and the struts loaded the ground plane
// is y = GROUND_Y (also rig.groundY).
//
// Signs
//   setSurfaces  -1..1 as in the player rigs. aileron + rolls right, elevator +
//                lifts the nose, rudder + yaws the nose right.
//   setBoom      pitch: radians below the fuselage axis (nominal contact 30 deg).
//                yaw: radians, + swings the tip to the right wing side.
//                extend: metres of telescoping tube out of the fixed tube, 0..BOOM_EXTEND.
//                stowed: 0..1 (or boolean), blends to the latched position under the tail.
//   setDirectorLights  vertical + asks for UP, fore + asks for FORWARD (closer).
//                state: 'off' | 'ready' | 'contact' | 'disconnect'.
//   setWheels    angle: accumulated main wheel roll in radians, steer: nose wheel
//                angle in radians, + turns right.
//
// Drawing. Near and far model are one BatchedMesh per texture sheet: every hinged
// part is a slot of the batch, so the whole aircraft is two draw calls (plus the
// director lights, the fan blur and the lamps that are on). Both levels and the
// boom operator's station use the near model's two materials: one program. The
// moving parts keep their empty nodes in `near` (named as in the GLB), so anything
// can be hung on them. Phones get the *.phone.glb files. If the files cannot be
// loaded the plain stand-in below keeps the activity working.
// Nothing of it shows before it is warmed up (warmUp below), a few frames after it joins the scene.
// Beyond the contract: groundY, triangles, night, and the export warmUp.
import * as THREE from 'three';
import { nightCoat } from '../aircraft/night-skin.js';
import { detectDevice } from '../core/gpu-device.js';
import { reportLoadFailure, retryIn } from '../core/assets.js';
import { compileAll, inTime } from '../core/shadow-programs.js';

export const GROUND_Y = -3.606;
export const BOOM_EXTEND = 5.8;                           // 8.7 m boom (28 ft) to 14.4 m (47 ft)
export const BOOM_LIMITS = { pitch: [.22, .87], yaw: .52, contactPitch: [.35, .70], contactYaw: .26, extend: [1.8, 5.6] };
const BOOM_PIVOT = [0, -1.0, 12.31];
const TUBE = 8.65;            // pivot to the fixed tube's mouth
const NOZZLE = -.1;           // mouth to nozzle tip with the tube fully in (recessed)
const STOWED = -.208;
const TIP_UP = .055;          // the telescoping tube runs this far above the line through the pivot
const K_NOSE = .6225 / .4825;  // main over nose wheel radius: both roll the same distance

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x || 0));
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// Collision capsules in model space: fuselage, wings (leading edge, middle and
// trailing edge rows, so a thin wing is not a fat tube), nacelles, tail. The boom
// is not here: it moves, and contact with it is the refuelling logic's business.
const HULL = (() => {
  const both = (a, b, r) => [{ a, b, r }, { a: [-a[0], a[1], a[2]], b: [-b[0], b[1], b[2]], r }];
  return [
    { a: [0, -.62, -19.9], b: [0, -.45, -18.2], r: .95 },
    { a: [0, -.28, -16.6], b: [0, -.28, 4.6], r: 2.11 },
    { a: [0, .02, 4.6], b: [0, .55, 12], r: 1.82 },
    { a: [0, .66, 12], b: [0, 1, 17.6], r: 1.05 },
    { a: [0, 2.6, 13.4], b: [0, 8.7, 17.9], r: .75 },
    { a: [0, 2.6, 16.2], b: [0, 8.7, 18.5], r: .6 },
    ...both([1.8, -1.45, -8.5], [19.5, .55, 5.1], .5),
    ...both([1.8, -1.4, -4.6], [19.5, .55, 6.4], .6),
    ...both([1.8, -1.35, -.6], [19.5, .55, 7.6], .45),
    ...both([1.8, -1.4, -2.6], [10.5, -.45, 1.4], .55),
    ...both([8.28, -1.72, -7.9], [8.28, -1.72, -5.9], 1.17),
    ...both([14.05, -.98, -3.4], [14.05, -.98, -1.4], 1.17),
    ...both([.8, .7, 14.6], [5.8, 1.25, 18.3], .4),
    ...both([.8, .7, 17.2], [5.8, 1.25, 20], .35),
  ];
})();

function standIn() {
  const root = new THREE.Group();
  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: .6, metalness: .1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: .8 });
  const group = (name, parent, p = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(...p);
    parent.add(g);
    return g;
  };
  const mesh = (parent, geo, mat = grey, p = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    parent.add(m);
    return m;
  };
  const body = group('airframe', root);
  const profile = [[-20.76, .02], [-20.2, .6], [-19, 1.2], [-17, 1.75], [-14.5, 1.95], [7, 1.95], [12, 1.5], [16, .8], [18.5, .15]];
  mesh(body, new THREE.LatheGeometry(profile.map(([z, r]) => new THREE.Vector2(r, z)), 32).rotateX(Math.PI / 2), grey, [0, -.2, 0]);
  const slab = (pts, thick) => {
    const v = [], idx = [];
    for (const s of [1, -1]) for (const [x, y, z] of pts) v.push(x, y + s * thick / 2, z);
    const n = pts.length;
    for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1, n, n + i + 1, n + i);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, n + i, j, j, n + i, n + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(idx);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    return flat;
  };
  grey.side = THREE.DoubleSide;
  for (const s of [-1, 1]) {
    mesh(body, slab([[0, -1.5, -10.5], [s * 19.94, .6, 5.1], [s * 19.94, .6, 7.9], [s * 3.5, -1.2, -.1], [0, -1.5, .5]], .5));
    mesh(body, slab([[0, .6, 13.1], [s * 6.05, 1.3, 18], [s * 6.05, 1.3, 20.45], [0, .6, 18.4]], .3));
    for (const [x, y, z] of [[8.28, -1.72, -6.95], [14.05, -.98, -2.45]]) mesh(body, new THREE.CylinderGeometry(.8, 1.08, 4, 24).rotateX(Math.PI / 2), grey, [s * x, y, z]);
    const main = group(s < 0 ? 'gear_main_L' : 'gear_main_R', root, [s * 3.365, -1.4, -1.51]);
    for (const dz of [-.7, .7]) for (const dx of [-.4, .4]) mesh(main, new THREE.CylinderGeometry(.62, .62, .36, 20).rotateZ(Math.PI / 2), dark, [dx, GROUND_Y + 1.4 + .62, dz]);
  }
  const fin = mesh(body, slab([[1.8, 0, 10.3], [3.8, 0, 12.9], [9.09, 0, 16.7], [9.09, 0, 19], [1.6, 0, 17.5]], .35));
  fin.rotation.z = Math.PI / 2;
  const nose = group('gear_nose', root, [0, -1.9, -15.43]);
  for (const dx of [-.3, .3]) mesh(nose, new THREE.CylinderGeometry(.48, .48, .25, 20).rotateZ(Math.PI / 2), dark, [dx, GROUND_Y + 1.9 + .48, 0]);
  const yaw = group('boom_yaw', root, BOOM_PIVOT), pitch = group('boom_pitch', yaw);
  mesh(pitch, new THREE.CylinderGeometry(.2, .3, TUBE, 16).rotateX(Math.PI / 2), grey, [0, 0, TUBE / 2]);
  for (const s of [-1, 1]) {
    const v = mesh(group(s < 0 ? 'ruddevator_L' : 'ruddevator_R', pitch, [0, .1, 7.7]), new THREE.BoxGeometry(1.7, .06, .8), grey, [s * .8, .55, 0]);
    v.rotation.z = s * .7;
  }
  const inner = group('boom_inner', pitch, [0, 0, TUBE]);
  mesh(inner, new THREE.CylinderGeometry(.11, .11, 6.4, 14).rotateX(Math.PI / 2), grey, [0, 0, NOZZLE - 3.2]);
  return root;
}

// ------------------------------------------------------------------ files
const DIR = 'assets/refuel/';
const packs = new WeakMap();      // loader -> { users, promise }: one copy of the sheets for all tankers in the sky

function phone() { try { return detectDevice().kind === 'phone'; } catch { return false; } }

function open(loader) {
  let p = packs.get(loader);
  if (!p) {
    const ext = phone() ? '.phone.glb' : '.glb', get = (name) => loader.loadGLTF(DIR + name, { cache: false });
    p = { users: 0, station: null, stationFile: () => (p.station ??= get('kc135_operator' + ext).catch((e) => { p.station = null; throw e; })) };
    p.promise = Promise.all([get('kc135' + ext), get('kc135_lod.glb')]);
    p.promise.catch(() => packs.delete(loader));
    packs.set(loader, p);
  }
  p.users++;
  return p;
}
function close(loader, p) {
  if (--p.users > 0) return;
  if (packs.get(loader) === p) packs.delete(loader);
  const drop = (g) => g.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    for (const v of Object.values(o.material)) if (v?.isTexture) v.dispose();
    o.material.dispose();
  });
  p.promise.then((all) => all.forEach(drop), () => {});
  p.station?.then(drop, () => {});
}

// ------------------------------------------------------------------ batches
/**
 * All meshes under `scene` in one BatchedMesh per material. The nodes stay as empty objects and drive their slots.
 * Meshes of a material without an entry in `materials`, or refused by `keep`, are left out (their node stays).
 */
function batched(scene, materials, center, radius, keep = () => true) {
  const byMat = new Map(), slots = new Map();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.isMesh && materials[o.material.name] && keep(o)) (byMat.get(o.material.name) || byMat.set(o.material.name, []).get(o.material.name)).push(o); });
  const out = new THREE.Group();
  out.name = scene.name + '_batches';
  for (const [name, list] of byMat) {
    let v = 0, i = 0;
    for (const o of list) { v += o.geometry.attributes.position.count; i += o.geometry.index.count; }
    const b = new THREE.BatchedMesh(list.length, v, i, materials[name]);
    b.name = name;
    b.sortObjects = b.perObjectFrustumCulled = false;
    b.boundingSphere = new THREE.Sphere(center, radius);
    b.castShadow = b.receiveShadow = true;
    for (const o of list) {
      const id = b.addInstance(b.addGeometry(o.geometry));
      // a mesh with two materials is a group of primitives: they belong to the named node above
      const node = o.parent.isGroup && o.parent.children.every((c) => c.isMesh) && o.parent.name && o.parent !== scene ? o.parent : o;
      (slots.get(node) || slots.set(node, []).get(node)).push([b, id]);
      b.setMatrixAt(id, o.matrixWorld);
    }
    out.add(b);
  }
  const strip = (o, parent) => {
    const g = new THREE.Object3D();
    g.name = o.name;
    g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale);
    g.userData.slots = slots.get(o) || [];
    g.userData.rest = g.quaternion.clone();
    g.userData.at = new THREE.Matrix4();
    parent?.add(g);
    if (!slots.has(o)) for (const c of o.children) strip(c, g);
    else for (const c of o.children) if (!c.isMesh || c.children.length || !c.geometry || slots.has(c)) strip(c, g);
    return g;
  };
  out.add(strip(scene, null));
  return out;
}

/** Write a node's (and its children's) place into the batches. */
function settle(node) {
  node.updateMatrix();
  const up = node.parent?.userData.at;
  if (up) node.userData.at.multiplyMatrices(up, node.matrix); else node.userData.at.copy(node.matrix);
  for (const [b, id] of node.userData.slots) b.setMatrixAt(id, node.userData.at);
  for (const c of node.children) if (c.userData.slots) settle(c);
}
function show(node, on) {
  if (!node || node.userData.shown === on) return;
  node.traverse((o) => { o.userData.shown = on; for (const [b, id] of o.userData.slots || []) b.setVisibleAt(id, on); });
}

// ------------------------------------------------------------------ lamps
function dot(n, ink) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d.set(ink((x + .5) / n * 2 - 1, (y + .5) / n * 2 - 1), (y * n + x) * 4);
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
const glow = () => dot(64, (x, y) => { const r = x * x + y * y; return [255, 255, 255, 255 * clamp(Math.exp(-34 * r) + .30 * Math.exp(-6 * r) - .004)]; });
// spinning fan: fine rings and a soft swirl, clear at the spinner
const whirl = () => dot(128, (x, y) => {
  const r = Math.hypot(x, y), a = Math.atan2(y, x), s = .5 + .5 * Math.sin(3 * a + 9 * r) * .5 + .12 * Math.sin(71 * r);
  const k = 34 + 40 * s;
  return [k, k * 1.02, k * 1.06, 255 * .86 * clamp((r - .33) / .06) * clamp((1 - r) / .02)];
});

// The pressure window: dirt in the corners, fine scratches, a faint sheen across it.
const pane = () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, n = 256, a = new Float32Array(n * n);
  for (let i = 0; i < 200; i++) {
    let x = rnd() * n, y = rnd() * n;
    const t = rnd() * 6.28, l = 6 + rnd() * 46, k = .006 + .018 * rnd();
    for (let j = 0; j < l; j += .5) { const u = x + Math.cos(t + j * .006) * j | 0, v = y + Math.sin(t + j * .006) * j | 0; if (u >= 0 && v >= 0 && u < n && v < n) a[v * n + u] = Math.max(a[v * n + u], k * (1 - j / l)); }
  }
  return dot(n, (x, y) => {
    const i = Math.min(n - 1, (y * .5 + .5) * n | 0) * n + Math.min(n - 1, (x * .5 + .5) * n | 0), e = Math.max(Math.abs(x), Math.abs(y));
    const sheen = Math.exp(-(((x * .8 + y - .5) / .22) ** 2)) * .030 + Math.exp(-(((x * .8 + y + .55) / .10) ** 2)) * .018;
    return [214, 224, 230, 255 * (.012 + a[i] + sheen + .10 * Math.max(0, (e - .80) / .2) ** 2)];
  });
};

// Director light panel: 2 x 16 cells of 16 px. Rows run aft; letters read upright for a pilot looking up and ahead.
const FONT = {
  D: ['1110', '1001', '1001', '1001', '1001', '1001', '1110'], U: ['1001', '1001', '1001', '1001', '1001', '1001', '0110'],
  F: ['1111', '1000', '1000', '1110', '1000', '1000', '1000'], A: ['0110', '1001', '1001', '1111', '1001', '1001', '1001'],
};
const CELLS = ['letter', 'red', 'white', 'green', 'white', 'centre', 'white', 'green', 'white', 'red', 'letter'];
const LENS = { letter: [255, 236, 200], red: [255, 34, 20], white: [255, 240, 214], green: [30, 255, 96], centre: [30, 255, 96] };
function directorPanel() {
  const W = 32, H = 256, d = new Uint8Array(W * H * 4), t = new THREE.DataTexture(d, W, H);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace;
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
  const cell = (strip, k, level) => {
    const kind = CELLS[k], c = LENS[kind], glyph = kind === 'letter' ? FONT[strip ? (k ? 'A' : 'F') : (k ? 'U' : 'D')] : null;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const u = (x - 7.5) / 8, v = (y - 7.5) / 8;
      let on = 1 - .35 * (u * u + v * v);
      if (glyph) on *= +(glyph[6 - Math.floor((y - 1) / 2)]?.[Math.floor((x - 2) / 3)] || 0);
      if (kind === 'centre') on *= Math.abs(Math.abs(u) - .45) < .30 ? 1 : .06;
      const lit = level * on, o = ((k * 16 + y) * W + strip * 16 + x) * 4;
      for (let i = 0; i < 3; i++) d[o + i] = Math.min(255, 14 + c[i] * (.09 * (glyph ? 0 : 1) + lit) * .94);
    }
  };
  /** value -1..1 on each strip; null switches the moving light off, 'flash' lights both reds. */
  const draw = (up, fore, on) => {
    [up, fore].forEach((v, strip) => {
      // up = +1 lights the U end (aft), forward = +1 the F end
      const at = v === null || v === 'flash' ? NaN : 5 + (strip ? -1 : 1) * clamp(v, -1, 1) * 4;
      CELLS.forEach((kind, k) => {
        const fixed = kind === 'letter' || kind === 'white';
        // a red, green or centre cell fades into the next one: they are 2 cells apart
        const l = !on ? 0 : fixed ? .9 : v === 'flash' ? +(kind === 'red') : Number.isNaN(at) ? 0 : clamp(1.5 - Math.abs(k - at) * .75);
        cell(strip, k, l);
      });
    });
    t.needsUpdate = true;
  };
  draw(null, null, false);
  return { texture: t, draw };
}

/**
 * First use without a long frame: after each drawn frame one piece of work, a texture upload or the linking of an object's
 * programs in the background (the shadow pass's too), then `done`. `host` is who draws: { renderer, scene, camera }. Without
 * one `sprite` has to be drawn meanwhile, and tells: its own program is linked in that very frame then.
 */
export function warmUp(sprite, host = null) {
  const jobs = [], told = !!host;
  let waiting = false, asked = false;
  const next = () => { waiting = false; if (told) soon(); };
  const work = () => {
    asked = false;
    if (waiting || !jobs.length) return;
    try {
      const p = jobs.shift()(host);
      if (p?.then) { waiting = true; p.then(next, next); }
    } catch (e) { console.warn('[refuel] warm-up', e?.message || e); }
    if (told) soon();
  };
  function soon() {
    if (!jobs.length || waiting || asked) return;
    asked = true;
    if (told) requestAnimationFrame(() => setTimeout(work)); else setTimeout(work);      // (behind the frame, not in it)
  }
  if (!told) {
    sprite.frustumCulled = false; sprite.visible = true;
    sprite.onBeforeRender = (renderer, scene, camera) => { host ??= { renderer, scene, camera }; soon(); };
  }
  return {
    told,
    get host() { return host; },
    get busy() { return !host || jobs.length > 0; },
    add(object, done) {
      const sheets = new Set();
      object.traverse((o) => { for (const v of Object.values(o.material || {})) if (v?.isTexture) sheets.add(v); });
      for (const t of sheets) jobs.push(({ renderer }) => renderer.initTexture(t));
      jobs.push(({ renderer, scene, camera }) => inTime(compileAll(renderer, object, camera, scene)), done);
      if (told) soon();
    },
    skip() { for (const j of jobs.splice(0)) if (!j.length) j(); },
    stop() { jobs.length = 0; },
  };
}

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const RED = 0xff2a18, GREEN = 0x35ff86, WHITE = 0xfff3da, COOL = 0xdfeaff;
const time = () => (typeof performance === 'undefined' ? Date.now() : performance.now()) / 1000;

/** host: who draws it, { renderer, scene, camera } (warmUp). */
export async function loadTanker(loader, { night = false, host = null } = {}) {
  let pack = null, files = null;
  if (loader?.loadGLTF) {
    pack = open(loader);
    try { files = await pack.promise; } catch (e) { console.warn('[refuel] tanker model', e?.message || e); pack = null; }
  }
  return files ? tanker(loader, pack, files, night, host) : plain(night);
}

function anchor(name, parent, p) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(...p);
  parent.add(o);
  return o;
}
function eyes(root, tip) {
  const operatorEye = anchor('operator_eye', root, [0, -1.42, 8.85]);
  operatorEye.rotation.set(-.60, Math.PI, 0, 'YXZ');       // looks along its own -Z: aft and down
  const c = Math.cos(.524), s = Math.sin(.524), reach = TUBE + NOZZLE + 3.4;
  return {
    boomPivot: anchor('boom_pivot', root, BOOM_PIVOT), boomTip: tip, operatorEye,
    // Boom tip of the nominal contact moved 15 m aft and slightly down.
    precontact: anchor('precontact', root, [0, BOOM_PIVOT[1] - s * reach - 1.5, BOOM_PIVOT[2] + c * reach + 15]),
  };
}

function tanker(loader, pack, [nearFile, farFile], night, host) {
  const root = new THREE.Group();
  root.name = 'kc135';
  // own materials: the light level differs per tanker, textures and program are shared
  const mats = {};
  nearFile.scene.traverse((o) => { if (o.isMesh) mats[o.material.name] ??= o.material; });
  for (const k in mats) {
    const m = mats[k] = mats[k].clone();
    m.emissiveIntensity = 0;
    if (night) nightCoat(m);                                  // (sky and city on its paint, under its own floodlights)
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = Math.max(t.anisotropy, 8);
  }
  const middle = new THREE.Vector3(0, .5, 3);
  const near = batched(nearFile.scene, mats, middle, 28), far = batched(farFile.scene, mats, middle, 28);
  near.visible = far.visible = false;                         // until warm (below)
  root.add(near, far);
  const find = (g) => { const all = {}; g.traverse((o) => { if (o.name) all[o.name] ??= o; }); return all; };
  const N = find(near), F = find(far);
  settle(near.children.at(-1)); settle(far.children.at(-1));

  // director lights and the rest that is not in the batches
  const own = [], tex = [];
  const lampMap = glow(), panel = directorPanel(), whirlMap = whirl();
  tex.push(lampMap, panel.texture, whirlMap);
  const extra = new THREE.Group();
  near.add(extra);
  let panelGeo = null;
  nearFile.scene.getObjectByName('director_lights')?.traverse((o) => { if (o.isMesh) panelGeo = o.geometry; });
  show(N.director_lights, false);
  if (panelGeo) {
    const m = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ map: panel.texture, toneMapped: false }));
    m.name = 'director_panel';
    extra.add(m); own.push(m.material);
  }
  // one disc per fan, all in one mesh
  const fans = [1, 2, 3, 4].map((i) => N['fan_' + i]).filter(Boolean);
  const disc = new THREE.BufferGeometry();
  {
    const p = [], uv = [], id = [];
    fans.forEach((f, i) => {
      const r = .84;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(f.position.x + x * r, f.position.y + y * r, f.position.z - .10); uv.push(x * .5 + .5, y * .5 + .5); }
      id.push(4 * i, 4 * i + 2, 4 * i + 1, 4 * i, 4 * i + 3, 4 * i + 2);
    });
    disc.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    disc.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    disc.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 2 ? -1 : 0)), 3));
    disc.setIndex(id);
  }
  const blur = new THREE.Mesh(disc, new THREE.MeshStandardMaterial({ map: whirlMap, transparent: true, opacity: 0, depthWrite: false, roughness: .5, metalness: .3 }));
  blur.name = 'fan_blur'; blur.visible = false; blur.renderOrder = 2;
  extra.add(blur); own.push(blur.material);

  // lamps
  const lamps = {};
  const lamp = (name, parent, p, color, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampMap, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    s.name = 'lamp_' + name; s.visible = false; s.renderOrder = 12;
    if (p) s.position.set(...p);
    s.userData.size = size; s.scale.setScalar(size);
    parent.add(s); own.push(s.material);
    return (lamps[name] = s);
  };
  const tip = (n) => (N['lamp_nav_' + n] ? N['lamp_nav_' + n].position.toArray() : [n === 'R' ? 19.72 : -19.72, .55, 6]);
  const out = (p, k) => [p[0] * k, p[1], p[2]];
  lamp('red', root, out(tip('L'), 1.003), RED, .9); lamp('green', root, out(tip('R'), 1.003), GREEN, .9); lamp('tail', root, [0, 1.105, 18.72], WHITE, .6);
  lamp('beacon_top', root, [0, 1.98, 15.6 - 20.765], RED, 1.5); lamp('beacon_low', root, [0, -2.54, 21.6 - 20.765], RED, 1.5);
  lamp('strobe_L', root, out(tip('L'), 1.004), COOL, 1.9); lamp('strobe_R', root, out(tip('R'), 1.004), COOL, 1.9);
  lamp('land_L', root, [-2.9, -1.21, -8.36], WHITE, 1.7); lamp('land_R', root, [2.9, -1.21, -8.36], WHITE, 1.7);
  if (N.lamp_taxi) lamp('taxi', N.lamp_taxi, [0, 0, -.10], WHITE, .8);
  lamp('fin', root, [0, 8.70, 19.0], COOL, .7);
  if (N.boom_inner) lamp('nozzle', N.boom_inner, [0, .10, -.62], WHITE, .34);

  const anchors = eyes(root, N.boom_tip || anchor('boom_tip', N.boom_inner || root, [0, 0, NOZZLE]));

  // ---------------------------------------------------------------- first use
  // Nothing is drawn before its sheets are up and its programs are linked, so neither the tanker nor the station costs a
  // long frame.
  const born = time(), first = warmUp(lamps.red, host);
  let warm = false, isFar = false;
  const level = () => { near.visible = warm && !isFar; far.visible = warm && isFar; };
  first.add(root, () => { warm = true; level(); });

  // ---------------------------------------------------------------- posing
  const q = new THREE.Quaternion();
  const turn = (node, axis, a) => { if (!node || node.userData.a === a) return; node.userData.a = a; node.quaternion.copy(node.userData.rest).multiply(q.setFromAxisAngle(axis, a)); settle(node); };
  const pair = (name) => [N[name + '_R'], N[name + '_L']];
  const surf = Object.fromEntries(['flap_in', 'flap_out', 'spoiler_in', 'spoiler_out', 'aileron_in', 'aileron_out', 'elevator', 'ruddevator', 'door_main', 'gear_main', 'gear_bay'].map((k) => [k, pair(k)]));
  const noseDoors = [[N.door_nose_R, 1, false], [N.door_nose_L, -1, false], [N.door_nose_R_aft, 1, true], [N.door_nose_L_aft, -1, true]];
  let ready = false, gear = -1, flaps = 0, on = false, night_ = night, station = null, wantStation = false, op = false, distance = 0, scaled = 0, gone = false;
  let boomClock = time(), fanClock = boomClock, fanAngle = 0, pitchWas = .5, yawWas = 0, lift = 0, side = 0, directing = 'off', works = null, flow = 0, pull = 0, reachWas = 0;

  function lights() {
    const t = time(), cycle = t % 1.2, burst = on && (cycle < .05 || (cycle > .16 && cycle < .21)), beat = on && t % 1.1 < .13, down = on && gear > .5;
    const dark = first.told && !warm, set = (n, v) => { if (lamps[n]) lamps[n].visible = v && !dark; };      // (their program is linked with the rest)
    set('red', on || first.busy); set('green', on); set('tail', on);
    set('beacon_top', beat); set('beacon_low', beat);
    set('strobe_L', burst); set('strobe_R', burst);
    set('land_L', down); set('land_R', down); set('taxi', down && gear > .9);
    set('fin', on && night_ && near.visible); set('nozzle', on && night_ && near.visible);
    if (directing === 'disconnect') { const f = t % .5 < .3; if (f !== panel.flash) { panel.flash = f; panel.draw(f ? 'flash' : null, f ? 'flash' : null, true); } }
  }

  const tries = {};                                  // (core/assets.js retryIn)
  let stationAt = 0;
  function preload() {
    if (station || wantStation || time() < stationAt) return;
    wantStation = true;
    pack.stationFile().then((g) => {
      if (gone) return;
      const m = {}, shape = {};
      g.scene.traverse((o) => { if (!o.isMesh) return; shape[o.name] = o.geometry; if (o.material.name === 'kc_op') m.kc_op ??= o.material.clone(); });
      own.push(m.kc_op);
      m.kc_op.emissiveIntensity = night_ ? 1 : 0;
      m.kc_op.color.setScalar(1.6);                           // his eyes are used to the dark in there
      if (m.kc_op.map) m.kc_op.map.anisotropy = 8;
      station = batched(g.scene, m, new THREE.Vector3(0, -1.4, 9.4), 3, (o) => !o.name.startsWith('lit_'));
      station.name = 'operator_station';
      station.traverse((o) => { if (o.isBatchedMesh) o.castShadow = false; });
      settle(station.children.at(-1));
      const P = find(station), plainMesh = (name, parent, options) => {
        const o = new THREE.Mesh(shape[name], new THREE.MeshBasicMaterial({ toneMapped: false, ...options }));
        own.push(o.material); parent.add(o);
        return o;
      };
      const smear = pane();
      tex.push(smear);
      plainMesh('glass', station, { map: smear, transparent: true, depthWrite: false, toneMapped: true, opacity: night_ ? .12 : 1 }).renderOrder = 20;
      const lit = [['ready', 0xdcecff], ['contact', 0x4dff86], ['disconnect', 0xffb02e]].map(([k, c]) => { const o = plainMesh('lit_' + k, P['lit_' + k], { color: c }); o.visible = false; return [k, o]; });
      works = (pitch, yaw, reach, dt) => {
        const D = Math.PI / 180, e = 1 - Math.exp(-dt * 5);
        flow += ((directing === 'contact' ? .72 : 0) - flow) * (1 - Math.exp(-dt * 1.4));
        turn(P.needle_az, Z, 4 * yaw); turn(P.needle_tel, Z, (135 - 270 * reach / BOOM_EXTEND) * D);
        turn(P.needle_el, Z, (25 * D - pitch) * 4.8); turn(P.needle_flow, Z, (110 - 220 * flow) * D);
        pull += (clamp((reach - reachWas) / dt * .22, -.22, .22) - pull) * e; reachWas = reach;
        turn(P.lever, X, -pull); turn(P.stick, X, .45 * (lift + .10));
        for (const [k, o] of lit) o.visible = directing === k;
      };
      station.visible = false;
      first.add(station, () => { ready = true; station.visible = op; root.add(station); });
    }).catch((e) => {
      const wait = retryIn(tries, e);
      wantStation = false;
      stationAt = wait === null ? Infinity : time() + wait / 1000;
      reportLoadFailure('refuel', 'operator station', e, wait !== null);
    });
  }

  const count = (g) => { let n = 0; g.scene.traverse((o) => { if (o.isMesh) n += o.geometry.index.count / 3; }); return n; };
  const rig = {
    root, near, far, anchors, hull: HULL, groundY: GROUND_Y, night,
    triangles: { near: count(nearFile), far: count(farFile) },
    setLod(d) {
      distance = d || 0;
      isFar = distance > (isFar ? 660 : 720);
      if (!warm && !first.host && time() - born > 2) first.skip();        // nobody draws the lamps: just show it
      level();
      if (Math.abs(distance - scaled) > .04 * scaled) {
        scaled = distance;
        for (const k in lamps) lamps[k].scale.setScalar(Math.max(lamps[k].userData.size, distance * .0022));     // never under two pixels
      }
      lights();
    },
    setGear(v) {
      v = clamp(v);
      if (v === gear) return;
      gear = v;
      // doors open, legs swing, the big belly doors and the front nose doors close again
      const out = v > .001, swing = 1 - smooth(.16, .84, v), open = smooth(0, .16, v), shut = open * (1 - smooth(.86, 1, v));
      surf.door_main.forEach((d, i) => turn(d, X, (i ? 1 : -1) * 1.42 * shut));
      for (const [d, s, aft] of noseDoors) turn(d, X, s * 1.50 * (aft ? open : shut));
      // folded, the unloaded struts are drawn in: the wheels sit a little higher than the turn alone would put them
      const leg = (g, axis, a, up) => { if (!g) return; show(g, out); g.position.y = (g.userData.y ??= g.position.y) + up * swing; g.userData.a = NaN; turn(g, axis, a); };
      surf.gear_main.forEach((g, i) => leg(g, Z, (i ? 1 : -1) * Math.PI / 2 * swing, .13));
      leg(N.gear_nose, X, Math.PI / 2 * swing, .22);
      surf.gear_bay.forEach((g) => show(g, v > .17));        // the leg's own door closes it
      show(F.far_gear, v > .5);
    },
    setFlaps(v) {
      flaps = clamp(v);
      for (const k of ['flap_in', 'flap_out']) for (const f of surf[k]) turn(f, X, .80 * flaps);
    },
    setSpoilers(v) { for (const k of ['spoiler_in', 'spoiler_out']) for (const f of surf[k]) turn(f, X, -1.0 * clamp(v)); },
    setSurfaces({ aileron = 0, elevator = 0, rudder = 0 } = {}) {
      const a = clamp(aileron, -1, 1) * .35, free = smooth(.05, .3, flaps);        // the outboard ailerons work with the flaps out only
      surf.aileron_in.forEach((s, i) => turn(s, X, i ? a : -a));
      surf.aileron_out.forEach((s, i) => turn(s, X, (i ? a : -a) * free));
      for (const e of surf.elevator) turn(e, X, -.40 * clamp(elevator, -1, 1));
      turn(N.rudder, X, .42 * clamp(rudder, -1, 1));
    },
    setFans(rps) {
      const t = time(), dt = clamp(t - fanClock, 0, .1);
      fanClock = t;
      const fast = smooth(2.5, 8, rps || 0);
      fanAngle = (fanAngle + 2 * Math.PI * dt * Math.min(rps || 0, 3)) % (2 * Math.PI);         // faster ones alias at 60 frames: the disc takes over
      if (near.visible) for (const f of fans) turn(f, Z, -fanAngle);
      blur.visible = fast > .01;
      blur.material.opacity = fast;
    },
    setWheels(angle, steer = 0) {
      if (gear < .02 || !near.visible) return;
      for (const n of ['wheel_main_R_f', 'wheel_main_R_a', 'wheel_main_L_f', 'wheel_main_L_a']) turn(N[n], X, -angle);
      turn(N.wheel_nose, X, -angle * K_NOSE);
      turn(N.gear_nose_piston, Y, -(steer || 0));
    },
    setBoom({ pitch = .524, yaw = 0, extend = 0, stowed = 0 } = {}) {
      const k = clamp(Number(stowed)), p = pitch * (1 - k) + STOWED * k, y = yaw * (1 - k), reach = clamp(extend, 0, BOOM_EXTEND) * (1 - k);
      const t = time(), dt = clamp(t - boomClock, .004, .1);
      boomClock = t;
      // the ruddevators fly it: they hold the boom down in the stream and lead every movement
      const e = 1 - Math.exp(-dt * 7);
      lift += ((1 - k) * clamp(-.10 - 1.5 * (p - pitchWas) / dt, -.42, .42) - lift) * e;
      side += ((1 - k) * clamp(1.5 * (y - yawWas) / dt + .25 * y, -.35, .35) - side) * e;
      pitchWas = p; yawWas = y;
      const hang = p + (1 - k) * Math.atan2(TIP_UP, TUBE + NOZZLE + reach);      // puts the nozzle itself on the asked line
      if (N.boom_yaw && N.boom_pitch && N.boom_inner) {
        N.boom_yaw.quaternion.setFromAxisAngle(Y, y); N.boom_pitch.quaternion.setFromAxisAngle(X, hang);
        N.boom_inner.position.z = TUBE + reach;
        surf.ruddevator.forEach((r, i) => r?.quaternion.copy(r.userData.rest).multiply(q.setFromAxisAngle(X, lift + (i ? side : -side))));
        settle(N.boom_yaw);
      }
      if (F.far_boom && isFar) {
        F.far_boom.quaternion.setFromAxisAngle(Y, y).multiply(q.setFromAxisAngle(X, hang));
        if (F.far_inner) F.far_inner.position.z = TUBE + reach;
        settle(F.far_boom);
      }
      if (op) works?.(p, y, reach, dt);
      if (k < .5 && distance < 660) preload();              // someone is coming: have the operator's station ready
    },
    setDirectorLights({ vertical = 0, fore = 0, state = 'off' } = {}) {
      directing = state; panel.flash = null;
      if (state === 'disconnect') return lights();
      panel.draw(state === 'off' ? null : vertical, state === 'off' ? null : fore, state !== 'off');
    },
    setLights(v) {
      on = !!v;
      for (const k in mats) mats[k].emissiveIntensity = on && night_ ? 1 : 0;
      lights();
    },
    /** Something drawn with this tanker later on: its textures and programs are prepared between frames too. */
    warm(object) { first.add(object, () => {}); },
    setOperatorView(v) {
      op = !!v;
      if (op) preload();
      if (ready) station.visible = op;
    },
    dispose() {
      if (gone) return;
      gone = true;
      root.removeFromParent();
      first.stop();
      for (const g of [near, far, station]) g?.traverse((o) => { if (o.isBatchedMesh) o.dispose(); });
      disc.dispose();
      for (const m of own) m.dispose();
      for (const k in mats) mats[k].dispose();
      for (const t of tex) t.dispose();
      close(loader, pack);
    },
  };
  rig.setGear(0);
  return rig;
}

/** The stand-in: no files, no hinges but the boom's. */
function plain(night) {
  const root = new THREE.Group();
  root.name = 'kc135';
  const near = standIn(), far = new THREE.Group();
  root.add(near, far);
  const node = (name) => near.getObjectByName(name);
  const boomYaw = node('boom_yaw'), boomPitch = node('boom_pitch'), inner = node('boom_inner');
  const gears = ['gear_nose', 'gear_main_L', 'gear_main_R'].map(node);
  return {
    root, near, far, anchors: eyes(root, anchor('boom_tip', inner, [0, 0, NOZZLE])), hull: HULL, groundY: GROUND_Y, night, triangles: { near: 0, far: 0 },
    setLod() {},
    setGear(v) { for (const g of gears) g.visible = clamp(v) > .02; },
    setFlaps() {}, setSpoilers() {}, setSurfaces() {}, setFans() {}, setWheels() {},
    setBoom({ pitch = .524, yaw = 0, extend = 0, stowed = 0 } = {}) {
      const k = clamp(Number(stowed));
      boomYaw.quaternion.setFromAxisAngle(Y, yaw * (1 - k));
      boomPitch.quaternion.setFromAxisAngle(X, pitch * (1 - k) + STOWED * k);
      inner.position.z = TUBE + clamp(extend, 0, BOOM_EXTEND) * (1 - k);
    },
    setDirectorLights() {}, setLights() {}, setOperatorView() {},
    dispose() {
      root.removeFromParent();
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    },
  };
}

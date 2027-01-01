// The other players' aircraft: each type's small model (assets/aircraft/<id>/<id>_lod.glb, 0.2 to 1.5 MB, the one that stands in
// for the player's own while that loads), flattened to one instanced draw per material for everybody who flies it. A type is
// read, flattened, compiled and only then shown; nothing about another player ever reads a piece of the map.
//
//   crafts = createCrafts({ scene, loader, compile, phone, night })
//   crafts.want(id)                                  a type somebody flies: starts loading it
//   crafts.update(dt, list, camera, anchor, height, loading)  list: { aircraft, pos, quat, gear, burner, throttle, rotor, flags, armed, stores, slot }; loading: the flight does not show yet
//
// What hangs under the wings (`stores`, checked text: src/weapons/carry.js) is one more instanced draw for each different load, near by its
// models, else and on a phone their copies for afar. Its file is asked for when the first armed player with a load is in the room.
//
// Places are kept relative to `anchor` (the player's aircraft): a card counts in 32 bits, 3 cm a step 500 km from the origin.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadAircraftDefinition } from '../aircraft/registry.js';
import { MISSILES } from '../aircraft/livery.js';
import { cutParts } from '../aircraft/cut-parts.js';
import { readLoad } from '../weapons/carry.js';
import { BAKED, piecesOf } from '../weapons/mounts.js';
import { loadCode } from '../core/load-code.js';
import { nightCoat } from '../aircraft/night-skin.js';
import { flameGeometry } from '../aircraft/airshow-rig.js';
import { loadGlbJson, parseSkeleton, graftLod } from '../app/aircraft-lod.js';
import { FLAME, LIGHT_FS, LIGHT_VS, instancedFlame } from '../missions/systems/air/fleet.js';
import { FLAG, MAX_PLAYERS } from './protocol.js';

const OTHERS = MAX_PLAYERS - 1;
const LEGS = /^(gear|wheel|leg|brace|link)_/, DOORS = /^gear_(door_|slots)/;
const LEG_PAINT = /^(gear_(strut|piston)|tire|wheel_hub|f22_(gear|tire|hub|chrome))$/;      // (rods and struts that reach past the boxes of the legs)
const STANDING = { gear: 1, gearCompression: [0.35, 0.35, 0.35], wheelSpeed: 0, airspeed: 0, canopy: 0, engines: [{ n1: 0 }, { n1: 0 }], lights: {}, rotor: { rpm: 0, collective: 0, cyclicX: 0, cyclicY: 0, pedal: 0 } };
const FLAMES = { f16: 1, f4: 1, f22: 0.95, f35: 1, kaan: 1.1, nf5: 0.62 };        // size against FLAME (fighters only)
const COLOR = { red: [1, 0.08, 0.04], green: [0.06, 1, 0.3], white: [1, 0.97, 0.9] };
const LAMPS = [['light_nav_L', 'red', 'nav'], ['light_nav_R', 'green', 'nav'], ['light_tail', 'white', 'nav'],
  ['light_strobe', 'white', 'strobe'], ['light_strobe_L', 'white', 'strobe'], ['light_strobe_R', 'white', 'strobe'],
  ['light_landing', 'white', 'landing'], ['light_landing_L', 'white', 'landing'], ['light_landing_R', 'white', 'landing']];
const LAMPS_MAX = 9 * OTHERS;
const NEAR = 90, LOADS = OTHERS + 1;     // m: nearer than this the stores' own models (as the player's own); loads kept ready
const SPECK = 0.7, SHADOWS = 4000;      // px: thinner than this nothing of it is drawn; m: farther than this nobody casts a shadow
/** Between the steps of making a type ready the flight gets its frames: each step waits for one (or a little, where none are drawn). */
const breath = () => new Promise((go) => { const late = setTimeout(go, 50); requestAnimationFrame(() => { clearTimeout(late); setTimeout(go, 0); }); });
const m4 = new THREE.Matrix4(), part = new THREE.Matrix4(), turn = new THREE.Matrix4(), v = new THREE.Vector3(), p = new THREE.Vector3(), eye = new THREE.Vector3(), one = new THREE.Vector3();
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };

/** A mesh's triangles in the frame of `root`, as plain floats (the files hold small integers, which cannot be moved). */
function flat(mesh, root) {
  const g = new THREE.BufferGeometry(), src = mesh.geometry, sizes = [['position', 3], ['normal', 3], ['uv', 2]];
  if (mesh.material.vertexColors) sizes.push(['color', 4]);      // (paint times colour: left out, the card takes black)
  for (const [name, size] of sizes) {
    const a = src.attributes[name], out = new Float32Array((a ? a.count : src.attributes.position.count) * size).fill(name === 'color' ? 1 : 0);
    if (a) for (let i = 0; i < a.count; i++) for (let k = 0; k < Math.min(size, a.itemSize); k++) out[i * size + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  const n = g.attributes.position.count;
  g.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: n }, (_, i) => i));
  return g.applyMatrix4(part.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld));
}

/** What `cut` takes out of a mesh (cut-parts.js), as one of its own in the same place. */
function taken(o, cut) {
  const left = new THREE.Mesh(o.geometry, o.material); cutParts(left, [cut]);
  const I = o.geometry.index, K = left.geometry.index, out = []; let k = 0;
  for (let t = 0; t < I.count; t += 3) {      // (the rest is in its old order)
    if (k < K.count && K.getX(k) === I.getX(t) && K.getX(k + 1) === I.getX(t + 1) && K.getX(k + 2) === I.getX(t + 2)) k += 3;
    else out.push(I.getX(t), I.getX(t + 1), I.getX(t + 2));
  }
  const g = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(o.geometry.attributes)) g.setAttribute(name, a);
  g.setIndex(out);
  const m = new THREE.Mesh(g, o.material); m.matrixWorld.copy(o.matrixWorld);
  return m;
}
/** Is a store of the aircraft's own model there with this load? (null: as built) */
const stays = (b, load) => !load || (b.unless ? load[b.station] !== b.unless : load[b.station] === b.store);

async function readKit(loader, id, night) {
  const def = await loadAircraftDefinition(id);
  const [json, lod] = await Promise.all([loadGlbJson(def.model.url), loader.loadGLTF(def.model.lodUrl)]);
  const root = await parseSkeleton(json, loader.draco);
  await breath();
  // The type's own rig knows how its legs and doors stand: read once with the gear down, the doors once more with it up.
  const rig = def.createRig(root), stand = (gear) => { for (let i = 0; i < 4; i++) rig.update(1, { ...STANDING, gear }); root.updateMatrixWorld(true); };
  stand(1);
  await breath();
  const { legs } = graftLod(root, lod.scene, { airborne: true, doors: true });
  root.updateMatrixWorld(true);
  await breath();
  const node = (name) => root.getObjectByName(name), at = (name) => node(name)?.getWorldPosition(new THREE.Vector3());
  const rotors = [['rotor_main', 'y', 1], ['rotor_tail', 'x', 4.6]].flatMap(([name, axis, gear]) => (node(name) ? [{ node: node(name), axis, gear }] : []));
  const heaps = new Map();
  const read = (shut) => root.traverse((o) => {
    if (!o.isMesh || !o.userData.lod) return;
    let kind = MISSILES.includes(o.material.name) ? 'arms' : legs.includes(o) || LEG_PAINT.test(o.material.name) ? 'legs' : 'body', frame = root, rotor = -1;
    for (let a = o; a; a = a.parent) {
      if (kind === 'body') kind = DOORS.test(a.name) ? 'doors' : LEGS.test(a.name) ? 'legs' : kind;
      const r = rotors.findIndex((x) => x.node === a);
      if (r >= 0) { rotor = r; frame = a; kind = 'rotor'; }
      if (/_blur$/.test(a.name)) kind = 'skip';
    }
    if (kind === 'skip' || (shut && kind !== 'doors')) return;
    if (shut) kind = 'shut';
    const add = (mesh, kind, baked) => {
      const key = `${kind} ${rotor} ${o.material.uuid}`;
      if (!heaps.has(key)) heaps.set(key, { kind, rotor, baked, material: o.material, list: [] });
      heaps.get(key).list.push(flat(mesh, frame));
    };
    // (the F-4's tanks and pod are part of its model: parts of their own, there or not as the load says)
    const own = kind === 'body' ? (BAKED[id] || []).filter((b) => b.nodes.some((n) => o.name === n || o.userData.lodOf?.includes(n))) : [];
    let rest = o;
    for (const b of own) {
      const m = taken(o, b.cut); if (m.geometry.index.count) add(m, `baked ${b.station}`, b);
      if (rest === o) { rest = new THREE.Mesh(o.geometry, o.material); rest.matrixWorld.copy(o.matrixWorld); }
    }
    if (own.length) cutParts(rest, own.map((b) => b.cut));
    if (!rest.geometry.index || rest.geometry.index.count) add(rest, kind);
  });
  read(false);
  await breath();
  const rotorAt = rotors.map((r) => r.node.matrixWorld.clone());
  const lamps = LAMPS.flatMap(([name, color, kind]) => { const q = at(name); return q ? [{ at: q, color: COLOR[color], kind }] : []; });
  const flames = FLAMES[id] ? ['nozzle_1', 'nozzle_2'].map(at).filter(Boolean) : [];
  if ([...heaps.values()].some((h) => h.kind === 'doors')) { stand(0); read(true); }
  const parts = [...heaps.values()].map(({ list, ...h }) => ({ ...h, geometry: list.length > 1 ? mergeGeometries(list) : list[0] }));
  if (night) for (const m of new Set(parts.map((x) => x.material))) nightCoat(m);      // (the air's own light: without it they are black holes in the night)
  const box = new THREE.Box3();
  for (const x of parts) if (x.kind === 'body') { x.geometry.computeBoundingBox(); box.union(x.geometry.boundingBox); }
  return { id, span: box.max.x - box.min.x, top: box.max.y, parts, lamps, rotors: rotors.map((r, i) => ({ matrix: rotorAt[i], axis: r.axis, gear: r.gear })),
    flames, size: FLAMES[id] || 1, fixedGear: def.category === 'helicopter' };
}

export function createCrafts({ scene, loader, compile = async () => {}, phone = false, night = false, read = readKit }) {
  const root = new THREE.Group(); root.name = 'online_crafts'; root.matrixAutoUpdate = false;
  const kits = new Map(), blades = new Float64Array(MAX_PLAYERS);
  let time = 0;
  const instanced = (geometry, material, n) => {
    const m = new THREE.InstancedMesh(geometry, material, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.matrixAutoUpdate = false; m.count = 0; m.visible = false;
    return m;
  };
  const flameGeo = flameGeometry(FLAME);
  flameGeo.setAttribute('aLevel', new THREE.InstancedBufferAttribute(new Float32Array(OTHERS * 4), 2).setUsage(THREE.DynamicDrawUsage));
  const flames = instanced(flameGeo, instancedFlame(), OTHERS * 2); flames.renderOrder = 5;
  const lampGeo = new THREE.BufferGeometry();
  lampGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LAMPS_MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
  lampGeo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(LAMPS_MAX * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const lamps = new THREE.Points(lampGeo, new THREE.ShaderMaterial({ uniforms: { uPx: { value: 1000 } }, vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS, ...additive, fog: false }));
  lamps.frustumCulled = false; lamps.matrixAutoUpdate = false; lamps.renderOrder = 6; lamps.visible = false;
  root.add(flames, lamps);
  scene.add(root);
  // What the first draw of a mesh still costs (its triangles and pictures go up, Direct3D fits the program to them) comes one mesh a frame: too
  // small to be seen, before the type is shown. All parts of a type at once, or of several, made one long frame. A frame counts when it was
  // drawn: under the big map the flight goes on without a picture. Behind the loading screen all of them take the same one.
  const first = [], speck = new THREE.Matrix4().makeScale(1e-6, 1e-6, 1e-6);
  function warm(group, meshes, ready) {
    meshes.forEach((mesh, i) => {
      const x = { group, mesh, done: false, ready: i === meshes.length - 1 && ready };
      mesh.visible = false; mesh.count = 1; speck.toArray(mesh.instanceMatrix.array); mesh.instanceMatrix.needsUpdate = true;
      mesh.onAfterRender = () => { x.done = true; };
      first.push(x);
    });
    group.visible = true;
  }
  function nextFirst(loading) {
    while (first.length && (first[0].done || !first[0].group.parent)) {      // (drawn, or gone meanwhile)
      const { group, mesh, ready } = first.shift();
      mesh.visible = false; mesh.count = 0; mesh.boundingSphere = null; delete mesh.onAfterRender;      // (three sorts see-through meshes by that ball: not by the speck's)
      if (ready && group.parent) ready();
    }
    first.forEach((x, i) => { x.mesh.visible = loading || i === 0; });
  }
  // Programs first, picture after: hidden until they are linked. (Drawing none of them is not enough: the card is asked for
  // the program all the same, and the frame waits for it.) One type after the other, or they would link in each other's way.
  let queue = Promise.all([compile(flames), compile(lamps)]).catch(() => {});

  // ---- what they carry
  const loads = new Map();        // `f16 1:aim120c,…` → { load, near, far, group, ready, used }
  let stock = null;               // the models, the first time somebody carries one
  const models = () => (stock ||= loadCode(() => import('../weapons/hang.js')).then(async (hang) => {
    const { scene: from } = await loader.loadGLTF(hang.STORES_URL), material = hang.storesMaterial(from).clone();      // (its own: the player's is drawn without instances)
    if (night) nightCoat(material, material.userData.nightLook);
    return { from, material, merge: hang.mergePieces };
  }).catch((e) => { stock = null; throw e; }));
  function drop(key) { const l = loads.get(key); loads.delete(key); l.gone = true; if (l.group) { root.remove(l.group); for (const m of [l.near, l.far]) { m?.geometry.dispose(); m?.dispose(); } } }
  async function hangUp(l) {
    if (l.gone) return;
    const pieces = piecesOf(l.id, l.load);
    if (!pieces.length) return;      // (inside KAAN's body: nothing to see)
    const { from, material, merge } = await models(), group = new THREE.Group(), made = []; group.matrixAutoUpdate = false; group.visible = false;
    for (const k of phone ? ['far'] : ['far', 'near']) {
      await breath();
      const g = merge(pieces, from, k === 'far'); if (!g) return;
      const m = l[k] = instanced(g, material, OTHERS); m.visible = true; m.receiveShadow = m.castShadow = !phone;      // (its shadow's program is linked as well)
      group.add(m); made.push(m);
    }
    l.group = group;
    if (l.gone) { for (const m of [l.near, l.far]) { m?.geometry.dispose(); m?.dispose(); } return; }
    root.add(group);
    try { await compile(group); } catch { /* the first draw links them */ }
    warm(group, made, () => { l.ready = true; });
  }
  /** What somebody carries, from its text; asked for once. */
  function carried(id, text) {
    const key = `${id} ${text}`;
    let l = loads.get(key);
    if (l && (!l.failed || performance.now() - l.failed < 10000)) return l;
    loads.delete(key);
    if (loads.size >= LOADS) { const [old, x] = [...loads].reduce((a, b) => (b[1].used < a[1].used ? b : a)); if (x.used < time) drop(old); else return null; }
    loads.set(key, l = { id, load: readLoad(id, text), ready: false, used: time });
    if (l.load && piecesOf(id, l.load).length) {      // (its file is waited for beside the queue: on a slow line no aircraft waits for somebody's stores)
      const mine = l, failed = (e) => { mine.failed = performance.now(); console.warn('[online] stores', key, e && e.message); };
      models().then(() => { queue = queue.then(() => hangUp(mine)).catch(failed); }, failed);
    }
    return l;
  }

  async function load(kit) {
    const made = await read(loader, kit.id, night);
    if (kit.gone) return;
    const group = new THREE.Group(); group.matrixAutoUpdate = false; group.visible = false;
    const rows = {};      // (parts of one kind stand in the same places: one copy of them goes to the card, not one for each part)
    for (const x of made.parts) {
      x.mesh = instanced(x.geometry, x.material, OTHERS); x.mesh.visible = true;
      x.mesh.instanceMatrix = rows[`${x.kind} ${x.rotor}`] ||= x.mesh.instanceMatrix;
      x.mesh.receiveShadow = !phone; x.mesh.castShadow = x.casts = !phone && x.kind !== 'rotor' && !x.material.transparent;
      group.add(x.mesh);
    }
    root.add(group);
    try { await compile(group); } catch { /* the first draw links them */ }
    if (kit.gone) return;
    Object.assign(kit, made, { group });
    warm(group, made.parts.map((x) => x.mesh), () => { kit.ready = true; });
  }
  const put = (mesh, m) => { m.toArray(mesh.instanceMatrix.array, mesh.count * 16); mesh.count++; };
  const close = (mesh) => { mesh.visible = mesh.count > 0; if (mesh.count) mesh.instanceMatrix.needsUpdate = true; };

  return {
    root, kits,
    want(id) {
      let kit = kits.get(id);
      if (kit && (!kit.failed || performance.now() - kit.failed < 10000)) return kit;
      kits.set(id, kit = { id, ready: false, span: 12, top: 3 });
      const mine = kit; queue = queue.then(() => load(mine)).catch((e) => { mine.failed = performance.now(); console.warn('[online] aircraft', id, e && e.message); });
      return kit;
    },
    update(dt, list, camera, anchor, height, loading = false) {
      time += dt;
      nextFirst(loading);
      root.matrix.makeTranslation(anchor.x, anchor.y, anchor.z); root.matrixWorldNeedsUpdate = true;
      camera.getWorldPosition(eye);
      const px = height / (2 * Math.tan(camera.fov * Math.PI / 360)) * (camera.zoom || 1);
      for (const kit of kits.values()) if (kit.ready) { kit.near = Infinity; for (const x of kit.parts) x.mesh.count = 0; }
      for (const l of loads.values()) if (l.ready) for (const m of [l.near, l.far]) if (m) { m.count = 0; m.castShadow = false; }
      flames.count = 0;
      const level = flameGeo.attributes.aLevel.array, P = lampGeo.attributes.position.array, A = lampGeo.attributes.aGlow.array;
      let nl = 0;
      for (const c of list) {
        const kit = this.want(c.aircraft), l = c.stores ? carried(c.aircraft, c.stores) : null;      // (asked for beside the type, not after it)
        if (l) l.used = time;
        if (!kit.ready) continue;
        const d = c.pos.distanceTo(eye), dead = c.flags & FLAG.crashed;
        // far away a real aircraft is still a speck: never thinner than about four pixels, at most 2.5 times its size
        const size = THREE.MathUtils.clamp(d * 4 / (px * kit.span), 1, 2.5);
        m4.compose(p.subVectors(c.pos, anchor), c.quat, one.setScalar(size));
        blades[c.slot] = (blades[c.slot] + dt * 27 * c.rotor) % (2 * Math.PI);
        kit.near = Math.min(kit.near, d);
        const seen = px * kit.span * size > SPECK * d;
        if (l?.ready && c.armed && seen) { const m = l.near && d < NEAR ? l.near : l.far; if (m.count < OTHERS) put(m, m4); m.castShadow ||= !phone && d < SHADOWS; }
        if (seen) for (const x of kit.parts) {
          if (x.baked && !stays(x.baked, l?.load)) continue;
          if (x.mesh.count >= OTHERS || (x.kind === 'arms' && (!c.armed || l?.load)) || ((x.kind === 'legs' || x.kind === 'doors') && !kit.fixedGear && c.gear < 0.02) || (x.kind === 'shut' && c.gear >= 0.02)) continue;
          if (x.kind !== 'rotor') { put(x.mesh, m4); continue; }
          const r = kit.rotors[x.rotor], a = blades[c.slot] * r.gear;
          put(x.mesh, part.multiplyMatrices(m4, r.matrix).multiply(r.axis === 'y' ? turn.makeRotationY(a) : turn.makeRotationX(a)));
        }
        if (d < 9000 && !dead && (c.burner > 0.02 || c.throttle > 0.6)) for (const at of kit.flames) {
          level[flames.count * 2] = c.burner; level[flames.count * 2 + 1] = THREE.MathUtils.clamp((c.throttle - 0.6) * 1.2, 0, 0.5) + 0.8 * c.burner;
          put(flames, part.makeScale(kit.size, kit.size, kit.size).setPosition(at).premultiply(m4));
        }
        if (d > (night ? 40000 : 6000) || dead) continue;
        const flash = (time + c.slot * 0.17) % 1.2;
        for (const l of kit.lamps) {
          const on = c.flags & FLAG[l.kind];
          if (!on || nl >= LAMPS_MAX) continue;
          const k = l.kind === 'strobe' ? (flash < 0.05 || (flash > 0.12 && flash < 0.17) ? (night ? 3 : 1.1) : 0) : l.kind === 'landing' ? (night ? 4 : 2) : night ? 1 : 0.32;
          if (!k) continue;
          v.copy(l.at).applyMatrix4(m4); v.toArray(P, nl * 3);
          const b = Math.min(1, k);
          A[nl * 4] = l.color[0] * b; A[nl * 4 + 1] = l.color[1] * b; A[nl * 4 + 2] = l.color[2] * b; A[nl * 4 + 3] = 0.55 * Math.sqrt(k);
          nl++;
        }
      }
      for (const kit of kits.values()) if (kit.ready) for (const x of kit.parts) { close(x.mesh); x.mesh.castShadow = x.casts && kit.near < SHADOWS; }
      for (const l of loads.values()) if (l.ready) for (const m of [l.near, l.far]) if (m) close(m);
      close(flames);
      if (flames.count) { flames.material.uniforms.uTime.value = time; flameGeo.attributes.aLevel.needsUpdate = true; }
      lamps.visible = nl > 0; lampGeo.setDrawRange(0, nl);
      if (nl) { lampGeo.attributes.position.needsUpdate = lampGeo.attributes.aGlow.needsUpdate = true; lamps.material.uniforms.uPx.value = px; }
    },
    dispose() {
      scene.remove(root);
      for (const key of [...loads.keys()]) drop(key);
      stock?.then((s) => s.material.dispose(), () => {});
      for (const kit of kits.values()) { kit.gone = true; for (const x of kit.parts || []) { x.mesh?.dispose(); x.geometry.dispose(); x.material.dispose(); } }
      flames.dispose(); flameGeo.dispose(); flames.material.dispose(); lampGeo.dispose(); lamps.material.dispose();
    },
  };
}

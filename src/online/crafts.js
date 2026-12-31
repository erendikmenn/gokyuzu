// The other players' aircraft: each type's small model (assets/aircraft/<id>/<id>_lod.glb, 0.2 to 1.5 MB, the one that stands in
// for the player's own while that loads), flattened to one instanced draw per material for everybody who flies it. A type is
// read, flattened, compiled and only then shown; nothing about another player ever reads a piece of the map.
//
//   crafts = createCrafts({ scene, loader, compile, phone, night })
//   crafts.want(id)                                  a type somebody flies: starts loading it
//   crafts.update(dt, list, camera, anchor, height)  list: { aircraft, pos, quat, gear, burner, throttle, rotor, flags, armed, slot }
//
// Places are kept relative to `anchor` (the player's aircraft): a card counts in 32 bits, 3 cm a step 500 km from the origin.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadAircraftDefinition } from '../aircraft/registry.js';
import { MISSILES } from '../aircraft/livery.js';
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
const SPECK = 0.7, SHADOWS = 4000;      // px: thinner than this nothing of it is drawn; m: farther than this nobody casts a shadow
/** Between the steps of making a type ready the flight gets its frames. */
const breath = () => new Promise((go) => setTimeout(go, 0));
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
    const key = `${kind} ${rotor} ${o.material.uuid}`;
    if (!heaps.has(key)) heaps.set(key, { kind, rotor, material: o.material, list: [] });
    heaps.get(key).list.push(flat(o, frame));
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

export function createCrafts({ scene, loader, compile = async () => {}, phone = false, night = false }) {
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
  // Programs first, picture after: hidden until they are linked. (Drawing none of them is not enough: the card is asked for
  // the program all the same, and the frame waits for it.) One type after the other, or they would link in each other's way.
  let queue = Promise.all([compile(flames), compile(lamps)]).catch(() => {});

  async function load(kit) {
    const read = await readKit(loader, kit.id, night);
    if (kit.gone) return;
    const group = new THREE.Group(); group.matrixAutoUpdate = false; group.visible = false;
    const rows = {};      // (parts of one kind stand in the same places: one copy of them goes to the card, not one for each part)
    for (const x of read.parts) {
      x.mesh = instanced(x.geometry, x.material, OTHERS); x.mesh.visible = true;
      x.mesh.instanceMatrix = rows[`${x.kind} ${x.rotor}`] ||= x.mesh.instanceMatrix;
      x.mesh.receiveShadow = !phone; x.mesh.castShadow = x.casts = !phone && x.kind !== 'rotor' && !x.material.transparent;
      group.add(x.mesh);
    }
    root.add(group);
    try { await compile(group); } catch { /* the first draw links them */ }
    group.visible = true;
    Object.assign(kit, read, { group, ready: true });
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
    update(dt, list, camera, anchor, height) {
      time += dt;
      root.matrix.makeTranslation(anchor.x, anchor.y, anchor.z); root.matrixWorldNeedsUpdate = true;
      camera.getWorldPosition(eye);
      const px = height / (2 * Math.tan(camera.fov * Math.PI / 360)) * (camera.zoom || 1);
      for (const kit of kits.values()) if (kit.ready) { kit.near = Infinity; for (const x of kit.parts) x.mesh.count = 0; }
      flames.count = 0;
      const level = flameGeo.attributes.aLevel.array, P = lampGeo.attributes.position.array, A = lampGeo.attributes.aGlow.array;
      let nl = 0;
      for (const c of list) {
        const kit = this.want(c.aircraft);
        if (!kit.ready) continue;
        const d = c.pos.distanceTo(eye), dead = c.flags & FLAG.crashed;
        // far away a real aircraft is still a speck: never thinner than about four pixels, at most 2.5 times its size
        const size = THREE.MathUtils.clamp(d * 4 / (px * kit.span), 1, 2.5);
        m4.compose(p.subVectors(c.pos, anchor), c.quat, one.setScalar(size));
        blades[c.slot] = (blades[c.slot] + dt * 27 * c.rotor) % (2 * Math.PI);
        kit.near = Math.min(kit.near, d);
        if (px * kit.span * size > SPECK * d) for (const x of kit.parts) {
          if (x.mesh.count >= OTHERS || (x.kind === 'arms' && !c.armed) || ((x.kind === 'legs' || x.kind === 'doors') && !kit.fixedGear && c.gear < 0.02) || (x.kind === 'shut' && c.gear >= 0.02)) continue;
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
      close(flames);
      if (flames.count) { flames.material.uniforms.uTime.value = time; flameGeo.attributes.aLevel.needsUpdate = true; }
      lamps.visible = nl > 0; lampGeo.setDrawRange(0, nl);
      if (nl) { lampGeo.attributes.position.needsUpdate = lampGeo.attributes.aGlow.needsUpdate = true; lamps.material.uniforms.uPx.value = px; }
    },
    dispose() {
      scene.remove(root);
      for (const kit of kits.values()) { kit.gone = true; for (const x of kit.parts || []) { x.mesh?.dispose(); x.geometry.dispose(); x.material.dispose(); } }
      flames.dispose(); flameGeo.dispose(); flames.material.dispose(); lampGeo.dispose(); lamps.material.dispose();
    },
  };
}

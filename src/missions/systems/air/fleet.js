// The other aircraft drawn (assets/missions/air/, made by tools/assets/air/): one mesh and one map each, so all aircraft of a
// type and paint are one draw near, one far and one for the wheels. Everything a mission may show is loaded, compiled and
// drawn once behind the loading screen (create → prepare in index.js); in flight only instance matrices are written.
//
//   fleet = await createFleet({ scene, loader, quality, night, smoke, bare }, [{ type, paint, n }])
//   fleet.add(c) remove(c) hit(c) clear()      update(dt, crafts, camera, anchor)      dispose()
//
// Places are kept relative to `anchor` (the player's aircraft): a card counts in 32 bits, 3 cm a step 500 km from the map's
// origin. PAINTS says what each paint carries; a type may only be shown in one of its own, and never in the plain model's.
import * as THREE from 'three';
import { flameGeometry, flameMaterial } from '../../../aircraft/airshow-rig.js';
import { createSmoke } from '../../../app/smoke.js';
import { aerialParams } from '../../../world-sf/environment-atmosphere.js';
import { TYPES } from './types.js';
import { clamp } from '../../util.js';

export const DIR = 'assets/missions/air/';
/** type → paint → the marks on it (tests/missions-tr-hava.test.mjs; pictures from six sides in the report). */
export const PAINTS = {
  f16: { tr: { nation: 'tr', marks: ['red-white-red roundels', 'Turkish flag on the fin'] }, gr: { nation: 'gr', marks: ['blue-white-blue roundels', 'blue-white-blue fin flash'] } },
  f4: { tr: { nation: 'tr', marks: ['red-white-red roundels', 'Turkish flag on the fin'] } },
  a320neo: { plain: { nation: '', marks: ['registration TC-KUŞ'] } },
  prop: { plain: { nation: '', marks: ['registration TC-GÖK'] } },
  uav: { plain: { nation: '', marks: [] } },
  cruise: { target: { nation: '', marks: ['orange target bands'] } },
};
/** Every file a list of { type, paint } needs (tools and tests). */
export const filesOf = (list, phone = false) => [...new Set(list.flatMap(({ type, paint }) => [`${type}.glb`, `${type}-${paintOf(type, paint)}${phone && BIG.has(type) ? '.phone' : ''}.glb`]))];
export function paintOf(type, paint) {
  const P = PAINTS[type];
  if (!P) throw new Error(`no light model of ${type}`);
  const p = paint || Object.keys(P)[0];
  if (!P[p]) throw new Error(`${type} has no paint '${p}'`);
  return p;
}
const BIG = new Set(['f16', 'f4', 'a320neo']);      // (their maps are 2048²: phones get the half-size file)

// x y z in metres from the centre of gravity, colour (0 red, 1 green, 2 white, 3 the F-16's green, which leans to cyan), kind (0 steady, 1 flash, 2 beacon, 3 landing light)
const R = 0, G = 1, WHITE = 2, C = 3;
const LIGHTS = {
  f16: [[-4.75, 0, 1.0, R, 0], [4.75, 0, 1.0, C, 0], [-0.82, -0.48, -3.38, R, 0], [0.82, -0.48, -3.38, C, 0], [0, 3.2, 6.3, WHITE, 0], [0, 3.3, 5.0, WHITE, 1], [0, -1.22, -3.6, WHITE, 3]],
  f4: [[-5.86, -0.05, 3.0, R, 0], [5.86, -0.05, 3.0, G, 0], [0, 2.78, 8.9, WHITE, 0], [0, 1.9, 5.37, R, 2], [0, -0.75, -5.6, WHITE, 3]],
  a320neo: [[-16.2, 0.47, 3.7, R, 0], [16.2, 0.47, 3.7, G, 0], [0, 1.4, 20.9, WHITE, 0], [-16.3, 0.5, 3.9, WHITE, 1], [16.3, 0.5, 3.9, WHITE, 1], [0, 1.4, 21.0, WHITE, 1], [0, 2.2, -1.5, R, 2], [0, -2.25, -1, R, 2], [-2.6, -0.9, -3.4, WHITE, 3], [2.6, -0.9, -3.4, WHITE, 3]],
  prop: [[-8.3, 0.12, 0.05, R, 0], [8.3, 0.12, 0.05, G, 0], [0, 3.05, 7.8, WHITE, 0], [-8.32, 0.12, 0.2, WHITE, 1], [8.32, 0.12, 0.2, WHITE, 1], [0, 3.22, 6.4, R, 2], [-2.62, -0.95, -1.0, WHITE, 3], [2.62, -0.95, -1.0, WHITE, 3]],
  uav: [[-6, 0.3, -0.1, R, 0], [6, 0.3, -0.1, G, 0], [0, 0.4, 3, WHITE, 1]],
  cruise: [],
};
const RGB = [[1, 0.08, 0.04], [0.06, 1, 0.3], [1, 0.97, 0.9], [0.05, 1, 0.55]];
const PROPS = { prop: [[-2.62, -0.3, -3.44, 1.25, 4, 29], [2.62, -0.3, -3.44, 1.25, 4, 28.3]], uav: [[0, 0.05, 3.32, 0.8, 2, 38]] };   // x y z radius blades turns/s
const FLAME = { radius: 0.47, throat: 0.4, depth: 0.7 }, FLAMES = { f16: [[0, 0, 5.78]], f4: [[-0.63, -0.25, 5.2], [0.63, -0.25, 5.2]] };   // the nozzles
const EJECT = new Set(['f16', 'f4']);

const LIGHT_VS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aGlow; uniform float uPx; varying vec3 vCol; varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(-mv.z, 1.0), px = aGlow.w * uPx / d;
    gl_PointSize = clamp(px, 2.2, 90.0) * step(0.001, aGlow.w);
    vA = min(1.0, 0.35 + px / 2.2 * 0.65); vCol = aGlow.rgb;
    #include <logdepthbuf_vertex>
  }`;
const LIGHT_FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vCol; varying float vA;
  void main() {
    #include <logdepthbuf_fragment>
    float r = length(gl_PointCoord - 0.5) * 2.0, core = smoothstep(0.45, 0.0, r), halo = max(0.0, 1.0 - r); halo *= halo;
    vec3 c = (vCol * halo * 0.7 + mix(vCol, vec3(1.0), 0.6) * core) * vA;
    gl_FragColor = vec4(c, 1.0);
  }`;
const PROP_VS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec3 aSpin; varying vec2 vP; varying vec3 vSpin;
  void main() { vP = position.xy; vSpin = aSpin; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
  }`;
// A turning propeller: a faint grey disc, denser at the hub, the blades' shadow going round slowly (as a camera sees it),
// and the thin yellow ring of the painted tips.
const PROP_FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uTime; uniform float uDay; varying vec2 vP; varying vec3 vSpin;
  void main() {
    #include <logdepthbuf_fragment>
    float r = length(vP); if (r > 1.0) discard;
    float a = atan(vP.y, vP.x), n = vSpin.x;
    float blade = pow(0.5 + 0.5 * cos(n * (a - uTime * vSpin.y)), 3.0);
    float k = (0.10 + 0.16 * blade) * smoothstep(1.0, 0.97, r) * smoothstep(0.08, 0.16, r) * (1.25 - 0.6 * r);
    float tip = smoothstep(0.93, 0.945, r) * smoothstep(0.985, 0.97, r);
    gl_FragColor = vec4(mix(vec3(0.09, 0.095, 0.10), vec3(0.8, 0.62, 0.12), tip) * uDay, k + tip * 0.10);
  }`;

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };
const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), v = new THREE.Vector3(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), eye = new THREE.Vector3(), q0 = new THREE.Quaternion(), fwd = new THREE.Vector3(), toEye = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** The instanced flame of the fighters: the display teams' flame (airshow-rig.js) with its level per aircraft. */
function instancedFlame() {
  const m = flameMaterial(), swap = (s, a, b) => { if (!s.includes(a)) throw new Error('flame shader changed'); return s.replaceAll(a, b); };
  m.vertexShader = swap(swap(swap(m.vertexShader, 'uniform float uAB;', 'attribute vec2 aLevel; varying vec2 vLevel;\n#define uAB aLevel.x\n'), 'modelViewMatrix * vec4(p, 1.0)', 'modelViewMatrix * instanceMatrix * vec4(p, 1.0)'), 'normalMatrix * normal', 'normalMatrix * mat3(instanceMatrix) * normal').replace('void main() {', 'void main() { vLevel = aLevel;');
  m.fragmentShader = swap(m.fragmentShader, 'uniform float uAB; uniform float uGlow;', 'varying vec2 vLevel;\n#define uAB vLevel.x\n#define uGlow vLevel.y\n');
  m.customProgramCacheKey = () => 'air-flame';
  return m;
}

function chuteGeometry() {
  const parts = [], cap = new THREE.SphereGeometry(4.2, 16, 5, 0, Math.PI * 2, 0, Math.PI * 0.42); cap.translate(0, 5.2, 0); parts.push([cap, (i) => (Math.floor((i % 17) / 2) % 2 ? [0.9, 0.42, 0.12] : [0.93, 0.93, 0.9])]);
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, g = new THREE.CylinderGeometry(0.012, 0.012, 7.6, 3, 1); g.rotateZ(Math.atan2(4, 6.2)); g.translate(-2.02, 3.3, 0); g.rotateY(a); parts.push([g, () => [0.75, 0.75, 0.72]]); }
  const man = new THREE.CapsuleGeometry(0.24, 1.2, 2, 6); parts.push([man, () => [0.16, 0.19, 0.14]]);
  const pos = [], nor = [], col = [], idx = [];
  for (const [g, c] of parts) { const b = pos.length / 3, P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(...c(i)); } for (const i of g.index.array) idx.push(b + i); g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

/** At night our own lights reach the aircraft beside us: faint, from where we look, gone at 450 m (an estimate: enough to tell its shape and
 *  to read its tail from a hundred metres, as the crews of such flights do with a hand lamp or an identification light). */
const ours = { value: 0.16 };
function lampLit(mat) {
  mat.emissive.set(0xffffff); mat.emissiveMap = mat.map; mat.emissiveIntensity = 1;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOurs = ours;
    const at = '#include <emissivemap_fragment>'; if (!sh.fragmentShader.includes(at)) throw new Error('standard shader changed');
    sh.fragmentShader = 'uniform float uOurs;\n' + sh.fragmentShader.replace(at, `${at}
      totalEmissiveRadiance *= uOurs * smoothstep(450.0, 90.0, length(vViewPosition)) * (0.2 + 0.8 * max(dot(normal, normalize(vViewPosition)), 0.0));`);
  };
  mat.customProgramCacheKey = () => 'air-lamp';
}

/** Our own fighters carry a missile at each wing tip (x m of its launcher's inner face). A commemorative flight flies without them: the same
 *  geometry less every piece (its triangles hang together) that begins outside x and ends beyond the launcher; the empty launchers stay. */
const RAIL = { f16: { from: 4.65, past: 4.77 } };
export function withoutMissiles(geo, { from, past }) {
  const P = geo.attributes.position, I = geo.index, at = new Map(), up = new Int32Array(P.count);
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < P.count; i++) {
    const k = `${Math.round(P.getX(i) * 2000)},${Math.round(P.getY(i) * 2000)},${Math.round(P.getZ(i) * 2000)}`;
    if (!at.has(k)) at.set(k, i); up[i] = at.get(k);
  }
  for (let i = 0; i < I.count; i += 3) { const a = top(I.getX(i)); up[top(I.getX(i + 1))] = a; up[top(I.getX(i + 2))] = a; }
  const lo = new Float32Array(P.count).fill(1e9), hi = new Float32Array(P.count), keep = [];
  for (let i = 0; i < P.count; i++) { const r = top(i), x = Math.abs(P.getX(i)); if (x < lo[r]) lo[r] = x; if (x > hi[r]) hi[r] = x; }
  for (let i = 0; i < I.count; i += 3) { const r = top(I.getX(i)); if (!(lo[r] > from && hi[r] > past)) keep.push(I.getX(i), I.getX(i + 1), I.getX(i + 2)); }
  const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(keep); g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere; return g;
}

export async function createFleet({ scene, loader, quality = {}, night = false, smoke = false, bare = false, groundAt = null }, list) {
  const phone = quality.deviceClass === 'phone', root = new THREE.Group(); root.name = 'air_fleet';
  const byKey = new Map(), groups = [], owned = [];
  const total = new Map();
  for (const { type, paint, n = 1 } of list) { const k = `${type}-${paintOf(type, paint)}`; total.set(k, (total.get(k) || 0) + n); }
  const models = new Map();
  const model = (type) => { if (!models.has(type)) models.set(type, loader.loadGLTF(`${DIR}${type}.glb`)); return models.get(type); };
  await Promise.all([...total].map(async ([key, n]) => {
    const [type, paint] = key.split('-');
    const [m, skin] = await Promise.all([model(type), loader.loadGLTF(`${DIR}${key}${phone && BIG.has(type) ? '.phone' : ''}.glb`)]);
    const part = {}; let base = null, map = null;
    m.scene.traverse((o) => { if (o.isMesh) { part[o.name] = o.geometry; base = o.material; } });
    skin.scene.traverse((o) => { if (o.isMesh && o.material.map) map = o.material.map; });
    if (!part.body || !part.far || !map) throw new Error(`incomplete aircraft ${key}`);
    if (bare && RAIL[type]) for (const k of ['body', 'far']) owned.push(part[k] = withoutMissiles(part[k], RAIL[type]));
    map.anisotropy = phone ? 2 : 8;
    const mat = base.clone(); mat.map = map; mat.name = `air_${key}`; mat.envMapIntensity = 1; if (night) lampLit(mat); owned.push(mat);
    const mesh = (geo, material, shadow) => {
      const k = new THREE.InstancedMesh(geo, material, n); k.name = `air_${key}`; k.frustumCulled = false; k.receiveShadow = !shadow && !phone; k.castShadow = !!shadow;
      k.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < n; i++) k.setMatrixAt(i, ZERO); k.matrixAutoUpdate = false; root.add(k); return k;
    };
    const cast = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); owned.push(cast);
    const g = { type, paint, key, n, T: TYPES[type], near: mesh(part.body, mat), far: mesh(part.far, mat), gear: part.gear ? mesh(part.gear, mat) : null, cast: mesh(part.far, cast, true), i: [0, 0, 0, 0], range: TYPES[type].span * (phone ? 12 : 26) };
    g.far.receiveShadow = false; g.cast.renderOrder = -1;
    byKey.set(key, g); groups.push(g);
  }));

  // --- lights, flames, propellers: one draw each for everybody
  const all = [...total].reduce((a, [k, n]) => a + n * LIGHTS[k.split('-')[0]].length, 0);
  let lights = null, flames = null, props = null, chutes = null, trails = null;
  if (all) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(all * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(all * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    lights = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uPx: { value: 1000 } }, vertexShader: LIGHT_VS, fragmentShader: LIGHT_FS, ...additive, fog: false })); lights.renderOrder = 6;
    // a point's size counts the picture's own pixels, and the picture is drawn smaller than the screen on many computers and phones
    const size = new THREE.Vector2(), { uPx } = lights.material.uniforms; lights.onBeforeRender = (r, _, camera) => { uPx.value = r.getDrawingBufferSize(size).y / 2 * camera.projectionMatrix.elements[5]; };
  }
  const count = (table) => [...total].reduce((a, [k, n]) => a + n * (table[k.split('-')[0]] || []).length, 0);
  const nf = count(FLAMES), np = count(PROPS);
  if (nf) {
    const geo = flameGeometry(FLAME); geo.setAttribute('aLevel', new THREE.InstancedBufferAttribute(new Float32Array(nf * 2), 2).setUsage(THREE.DynamicDrawUsage));
    flames = new THREE.InstancedMesh(geo, instancedFlame(), nf); flames.renderOrder = 5;
  }
  if (np) {
    const geo = new THREE.CircleGeometry(1, 40); geo.setAttribute('aSpin', new THREE.InstancedBufferAttribute(new Float32Array(np * 3), 3).setUsage(THREE.DynamicDrawUsage));
    props = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uDay: { value: night ? 0.12 : 1 } }, vertexShader: PROP_VS, fragmentShader: PROP_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }), np); props.renderOrder = 4;
  }
  if (smoke) {
    trails = createSmoke(scene, { preset: phone ? 'phone' : 'desktop', maxEmitters: phone ? 2 : 3 }); trails.mesh.name = 'air_hit_smoke';
    const u = trails.material.uniforms; u.uLife.value = 14; u.uW0.value = 0.9; u.uGrow.value = 1.5; u.uSink.value = -0.4; u.uOpacity.value = 0.75;
    if ([...total.keys()].some((k) => EJECT.has(k.split('-')[0]))) { chutes = new THREE.InstancedMesh(chuteGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 3); chutes.name = 'air_chutes'; }
  }
  for (const o of [lights, flames, props, chutes]) if (o) { o.frustumCulled = false; o.matrixAutoUpdate = false; root.add(o); if (o.isInstancedMesh) { o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < o.instanceMatrix.count; i++) o.setMatrixAt(i, ZERO); } }
  const emitters = trails ? Array.from({ length: phone ? 2 : 3 }, () => ({ e: trails.emitter(), c: null })) : [], jumpers = [];
  const soot = [0.05, 0.045, 0.04, 1];
  root.matrixAutoUpdate = false; scene.add(root);

  let time = 0, warm = true;
  const put = (mesh, i, m) => m.toArray(mesh.instanceMatrix.array, i * 16);
  const seen = (n) => (warm && !n ? 1 : n);       // (until the flight moves one empty instance of each is drawn: buffers and maps are on the card)
  const show = (mesh, n) => { mesh.count = n; mesh.visible = n > 0; if (n) mesh.instanceMatrix.needsUpdate = true; };

  const fleet = {
    root, groups, paints: [...total.keys()], lamp: ours,
    add(c) {
      const g = byKey.get(`${c.type}-${paintOf(c.type, c.paint)}`);
      if (!g) throw new Error(`${c.type} '${c.paint}' is not in the mission's fleet list`);
      c.group = g;
    },
    remove(c) { for (const k of emitters) if (k.c === c) { k.c = null; k.e.emit(c.pos, false, soot); } },
    hit(c) {
      const k = emitters.find((x) => !x.c); if (k) k.c = c;
      if (chutes && EJECT.has(c.type) && jumpers.length < 3) jumpers.push({ t: -1.1, c, pos: new THREE.Vector3(), vel: new THREE.Vector3(), a: c.random() * 6.3 });
    },
    clear() { jumpers.length = 0; for (const k of emitters) k.c = null; if (trails) trails.clear(); },

    /** After everybody has flown: anchor = the player's place, camera = where it was drawn from last. */
    update(dt, crafts, camera, anchor, height = 1080) {
      time += dt;
      if (warm && dt > 0) warm = false;
      root.matrix.makeTranslation(anchor.x, anchor.y, anchor.z); root.matrixWorldNeedsUpdate = true;
      camera.getWorldPosition(eye);
      const px = height / (2 * Math.tan((camera.fov || 60) * Math.PI / 360)) * (camera.zoom || 1);
      for (const g of groups) g.i[0] = g.i[1] = g.i[2] = g.i[3] = 0;
      let nl = 0, nfl = 0, npr = 0;
      for (let k = 0; k < crafts.length; k++) {
        const c = crafts[k], g = c.group;
        if (!c.visible || !g) continue;
        const d = c.pos.distanceTo(eye), T = g.T;
        // far away a real aircraft is still a speck: never thinner than about four pixels, at most 2.5 times its size
        const size = clamp(d * 4 / (px * T.span), 1, 2.5);
        p.subVectors(c.pos, anchor);
        m4.compose(p, c.quat, s3.setScalar(size));
        const near = d < g.range;
        if (near ? g.i[0] < g.n : g.i[1] < g.n) put(near ? g.near : g.far, near ? g.i[0]++ : g.i[1]++, m4);
        if (g.gear && c.gear > 0.02 && d < g.range * 3 && g.i[2] < g.n) { m5.makeScale(1, clamp(c.gear, 0.02, 1), 1).setPosition(0, -(1 - c.gear) * 0.5, 0); put(g.gear, g.i[2]++, m5.premultiply(m4)); }
        if (d < 130 && !night && g.i[3] < g.n) put(g.cast, g.i[3]++, m4);
        const F = FLAMES[c.type];
        if (F && flames && d < 9000) for (let i = 0; i < F.length && nfl < nf; i++) {
          const L = flames.geometry.attributes.aLevel.array;
          m5.makeTranslation(F[i][0], F[i][1], F[i][2]).premultiply(m4); put(flames, nfl, m5);
          L[nfl * 2] = c.burner; L[nfl * 2 + 1] = c.alive ? clamp((c.throttle - 0.6) * 1.2, 0, 0.5) + 0.8 * c.burner : 0; nfl++;
        }
        const D = PROPS[c.type];
        if (D && props && d < 2500) for (let i = 0; i < D.length && npr < np; i++) {
          const [x, y, z, r, blades, rps] = D[i], S = props.geometry.attributes.aSpin.array;
          m5.makeScale(r, r, 1).setPosition(x, y, z).premultiply(m4); put(props, npr, m5);
          S[npr * 3] = blades; S[npr * 3 + 1] = (rps % 7) - 3.1; npr++;
        }
        if (lights && c.alive) nl = glow(c, nl, d, anchor);
      }
      for (const g of groups) { show(g.near, seen(g.i[0])); show(g.far, seen(g.i[1])); if (g.gear) show(g.gear, seen(g.i[2])); show(g.cast, seen(g.i[3])); }
      if (flames) { flames.material.uniforms.uTime.value = time; show(flames, seen(nfl)); flames.geometry.attributes.aLevel.needsUpdate = true; }
      if (props) { props.material.uniforms.uTime.value = time; show(props, seen(npr)); props.geometry.attributes.aSpin.needsUpdate = true; }
      if (lights) { const a = lights.geometry.attributes; lights.geometry.setDrawRange(0, seen(nl)); lights.visible = warm || nl > 0; if (nl) { a.position.needsUpdate = true; a.aGlow.needsUpdate = true; } }
      if (trails) this.fallen(dt, anchor);
    },

    fallen(dt, anchor) {
      if (aerialParams.sunColor && !this.lit) { trails.setLighting({ sunColor: aerialParams.sunColor, ambient: aerialParams.ambient, sunDir: aerialParams.sunDir }); this.lit = true; }
      for (const k of emitters) if (k.c) k.e.emit(k.c.pos, k.c.visible, soot);
      trails.update(time);
      if (!chutes) return;
      let n = 0;
      for (let i = jumpers.length - 1; i >= 0; i--) {
        const j = jumpers[i]; j.t += dt;
        if (j.t < 0) { j.pos.copy(j.c.pos); j.vel.copy(j.c.vel); continue; }
        const open = clamp((j.t - 0.8) / 1.2, 0, 1), slow = 1 - Math.exp(-dt * (0.4 + 1.6 * open));
        j.vel.x -= j.vel.x * slow; j.vel.z -= j.vel.z * slow; j.vel.y += ((open ? -6 : j.vel.y - 9.8) - j.vel.y) * slow;
        j.pos.addScaledVector(j.vel, dt);
        if (j.t > 90 || (groundAt && j.pos.y < (groundAt(j.pos.x, j.pos.z) || 0))) { jumpers.splice(i, 1); continue; }
        q0.setFromAxisAngle(v.set(Math.cos(j.a), 0, Math.sin(j.a)), 0.12 * Math.sin(j.t * 1.3)); s3.set(0.15 + 0.85 * open, 0.4 + 0.6 * open, 0.15 + 0.85 * open);
        m4.compose(p.subVectors(j.pos, anchor), q0, s3); put(chutes, n++, m4);
      }
      show(chutes, seen(n));
    },
    dispose() {
      scene.remove(root); for (const g of groups) for (const k of ['near', 'far', 'gear', 'cast']) if (g[k]) g[k].dispose();
      for (const o of [lights, flames, props, chutes]) if (o) { o.geometry.dispose(); o.material.dispose(); }
      for (const m of owned) m.dispose(); if (trails) trails.dispose();
    },
  };

  /** The lights of one aircraft: steady ones shine into their own sector, flashes once in 1.2 s, the beacon in between. */
  function glow(c, n, d, anchor) {
    const L = LIGHTS[c.type], on = c.lights, P = lights.geometry.attributes.position.array, A = lights.geometry.attributes.aGlow.array;
    if (d > (night ? 40000 : 6000)) return n;
    const t = (c.t + (c.seed ??= c.random() * 1.2)) % 1.2;
    toEye.copy(eye).sub(c.pos).normalize(); fwd.set(0, 0, -1).applyQuaternion(c.quat);
    const ahead = toEye.dot(fwd); v.set(1, 0, 0).applyQuaternion(c.quat); const right = toEye.dot(v);
    for (let i = 0; i < L.length && n < all; i++) {
      const [x, y, z, col, kind] = L[i];
      let k = 0;
      if (kind === 0) k = on.nav && (col === WHITE ? ahead < -0.3 : (col === R ? right < 0.05 : right > -0.05) && ahead > -0.4) ? (night ? 1 : 0.32) : 0;
      else if (kind === 1) k = on.strobe && (t < 0.05 || (t > 0.12 && t < 0.17)) ? (night ? 3 : 1.1) : 0;
      else if (kind === 2) k = on.strobe && t > 0.6 && t < 0.72 ? (night ? 1.6 : 0.6) : 0;
      else k = on.landing ? clamp((ahead - 0.2) * 1.6, 0, 1) * (night ? 6 : 3.5) : 0;
      if (k <= 0) continue;
      v.set(x, y, z).applyQuaternion(c.quat).add(c.pos).sub(anchor); P[n * 3] = v.x; P[n * 3 + 1] = v.y; P[n * 3 + 2] = v.z;
      const b = Math.min(1, k), rgb = RGB[col]; A[n * 4] = rgb[0] * b; A[n * 4 + 1] = rgb[1] * b; A[n * 4 + 2] = rgb[2] * b; A[n * 4 + 3] = 0.55 * Math.sqrt(k) * (night ? 1.3 : 1);
      n++;
    }
    return n;
  }
  return fleet;
}

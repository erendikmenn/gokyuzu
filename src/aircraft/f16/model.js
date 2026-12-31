// F-16C Block 50 "Fighting Falcon" — model definition + runtime rig (aircraft agent f16).
// The GLB is produced by blender/aircraft/f16/build.py. Node conventions (CONTRACTS-SF.md §5.1): every animated node
// has its origin on the hinge and its local +X along the rotation axis; rotation angles are applied on top of the
// rest quaternion. Signs: positive rotation about local +X moves a trailing edge DOWN (surfaces aft of the hinge).
import * as THREE from 'three';
import { singlePassFlatGlass } from '../glass.js';
import { stowedParts } from '../stowed.js';
import { gearLinks } from './gear-links.js';
import { rigidShadowProxies, webglHost } from '../../core/shadow-proxy.js';
import { livingCockpit } from './cockpit.js';
import { nightSkin } from '../night-skin.js';
import spec from './spec.js';
import { loadCode } from '../../core/load-code.js';
import { uploadContext } from '../../core/canvas-upload.js';

// URLs are resolved relative to this module so that pages outside the repo root (dev/*.html) load the same files.
const ROOT = new URL('../../../', import.meta.url).href;
export const model = {
  url: ROOT + 'assets/aircraft/f16/f16.glb',
  lodUrl: ROOT + 'assets/aircraft/f16/f16_lod.glb',
  // detailed cockpit (CONTRACTS-SF.md §6.2.1): streamed after the exterior, attached with rig.attachCockpit()
  cockpitUrl: ROOT + 'assets/aircraft/f16/f16_cockpit.glb',
  displays: {
    screen_hud: 'f16.hud',
    screen_mfd_L: 'f16.mfd.left',
    screen_mfd_R: 'f16.mfd.right',
    screen_ded: 'f16.ded',
    screen_rwr: 'f16.rwr',
  },
  thumbnail: ROOT + 'renders/aircraft/f16/thumb.jpg',
  // display liveries (src/aircraft/livery.js): an index the asset build writes when local brand liveries exist
  // (blender/aircraft/f16/textures.py --livery <id>); absent → the standard paint only
  liveriesUrl: ROOT + 'assets/aircraft/f16/liveries.json',
};

/** What it can carry under its wings, for the look (./stores.js): fetched only for a flight that chose it. */
export const stores = () => loadCode(() => import('./stores.js'));

const D2R = Math.PI / 180;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const approach = (cur, target, rate, dt) => cur + clamp(target - cur, -rate * dt, rate * dt);

// ---------------------------------------------------------------------------------------------------------------------
// Shared glow sprite texture (radial gradient)
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = uploadContext(c);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0.0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.12, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  grd.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

function makeGlow(color, size) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  s.renderOrder = 10;
  s.userData.baseSize = size;
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// Afterburner flame: layered additive cones + shock diamonds (custom shader with log-depth support).
const FLAME_VS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vPos;
  void main() {
    vUv = uv; vPos = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;
const FLAME_FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uTime; uniform float uAB; uniform float uLen; uniform vec3 uColA; uniform vec3 uColB; uniform float uGain;
  uniform float uDiamond; uniform float uSeed;
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vPos;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    #include <logdepthbuf_fragment>
    float t = clamp(vUv.y, 0.0, 1.0);                      // 0 at the nozzle (cylinder bottom), 1 at the tail
    float facing = abs(dot(normalize(vN), normalize(vV)));  // thick in the middle, thin at the silhouette
    float body = 0.25 + 0.75 * pow(facing, 1.3);
    float ang = abs(atan(vPos.x, vPos.y));                 // (from +pi to -pi the noise is another one: a seam along the underside)
    float n = noise(vec2(ang * 3.0 + uSeed, vPos.z * 2.2 - uTime * 18.0)) * 0.6 + noise(vec2(ang * 7.0, vPos.z * 5.0 - uTime * 31.0)) * 0.4;
    float fall = pow(1.0 - t, 0.85) * (0.65 + 0.7 * n);
    float d = 0.0;
    if (uDiamond > 0.0) { float k = fract(vPos.z / uDiamond + 0.15); d = pow(1.0 - abs(k * 2.0 - 1.0), 6.0) * smoothstep(0.95, 0.2, t); }
    vec3 col = mix(uColA, uColB, smoothstep(0.0, 0.8, t));
    float a = body * fall * uGain * uAB + d * uAB * 1.6;
    gl_FragColor = vec4(col * a, a);
  }`;

function flameMaterial(colA, colB, gain, diamond, seed) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uAB: { value: 0 }, uLen: { value: 1 }, uColA: { value: new THREE.Color(colA) }, uColB: { value: new THREE.Color(colB) },
      uGain: { value: gain }, uDiamond: { value: diamond }, uSeed: { value: seed },
    },
    vertexShader: FLAME_VS, fragmentShader: FLAME_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
  });
  m.forceSinglePass = true;   // (light that adds up: far wall or near wall first is the same)
  m.customProgramCacheKey = () => 'f16-flame';   // (the node path's port key, docs/perf/webgpu-port.md)
  return m;
}

function flameCone(r0, r1, len, mat) {
  // Open cone along +Z (aft), starting at z=0 (nozzle exit)
  const g = new THREE.CylinderGeometry(r1, r0, len, 40, 16, true);
  g.rotateX(Math.PI / 2);          // cylinder axis Y -> Z ; top (r1) goes to +Z
  g.translate(0, 0, len / 2);
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.renderOrder = 11;
  m.castShadow = false; m.receiveShadow = false;
  return m;
}

function diamondMesh(r, len, mat) {
  const pts = [];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const rr = r * Math.sin(Math.PI * t) ** 0.9;
    pts.push(new THREE.Vector2(Math.max(rr, 0.0001), (t - 0.5) * len));
  }
  const g = new THREE.LatheGeometry(pts, 24);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 12;
  m.frustumCulled = false;
  return m;
}

function createAfterburner() {
  const group = new THREE.Group();
  group.name = 'ab_flame';
  const outer = flameMaterial(0xff8a3a, 0xb03a10, 0.75, 0, 1.3);
  const mid = flameMaterial(0xffc070, 0xff6a20, 1.05, 0, 4.1);
  const core = flameMaterial(0xfff0d8, 0xffb070, 1.4, 0.58, 7.7);
  // shock diamonds: white at the nozzle, each one further out dimmer and more orange, so that the last ones sink into the
  // flame instead of flying behind it as separate dots (airshow-rig.js has the same table)
  const shocks = [[1.9, 0xfffae0, 0xffd090], [1.25, 0xffeec4, 0xffbc70], [0.75, 0xffd89a, 0xffa050], [0.42, 0xffbe74, 0xff8438], [0.22, 0xffa558, 0xff6c28]]
    .map(([gain, a, b]) => flameMaterial(a, b, gain, 0, 2.2));
  const layers = [
    { mesh: flameCone(0.42, 0.16, 1, outer), len: 4.4 },
    { mesh: flameCone(0.34, 0.08, 1, mid), len: 3.0 },
    { mesh: flameCone(0.25, 0.04, 1, core), len: 2.2 },
  ];
  for (const l of layers) group.add(l.mesh);
  const diamonds = [];
  for (let i = 0; i < 5; i++) {
    const d = diamondMesh(0.15 - i * 0.017, 0.42 - i * 0.03, shocks[i]);
    d.position.z = 0.36 + i * 0.55;
    group.add(d);
    diamonds.push(d);
  }
  // heat glow disc inside the nozzle (visible in dry thrust too)
  const glowMat = flameMaterial(0xff7a30, 0xff3a08, 1.0, 0, 9.9);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.40, 40), glowMat);
  glow.position.z = -0.35;
  glow.renderOrder = 10;
  group.add(glow);
  const mats = [outer, mid, core, ...shocks];
  return {
    group, layers, diamonds, mats, glow, glowMat,
    update(time, ab, n1, nozzleR) {
      const on = ab > 0.01;
      for (const l of layers) {
        l.mesh.visible = on;
        const L = l.len * (0.35 + 0.65 * ab) * (0.94 + 0.08 * Math.sin(time * 37.0 + l.len));
        l.mesh.scale.set(nozzleR / 0.44, nozzleR / 0.44, L);
      }
      for (let i = 0; i < diamonds.length; i++) {
        const d = diamonds[i];
        d.visible = on && ab > 0.15 + i * 0.12;
        const s = (0.8 + 0.25 * Math.sin(time * 53 + i * 1.7)) * (0.6 + 0.4 * ab);
        d.scale.set(s, s, 1);
      }
      for (const m of mats) { m.uniforms.uTime.value = time; m.uniforms.uAB.value = ab; }
      for (const m of shocks) m.uniforms.uAB.value = ab * (0.85 + 0.15 * Math.sin(time * 71));
      // glow: faint in dry thrust, bright with AB
      glowMat.uniforms.uTime.value = time;
      glowMat.uniforms.uAB.value = clamp(0.08 + 0.35 * n1 * n1 + 1.2 * ab, 0, 1.5);
      glow.visible = n1 > 0.05 || on;
      glow.scale.setScalar(nozzleR / 0.44);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Canopy glass: cheap premultiplied-alpha glass with a gold ITO reflection tint (avoids the transmission render pass,
// which would re-render the whole city every frame).
const GLASS = { outside: .26, inside: .035 };   // opacity (estimates, chosen by eye)
function canopyGlassMaterial(src) {
  const m = new THREE.MeshPhysicalMaterial({
    name: 'canopy_glass_rt',
    color: new THREE.Color(0.30, 0.215, 0.075),
    metalness: 0.0,
    roughness: 0.035,
    transparent: true,
    opacity: GLASS.outside,
    depthWrite: false,
    side: THREE.DoubleSide,
    specularColor: new THREE.Color(1.0, 0.80, 0.42),
    specularIntensity: 1.0,
    ior: 1.75,
    envMapIntensity: 1.6,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <opaque_fragment>', `
        vec3 spec = gl_FrontFacing ? totalSpecular : totalSpecular * 0.22;   // weaker reflections seen from inside
        gl_FragColor = vec4( totalDiffuse * diffuseColor.a + spec + totalEmissiveRadiance, diffuseColor.a );`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.premultipliedAlpha = true;
  m.customProgramCacheKey = () => 'f16-canopy-glass';
  if (src && src.envMap) m.envMap = src.envMap;
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------
/**
 * One InstancedMesh for sibling meshes that move one by one and share a material and a geometry up to a constant U
 * offset of their texture coordinates (the petals take strips i/14 of one texture): the offset becomes a per-instance
 * attribute added in the material's vertex shader (a GLSL patch: WebGL only; null on the node path, in previews or when
 * the meshes differ otherwise).
 */
function instancePetals(meshes) {
  if (!webglHost() || meshes.length < 2) return null;
  if (!meshes.every((m) => m.isMesh && !m.userData.placeholder && m.material === meshes[0].material && m.parent === meshes[0].parent && !Array.isArray(m.material))) return null;
  const g0 = meshes[0].geometry, mat = meshes[0].material;
  // (the patch offsets the colour map's coordinates only: any other UV-mapped texture would sample petal 0's strip)
  if (['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap', 'specularMap',
    'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'iridescenceMap',
    'iridescenceThicknessMap', 'anisotropyMap', 'transmissionMap', 'thicknessMap', 'specularIntensityMap', 'specularColorMap'].some((k) => mat[k])) return null;
  // (exporter round-off: the copies' positions differ by < 1 µm)
  const same = (a, b) => { if (!a || !b || a.count !== b.count || a.itemSize !== b.itemSize) return false; for (let i = 0; i < a.array.length; i++) if (Math.abs(a.array[i] - b.array[i]) > 1e-5) return false; return true; };
  const uOff = new Float32Array(meshes.length);
  for (const [k, m] of meshes.entries()) {
    const g = m.geometry;
    if (m.matrix.determinant() < 0) return null;   // (one mirrored copy: three flips its faces per object, not per instance)
    if (g === g0) continue;
    if (!same(g.index, g0.index) || Object.keys(g.attributes).length !== Object.keys(g0.attributes).length) return null;
    for (const a of Object.keys(g0.attributes)) if (a !== 'uv' && !same(g.attributes[a], g0.attributes[a])) return null;
    const u = g.attributes.uv, u0 = g0.attributes.uv;
    if (!u || !u0 || u.count !== u0.count) return null;
    const d = u.getX(0) - u0.getX(0);
    for (let i = 0; i < u.count; i++) if (u.getY(i) !== u0.getY(i) || Math.abs(u.getX(i) - u0.getX(i) - d) > 1e-6) return null;
    uOff[k] = d;
  }
  const geo = g0.clone();   // (petal 0's geometry stays as it was for its own mesh)
  geo.setAttribute('aUvOff', new THREE.InstancedBufferAttribute(uOff, 1));
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.vertexShader = 'attribute float aUvOff;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv += ( mapTransform * vec3( aUvOff, 0.0, 0.0 ) ).xy;
#endif`);
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey.call(mat) : ''}|uvoff`;
  mat.needsUpdate = true;
  const im = new THREE.InstancedMesh(geo, mat, meshes.length);
  im.name = `${meshes[0].parent.name || 'parts'}_instanced`;
  im.renderOrder = meshes[0].renderOrder;
  meshes[0].parent.add(im);
  for (const m of meshes) m.layers.disableAll();   // never drawn (view, shadow passes), still in the graph
  let last = null;
  const sync = (key) => {   // (key: the petals' pose; the same as last time: nothing to upload)
    if (key !== undefined && key === last) return;
    last = key;
    meshes.forEach((m, i) => { m.updateMatrix(); im.setMatrixAt(i, m.matrix); });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
  };
  sync();
  return { mesh: im, sync };
}

/** Its light at night (../night-skin.js). T.O. 1F-16CJ-1 fig. 1-60: white floodlights on both shoulders at the foot of the fin (FUSELAGE switch; others
 *  in the air keep their place by the lit fin, AFI 11-2F-16 vol. 3, 3.20.5), a white formation light on top and under the fuselage. The fin
 *  (measured in f16.glb): y 1.0 ... 3.3, z 1.9 ... 6.3. The floodlights' place and beam are estimates from the manual's drawing. */
export const NIGHT_SKIN = {
  type: 'f16', skin: /^skin(_plain|_lod)?$/, leave: /^(ck_|navlens|lamp_|hud|pl_|seeker)/,
  lamps: [{ at: [0.62, 0.62, 3.9], aim: [0, 2.9, 4.7], front: 2 }],
  look: { edge: 1.15 },                                      // (the black wings of the display team against the lights of a city)
  burner: { at: [0, 0, 7.2], power: 12, exit: [0, -0.02, 5.72, 0.44] },
  phone: 1.3,                                                // (on a small picture its wing tips were lost in the city's lights)
  form: [[0, 0.75, -0.4], [0, -0.96, -1.2]],
};

export function createRig(gltfScene) {
  const object = new THREE.Group();
  object.name = 'F16_rig';
  object.add(gltfScene);
  object.updateMatrixWorld(true);

  const byName = (n) => gltfScene.getObjectByName(n);
  const nodes = {};
  gltfScene.traverse((o) => { if (o.name) nodes[o.name] = o; });

  // animated node helper: remember the rest quaternion; set(angle) rotates about local +X
  const tmpQ = new THREE.Quaternion();
  const anim = (name) => {
    const n = nodes[name];
    if (!n) return null;
    return { node: n, rest: n.quaternion.clone(), restPos: n.position.clone(), data: n.userData || {}, cur: 0 };
  };
  const setRot = (a, angle) => { if (a) { a.node.quaternion.copy(a.rest).multiply(tmpQ.setFromAxisAngle(X_AXIS, angle)); a.cur = angle; } };

  const S = {
    flapR: anim('ctl_flaperon_R'), flapL: anim('ctl_flaperon_L'),
    lefR: anim('ctl_lef_R'), lefL: anim('ctl_lef_L'),
    stabR: anim('ctl_stabilator_R'), stabL: anim('ctl_stabilator_L'),
    rudder: anim('ctl_rudder'),
    sbRu: anim('speedbrake_R_upper'), sbRl: anim('speedbrake_R_lower'),
    sbLu: anim('speedbrake_L_upper'), sbLl: anim('speedbrake_L_lower'),
    canopy: anim('canopy'),
  };
  const legs = ['gear_nose', 'gear_main_L', 'gear_main_R'].map(anim).filter(Boolean);
  const links = gearLinks(nodes);           // folding braces and the nose strut, driven by the legs
  const twists = ['gear_nose_twist', 'gear_main_L_twist', 'gear_main_R_twist'].map(anim);
  const doors = [];
  for (const n of Object.keys(nodes)) if (n.startsWith('gear_door_')) doors.push(anim(n));
  const wheels = [
    { a: anim('wheel_nose'), r: 0.212 },
    { a: anim('wheel_main_L'), r: 0.325 },
    { a: anim('wheel_main_R'), r: 0.325 },
  ].filter((w) => w.a);
  const petals = [];
  for (const n of Object.keys(nodes)) if (n.startsWith('nozzle_petal_')) petals.push(anim(n));
  // hidden while nothing outside can see them (../stowed.js): the retracted legs, wheels and links behind the shut doors, the
  // wells and the inside of the doors (tools/assets/f16/gear.mjs: the doors close the whole opening)
  const bayGear = stowedParts(gltfScene, ['gear_nose', 'gear_main_L', 'gear_main_R', ...links.nodes.map((n) => n.name)]);
  const doorLining = stowedParts(gltfScene, ['bay_wells', 'lining_main_L', 'lining_main_R', 'lining_nose']);
  const brakeLining = stowedParts(gltfScene, ['trim_brake_L_upper', 'trim_brake_L_lower', 'trim_brake_R_upper', 'trim_brake_R_lower']);   // (shut speedbrakes)

  // ---- eye, contacts, bounds
  const wpos = (n) => { const o = nodes[n]; return o ? o.getWorldPosition(new THREE.Vector3()) : null; };
  const eye = { pilot: wpos('eye_pilot') || new THREE.Vector3(0, 0.92, -4.48) };
  const contacts = [
    { name: 'contact_nose', position: wpos('contact_nose') || new THREE.Vector3(0, -1.9, -3.48), kind: 'nose' },
    { name: 'contact_main_L', position: wpos('contact_main_L') || new THREE.Vector3(-1.18, -1.9, 0.51), kind: 'main' },
    { name: 'contact_main_R', position: wpos('contact_main_R') || new THREE.Vector3(1.18, -1.9, 0.51), kind: 'main' },
  ];
  const screens = {};
  const collectScreens = (root) => {
    const named = {};
    root.traverse((o) => { if (o.name) named[o.name] = o; if (o.isMesh && o.name.startsWith('screen_')) screens[o.name] = o; });
    // multi-primitive nodes: the screen mesh may be a child of the named node
    for (const n of Object.keys(named)) if (n.startsWith('screen_') && !screens[n]) {
      const m = named[n].isMesh ? named[n] : named[n].children.find((c) => c.isMesh);
      if (m) screens[n] = m;
    }
  };
  collectScreens(gltfScene);
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = box.getSize(new THREE.Vector3());
  const bounds = { length: size.z, span: size.x, height: size.y, radius: size.length() / 2 };

  // ---- materials: canopy glass replacement; lamp lens; formation lights
  const glassMeshes = [], glass = [];
  const navLensMats = [];
  let lensMat = null;
  const exteriorGlass = [];   // HUD rear plate: never casts shadows
  singlePassFlatGlass(gltfScene);
  gltfScene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m, i) => {
      if (!m) return;
      if (m.name === 'canopy_glass') {
        const g = canopyGlassMaterial(m);
        if (Array.isArray(o.material)) o.material[i] = g; else o.material = g;
        glassMeshes.push(o); glass.push(g);
        o.renderOrder = 5;
      }
      if (m.name === 'lamp_lens') { lensMat = m; m.emissive = new THREE.Color(1, 0.95, 0.85); m.emissiveIntensity = 0; }
      if (m.name.startsWith('navlens_')) {
        const c = m.name === 'navlens_red' ? [1, 0.06, 0.03] : m.name === 'navlens_green' ? [0.1, 1, 0.3] : [1, 1, 1];
        m.emissive = new THREE.Color(...c); m.emissiveIntensity = 0; navLensMats.push(m);
      }
      if (m.name === 'hud_glass') exteriorGlass.push(o);
    });
  });

  // ---- afterburner, heat glow
  const nozzle = nodes['nozzle_1'];
  const ab = createAfterburner();
  if (nozzle) nozzle.add(ab.group); else object.add(ab.group);

  // ---- lights
  const lightNodes = {};
  const addGlow = (nodeName, color, size) => {
    const n = nodes[nodeName];
    if (!n) return null;
    const s = makeGlow(color, size);
    n.add(s);
    lightNodes[nodeName] = s;
    return s;
  };
  const navL = addGlow('light_nav_L', 0xff2a1a, 0.42);
  const navR = addGlow('light_nav_R', 0x38ffc4, 0.42);      // (night photographs: a green that leans to cyan)
  const tail = addGlow('light_tail', 0xffffff, 0.36);
  const strobe = addGlow('light_strobe_top', 0xffffff, 1.6);
  // the wing tips: where the launcher's rail meets the leading edge (measured in f16.glb), on top of it, so that it is seen from outside too
  const tips = nodes.light_nav_L ? [[-4.70, 0xff2a1a], [4.70, 0x38ffc4]].map(([x, color]) => { const s = makeGlow(color, 0.38); s.position.set(x, 0.10, 1.0); nodes.light_nav_L.parent.add(s); return s; }) : [];
  const landGlow = addGlow('light_landing', 0xfff4e0, 0.45);
  const taxiGlow = addGlow('light_taxi', 0xfff4e0, 0.35);
  const spot = new THREE.SpotLight(0xfff2dd, 0, 700, 13 * D2R, 0.45, 1.6);
  spot.castShadow = false;
  const landNode = nodes.light_landing || nodes.light_taxi || object;
  const taxiOffset = new THREE.Vector3(), beamAim = new THREE.Vector3(0, -1.65, -30);
  spot.position.set(0, 0, 0);
  landNode.add(spot, spot.target);

  // ---- state
  const st = { gear: 1, t: 0, view: 'exterior', nozzleOpen: 0.5, lef: 0 };

  const speedbrakes = [S.sbRu, S.sbRl, S.sbLu, S.sbLl];   // (one array, not one per frame)
  function update(dt, v) {
    dt = Math.min(dt || 0, 0.1);
    st.t += dt;
    const t = v.time ?? st.t;
    // --- flight controls
    const ail = clamp(v.aileron ?? 0, -1, 1);
    const ele = clamp(v.elevator ?? 0, -1, 1);
    const rud = clamp(v.rudder ?? 0, -1, 1);
    const flaps = clamp(v.flaps ?? 0, 0, 1);
    // flaperons: + angle = TE down. Right TE up on right roll.
    setRot(S.flapR, clamp(flaps * 20 - ail * 21.5, -23, 23) * D2R);
    setRot(S.flapL, clamp(flaps * 20 + ail * 21.5, -23, 23) * D2R);
    // stabilators: nose-up -> TE up (negative); differential for roll
    setRot(S.stabR, clamp(-ele * 25 - ail * 5, -25, 25) * D2R);
    setRot(S.stabL, clamp(-ele * 25 + ail * 5, -25, 25) * D2R);
    // rudder: yaw right -> TE right (positive about the up-pointing hinge)
    setRot(S.rudder, rud * 30 * D2R);
    // leading-edge flaps: scheduled droop (slats if provided, else AoA / gear schedule)
    // the fixed-wing model provides the F-16 LEF schedule in v.slats (0..1 of 25 deg); fallback: AoA (rad) schedule
    const aoaDeg = (v.aoa ?? 0) * (180 / Math.PI);
    const lefTarget = typeof v.slats === 'number' ? clamp(v.slats, 0, 1) : clamp((1.38 * aoaDeg + 1.45) / 25, 0, 1);
    st.lef = approach(st.lef, lefTarget, 1.5, dt);
    setRot(S.lefR, -st.lef * 25 * D2R);
    setRot(S.lefL, -st.lef * 25 * D2R);
    // speedbrakes
    const sb = clamp(v.speedbrake ?? 0, 0, 1) * ((v.gear ?? 0) > 0.5 ? 43 / 58 : 1);
    brakeLining.set(sb <= 0);
    for (const a of speedbrakes) if (a) setRot(a, sb * (a.data.open_angle ?? 1));
    // canopy
    if (S.canopy) setRot(S.canopy, clamp(v.canopy ?? 0, 0, 1) * (S.canopy.data.open_angle ?? 0.66));

    // --- landing gear sequence: doors open (0..0.2) -> legs swing (0.15..0.85); the doors stay open while the gear is down
    const g = clamp(v.gear ?? 1, 0, 1);
    const retract = 1 - smooth(0.15, 0.85, g);
    for (const a of legs) setRot(a, (a.data.retract_angle ?? 0) * retract);
    links.update();
    const comp = v.gearCompression || null;
    const steer = clamp(v.steer ?? 0, -1.3, 1.3) * (1 - retract);      // nose-wheel angle (rad, + = right)
    for (let i = 0; i < twists.length; i++) {
      const a = twists[i];
      if (!a) continue;
      // retraction twist (wheel lies flat when stowed) + nose-wheel steering about the strut axis (local +X = down)
      setRot(a, (a.data.twist_angle ?? 0) * smooth(0.0, 0.7, retract) + (i === 0 ? steer : 0));
      // oleo: gearCompression 0 = fully extended, 0.35 = static (modelled pose), 1 = bottomed
      const c = comp && comp[i] != null ? clamp(comp[i], 0, 1) : 0.35;
      const travel = i === 0 ? 0.20 : 0.24;
      a.node.position.copy(a.restPos);
      a.node.position.addScaledVector(tmpV.set(1, 0, 0).applyQuaternion(a.rest), (0.35 - c) * travel * (1 - retract));
    }
    const doorOpen = smooth(0.0, 0.2, g);
    for (const a of doors) {
      if (!a) continue;
      const seq = a.data.sequence || 'cycle';
      const k = seq === 'leg' ? 1 - retract : doorOpen;
      setRot(a, (a.data.open_angle ?? 0) * clamp(k, 0, 1));
    }
    bayGear.set(g <= 0);              // back on the first frame of an extension (the doors start to open at g > 0)
    doorLining.set(doorOpen <= 0);
    // wheels
    const ws = v.wheelSpeed ?? 0;
    for (const w of wheels) {
      w.a.cur -= (ws / w.r) * dt;
      w.a.node.quaternion.copy(w.a.rest).multiply(tmpQ.setFromAxisAngle(X_AXIS, w.a.cur));
    }

    // --- engine: nozzle area + afterburner + heat glow
    const e = (v.engines && v.engines[0]) || { n1: 0.3, throttle: 0.3, afterburner: 0 };
    const abv = clamp(e.afterburner ?? 0, 0, 1);
    const n1 = clamp(e.n1 ?? e.throttle ?? 0, 0, 1);
    // nozzle area 0 (closed, MIL) .. 1 (full open, max AB); idle is open. Physics provides engines[i].nozzle.
    const nozTarget = typeof e.nozzle === 'number' ? clamp(e.nozzle, 0, 1)
      : (abv > 0.01 ? 0.3 + 0.7 * abv : clamp(0.85 - n1, 0, 1) * 0.85);
    st.nozzleOpen = approach(st.nozzleOpen, nozTarget, 1.2, dt);
    for (const a of petals) setRot(a, (a.data.open_angle ?? 0.13) * st.nozzleOpen);
    if (petalSet) petalSet.sync(st.nozzleOpen);
    const nozR = 0.44 + 0.09 * st.nozzleOpen;
    ab.update(t, abv, n1, nozR);

    // --- lights
    const L = v.lights || {};
    const nav = !!L.nav && !st.navDark;
    if (navL) navL.visible = navR.visible = tail.visible = nav;
    for (const s of tips) s.visible = nav;
    if (strobe) {
      const ph = (t % 1.2);
      const on = !!L.strobe && (ph < 0.05 || (ph > 0.12 && ph < 0.17));
      strobe.visible = on;
    }
    const gearDown = g > 0.95;
    const landOn = !!L.landing && gearDown;
    const taxiOn = !!L.taxi && gearDown;
    spot.intensity = landOn ? 900 : taxiOn ? 300 : 0;
    if (landOn || taxiOn) {
      if (landOn) spot.position.set(0, 0, 0);
      else spot.position.copy(taxiOffset);
      spot.target.position.copy(spot.position).add(beamAim);
    }
    if (landGlow) landGlow.visible = landOn;
    if (taxiGlow) taxiGlow.visible = taxiOn || landOn;
    if (lensMat) lensMat.emissiveIntensity = landOn || taxiOn ? 6 : 0;
    for (const m of navLensMats) m.emissiveIntensity = nav ? 3 : 0;
    if (st.night) {      // (the floodlights and the white formation lights have a switch of their own: a signal flashes the position lights alone)
      st.night(!!L.nav, abv, dt, n1);
      for (const s of st.form) s.visible = !!L.nav;
    }

    if (living && st.view === 'cockpit') living.update(dt, v);

    // shadows: glass & effects must never cast (the host enables castShadow on every mesh after createRig)
    for (const m of glassMeshes) if (m.castShadow) m.castShadow = false;
    for (const m of exteriorGlass) if (m.castShadow) m.castShadow = false;
  }
  const tmpV = new THREE.Vector3();

  // ---- detailed cockpit (second GLB, root node 'interior', same frame as the exterior) + light stand-in
  let interior = nodes.interior || null;            // wave-5 GLBs carried the interior inside the exterior file
  const interiorLite = nodes.interior_lite || null;
  let cockpitReady = !!interior && !interiorLite, living = null;   // (living: the moving controls and the pilot's hands)
  function applyView() {
    const cockpit = st.view === 'cockpit';
    if (nodes.interior_lod) nodes.interior_lod.visible = false;
    const detailed = cockpit && cockpitReady && !!interior;
    // the pilot's head and torso would enclose the camera: hide them in the cockpit view. The detailed cockpit has its own
    // hands and legs (cockpit.js), so the whole figure goes; until it is there the knees stay in sight
    if (nodes.pilot_helmet) nodes.pilot_helmet.visible = !cockpit;
    if (nodes.pilot) nodes.pilot.visible = !(detailed && living);
    if (interior) interior.visible = detailed;
    if (interiorLite) interiorLite.visible = !detailed;
    // the gold is a reflection for those outside; through it the pilot sees the colours of the world almost unchanged
    for (const g of glass) { g.opacity = cockpit ? GLASS.inside : GLASS.outside; g.specularIntensity = cockpit ? .3 : 1; }
  }
  function setView(view) {
    if (view === st.view) return;
    st.view = view;
    applyView();
  }
  /** The host's cabin light (app/main.js): daylight through the canopy, at night the blue-green flood light of the instruments. */
  const DAY = new THREE.Color(0xfff0dc), NIGHT = new THREE.Color(0x8fd0d2);
  function illuminateCockpit(light, night) {
    const inside = st.view === 'cockpit', t = clamp(night || 0, 0, 1);
    light.intensity = inside ? 2.5 - 1.2 * t : 0;
    if (inside) light.color.copy(DAY).lerp(NIGHT, t);
  }
  function attachCockpit(cockpitScene) {
    if (!cockpitScene) return;
    const root = cockpitScene.getObjectByName('interior') || cockpitScene;
    if (interior && interior !== root && interior.parent) interior.parent.remove(interior);
    // the cockpit GLB is exported in the exterior's frame (origin = CG): no offset, just parent it next to the exterior
    gltfScene.add(cockpitScene);
    cockpitScene.updateMatrixWorld(true);
    singlePassFlatGlass(cockpitScene);
    interior = root;
    collectScreens(cockpitScene);
    cockpitScene.traverse((o) => {
      if (o.name && !nodes[o.name]) nodes[o.name] = o;
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) if (m && m.name === 'hud_glass') exteriorGlass.push(o);
    });
    living = livingCockpit(root, spec.abDetent ?? 0.9);
    cockpitReady = true;
    rig.cockpitReady = true;
    applyView();
  }

  // nozzle petals: 14 copies of one geometry, each turned by its own node: drawn as ONE InstancedMesh (its instance i =
  // petal i's node matrix, written after the petals move) instead of 14 meshes (14 view + 28 shadow draws). The petal
  // meshes stay in the graph (names, nodes) but are never drawn (layers cleared, as ../merge-static.js); ?acmerge=0 keeps
  // them (A/B). Exact: the same geometry, material and matrices.
  const mergeOff = typeof location !== 'undefined' && new URLSearchParams(location.search).get('acmerge') === '0';
  const petalSet = mergeOff ? null : instancePetals(petals.map((a) => a.node));
  if (!petalSet && !mergeOff && webglHost() && petals.length > 1 && petals[0].node.isMesh && !petals[0].node.userData.placeholder) console.warn('[f16] nozzle petals not instanced (geometry / UVs / material differ): 14 draws each pass');

  // shadow casters: 82 meshes, each one draw per cascade (164 of a desktop's ~550 calls per frame). Each rigid group (the
  // airframe, every moving node's own parts, every part the rig shows and hides) casts through one shadow-only proxy
  // (../../core/shadow-proxy.js); ?acshadow=0 keeps every mesh casting (A/B). Built by the host once it has set the
  // meshes' shadow flags (src/app/main.js setupShadows → rig.shadowProxies(); once, none while shadows are off)
  let shadowProxies = null;
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('acshadow') !== '0') shadowProxies = () => {
    const moving = new Set([...Object.values(S), ...legs, ...twists, ...doors, ...wheels.map((w) => w.a), ...petals].filter(Boolean).map((a) => a.node).concat(links.nodes));
    // (a group stands down while one of its meshes is hidden: the wells hang on the airframe itself and would take its proxy
    // away for the whole flight with the gear up, the missiles' bands under every paint that hides them, SoloTürk's first of all,
    // the missiles themselves in a commemorative flight;
    // stowed legs and linings hang on moving nodes and need no group of their own)
    const toggles = new Set([nodes.pilot, nodes.pilot_helmet, interior, interiorLite, nodes.interior_lod,
      nodes.bay_wells, nodes.static_band_yellow, nodes.static_band_brown, ...[nodes.static_missile, nodes.static_seeker_dome].filter((n) => n && !n.visible)].filter(Boolean));   // (interior: the live one, the cockpit's own once attached)
    const made = rigidShadowProxies(gltfScene, { moving, toggles });
    if (made.length) shadowProxies = null;
    return made;
  };

  // initial pose: gear down, everything neutral
  update(0, { gear: 1, engines: [{ n1: 0, afterburner: 0 }], lights: {} });
  // Both lamps ride the right nose door. Its open pose inverts local Y.
  // Express the downward aircraft-space aim in this socket once, and
  // keep the lower taxi lens on the same light budget.
  beamAim.applyQuaternion(landNode.getWorldQuaternion(tmpQ).invert());
  if (nodes.light_taxi) landNode.worldToLocal(nodes.light_taxi.getWorldPosition(taxiOffset));
  spot.target.position.copy(beamAim);
  applyView();

  const rig = { object, eye, contacts, screens, bounds, update, setView, attachCockpit, illuminateCockpit, cockpitReady, nodes, stowed: [bayGear, doorLining, brakeLining],
    /** The pilot switches the navigation lights by hand, as a signal (src/missions/systems/air/): on = dark for now. */
    darkNav(on) { st.navDark = !!on; },
    /** A night page (../night-skin.js): the air's light, its own floodlights at the fin, the afterburner. Once, after the livery. */
    nightLamps() {
      if (!webglHost()) return;
      st.night = nightSkin(object, NIGHT_SKIN, [navL, navR, tail, ...tips]);
      st.form = NIGHT_SKIN.form.map((at) => { const s = makeGlow(0xfff6ea, 0.34); s.position.set(...at); object.add(s); return s; });
    },
    shadowProxies: () => (shadowProxies ? shadowProxies() : []) };   // (stowed: test hook)
  return rig;
}

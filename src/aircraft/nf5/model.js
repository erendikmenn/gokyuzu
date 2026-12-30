// Canadair NF-5A 2000 — model definition + runtime rig (aircraft agent nf5).
// The GLBs are produced by blender/aircraft/nf5/make_all.sh. Node conventions (CONTRACTS-SF.md §5.1): every animated
// node has its origin on the hinge and its local +X along the rotation axis; rotation angles are applied on top of the
// rest quaternion. Positive rotation about local +X moves a trailing edge DOWN (hinge axes point to the right); the
// rudder's axis points UP, so a positive angle moves its trailing edge to the RIGHT.
// The default paint is fictional and unmarked; display liveries come from the asset build's index (liveriesUrl).
import * as THREE from 'three';
import { bindArms } from '../cockpit-arms.js';
import { batchParts, movingParts } from '../cockpit-parts.js';
import { cabinLight, nightCockpit } from '../cockpit-night.js';
import { NIGHT } from './night.js';
import { singlePassFlatGlass } from '../glass.js';
import { stowedParts } from '../stowed.js';
import { nightSkin } from '../night-skin.js';
import { webglHost } from '../../core/shadow-proxy.js';
import { panel, standbyCompass } from './instruments.js';
import { uploadContext } from '../../core/canvas-upload.js';

// URLs are resolved relative to this module so that pages outside the repo root (dev/*.html) load the same files.
const ROOT = new URL('../../../', import.meta.url).href;
export const model = {
  url: ROOT + 'assets/aircraft/nf5/nf5.glb',
  // single LOD (like the F-16 / F-22): src/app/aircraft-lod.js grafts it onto a skeleton of the full GLB
  lodUrl: ROOT + 'assets/aircraft/nf5/nf5_lod.glb',
  // Detailed cockpit in the exterior frame. attachCockpit adds both display surfaces.
  cockpitUrl: ROOT + 'assets/aircraft/nf5/nf5_cockpit.glb',
  displays: { screen_hud: 'nf5.hud', screen_instruments: 'nf5.instruments' },
  thumbnail: ROOT + 'renders/aircraft/nf5/thumb.jpg',
  // display liveries (src/aircraft/livery.js): an index the asset build writes when local brand liveries exist
  // (blender/aircraft/nf5/textures.py --livery <id>); absent → the standard paint only
  liveriesUrl: ROOT + 'assets/aircraft/nf5/liveries.json',
  // display smoke (src/app/smoke.js) when the livery brings none: oil sprayed into the exhaust, so the trails leave
  // the two nozzles (nodes smoke_L / smoke_R, 0.12 m aft of the exits); a livery's own smoke spec wins
  smoke: { colors: ['white', 'red'], points: [[-0.28, 0.165, 6.03], [0.28, 0.165, 6.03]] },
};

const D2R = Math.PI / 180;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const approach = (cur, target, rate, dt) => cur + clamp(target - cur, -rate * dt, rate * dt);

// Invisible until bindDisplays has a texture. A stand-in hands the same cockpit and screens to the full rig.
const unboundScreen = new THREE.MeshBasicMaterial({ visible: false, transparent: true });

function hudSurface(glass) {
  const geo = glass.geometry.clone();
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const pos = geo.attributes.position, uv = [];
  for (let i = 0; i < pos.count; i++) {
    uv.push((pos.getX(i) - min.x) / (max.x - min.x), (pos.getY(i) - min.y) / (max.y - min.y));
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geo, unboundScreen);
  mesh.name = 'screen_hud';
  mesh.position.z = 0.0004;  // toward the pilot, on the glass
  mesh.renderOrder = 2;
  glass.add(mesh);
  return mesh;
}

// The standby compass plate stands 10 mm proud of the panel (cockpit.py panel(): plate front 0.010), in front of the
// 6 mm instrument plane: its live card is a second quad in the same mesh (one draw), on the plate face, mapped onto
// the strip the canvas draws (src/avionics/nf5.js standbyCompass).
function compassFace(tilt, h) {
  const c = standbyCompass;
  const q = new THREE.PlaneGeometry(c.width / 1000, c.depth / (1000 * Math.cos(tilt)));
  q.translate((c.x - (panel.left + panel.width / 2)) / 1000, (c.height / 1000 - h) / Math.cos(tilt), 0.0105 - 0.006);
  const uv = q.attributes.uv, cx = (c.x - panel.left) / panel.width, cy = 1 - (panel.top - c.height) / panel.height;
  const hu = c.width / 2 / panel.width, hv = c.depth / 2 / panel.height;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, cx + (uv.getX(i) * 2 - 1) * hu, cy + (uv.getY(i) * 2 - 1) * hv);
  return q;
}
function mergePlanes(list) {
  const pos = [], nor = [], uvs = [], idx = [];
  for (const gq of list) {
    const base = pos.length / 3;
    pos.push(...gq.attributes.position.array); nor.push(...gq.attributes.normal.array); uvs.push(...gq.attributes.uv.array);
    for (const k of gq.index.array) idx.push(base + k);
    gq.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(idx);
  return out;
}

function instrumentSurface(root) {
  // cockpit.py panel_s: nine degrees forward at the top. Place the canvas between the
  // fixed metal pointers (up to 5.55 mm proud) and the domed glass (from 6.4 mm).
  const tilt = 9 * D2R, h = (panel.top - panel.height / 2) / 1000;
  const geo = mergePlanes([
    new THREE.PlaneGeometry(panel.width / 1000, panel.height / (1000 * Math.cos(tilt))),
    compassFace(tilt, h),
  ]);
  const mesh = new THREE.Mesh(geo, unboundScreen);
  mesh.name = 'screen_instruments';
  mesh.rotation.x = -tilt;
  // the cockpit stands 6 cm aft of and 4.5 cm below the frame its panel is drawn in (geom.py CK_DS, CK_DZ); CG at 8.40
  mesh.position.set((panel.left + panel.width / 2) / 1000, h - 1.35 - 0.045, 4.966 - (h - 2) * Math.tan(tilt) + 0.06 - 8.4 + 0.006);
  root.add(mesh);
  return mesh;
}

const gearBatches = new WeakMap();                      // the loaded model → its landing gear, one draw per material

// The controls the pilot moves, the forearms that follow and all of it in one draw per material. Kept per cockpit: the
// stand-in rig hands its cockpit on to the full one.
const cabins = new WeakMap();
const CONTROLS = ['stick', 'throttle', 'pedal_L', 'pedal_R', 'gear', 'canopy'];   // canopy: the inner side of its frame
function bindControls(root) {
  const out = {};
  for (const name of CONTROLS) {
    const node = root.getObjectByName('cockpit_' + name);
    out[name] = node ? { node, rest: node.quaternion.clone(), cur: 0 } : null;
  }
  out.arms = bindArms(root);
  out.parts = batchParts(root, movingParts(root, CONTROLS.map((n) => 'cockpit_' + n)));
  return out;
}

// Control-surface travel, degrees. Published: flap 20, leading-edge flap 23 at the root [K2]; rudder 30, aileron 35 up and
// 25 down on the F-5E [K3], here the mean both ways. Stabiliser: 20 trailing edge up [K21]; the 15 down is an estimate (5 to
// 10 published, [K21][K23]; the F-5E has 5.5 [K3]). docs/aircraft/nf5-veri.md §5
const MAX = { aileron: 30, flap: 20, stab: 20, stabUp: 15, rudder: 30, lef: 23 };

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
// Afterburner flame: the F-16's layered additive cones + shock diamonds (same shader, so the same program / port key
// 'f16-flame', docs/perf/webgpu-port.md), built at the F-16's size and scaled down to the J85's nozzle as a whole.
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
  m.customProgramCacheKey = () => 'f16-flame';
  return m;
}

function flameCone(r0, r1, len, mat) {
  // Open cone along +Z (aft), starting at z=0 (nozzle exit)
  const g = new THREE.CylinderGeometry(r1, r0, len, 32, 12, true);
  g.rotateX(Math.PI / 2);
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
  const g = new THREE.LatheGeometry(pts, 20);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 12;
  m.frustumCulled = false;
  return m;
}

// J85 nozzle exit radius ≈ 0.23 m against the F-16's 0.44: the whole flame group is scaled by this
const FLAME_SCALE = 0.55;

function createAfterburner(seed) {
  const group = new THREE.Group();
  group.name = 'ab_flame';
  group.scale.setScalar(FLAME_SCALE);
  const outer = flameMaterial(0xff8a3a, 0xb03a10, 0.75, 0, 1.3 + seed);
  const mid = flameMaterial(0xffc070, 0xff6a20, 1.05, 0, 4.1 + seed);
  const core = flameMaterial(0xfff0d8, 0xffb070, 1.4, 0.58, 7.7 + seed);
  const diamond = flameMaterial(0xfffae0, 0xffd090, 2.2, 0, 2.2 + seed);
  const layers = [
    { mesh: flameCone(0.42, 0.16, 1, outer), len: 4.0 },
    { mesh: flameCone(0.34, 0.08, 1, mid), len: 2.8 },
    { mesh: flameCone(0.25, 0.04, 1, core), len: 2.0 },
  ];
  for (const l of layers) group.add(l.mesh);
  const diamonds = [];
  for (let i = 0; i < 4; i++) {
    const d = diamondMesh(0.15 - i * 0.02, 0.42 - i * 0.04, diamond);
    d.position.z = 0.36 + i * 0.55;
    group.add(d);
    diamonds.push(d);
  }
  // heat glow disc inside the nozzle (visible in dry thrust too)
  const glowMat = flameMaterial(0xff7a30, 0xff3a08, 1.0, 0, 9.9 + seed);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.40, 32), glowMat);
  glow.position.z = -0.35;
  glow.renderOrder = 10;
  group.add(glow);
  const mats = [outer, mid, core, diamond];
  return {
    group,
    update(time, ab, n1) {
      const on = ab > 0.01;
      for (const l of layers) {
        l.mesh.visible = on;
        l.mesh.scale.set(1, 1, l.len * (0.35 + 0.65 * ab) * (0.94 + 0.08 * Math.sin(time * 37.0 + l.len + seed)));
      }
      for (let i = 0; i < diamonds.length; i++) {
        const d = diamonds[i];
        d.visible = on && ab > 0.15 + i * 0.15;
        const s = (0.8 + 0.25 * Math.sin(time * 53 + i * 1.7 + seed)) * (0.6 + 0.4 * ab);
        d.scale.set(s, s, 1);
      }
      for (const m of mats) { m.uniforms.uTime.value = time; m.uniforms.uAB.value = ab; }
      diamond.uniforms.uAB.value = ab * (0.85 + 0.15 * Math.sin(time * 71 + seed));
      glowMat.uniforms.uTime.value = time;
      glowMat.uniforms.uAB.value = clamp(0.08 + 0.35 * n1 * n1 + 1.2 * ab, 0, 1.5);
      glow.visible = n1 > 0.05 || on;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Canopy glass: the F-16's cheap premultiplied-alpha glass (same shader → same program / port key), without the gold
// ITO tint: the F-5's canopy is clear.
function canopyGlassMaterial(src) {
  const m = new THREE.MeshPhysicalMaterial({
    name: 'canopy_glass_rt',
    color: new THREE.Color(0.16, 0.18, 0.20),
    metalness: 0.0,
    roughness: 0.035,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
    specularColor: new THREE.Color(1.0, 1.0, 1.0),
    specularIntensity: 1.0,
    ior: 1.6,
    envMapIntensity: 1.4,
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

/** At night (../night-skin.js). T.O. 1F-5E-1, section I: "Each auxiliary position light has an inboard white segment which illuminates the aft
 *  fuselage and vertical stabilizer for night formation flying." That the NF-5A has it too, and how bright it is, is an estimate. */
export const NIGHT_SKIN = {
  type: 'nf5', skin: /^skin/, leave: /^(navlens|lamp_|strobe_|canopy|interior|seat|pilot_|ck_|gauge_|hud_|crew)/,
  lamps: [{ at: [3.3, 0, 1.85], aim: [.05, 1.3, 3.9], power: 1.2, floor: -.3, front: 1.2, soft: 1.8 }],
  look: { paint: 1, edge: .6 },                                       // (white all over: held back a little)
  burner: { at: [.28, .165, 6.9], reach: 4, power: 5, exit: [.28, .165, 5.86, .21] },
};

// ---------------------------------------------------------------------------------------------------------------------
export function createRig(gltfScene) {
  const object = new THREE.Group();
  object.name = 'NF5_rig';
  object.add(gltfScene);
  object.updateMatrixWorld(true);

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
    ailR: anim('ctl_aileron_R'), ailL: anim('ctl_aileron_L'),
    flapR: anim('ctl_flap_R'), flapL: anim('ctl_flap_L'),
    lefR: anim('ctl_lef_R'), lefL: anim('ctl_lef_L'),
    stabR: anim('ctl_stabilator_R'), stabL: anim('ctl_stabilator_L'),
    rudder: anim('ctl_rudder'),
    sbR: anim('ctl_speedbrake_R'), sbL: anim('ctl_speedbrake_L'),
    canopy: anim('canopy'),
    louvre: anim('ctl_louvre'),
  };
  const legs = ['gear_nose', 'gear_main_L', 'gear_main_R', 'gear_brace_L', 'gear_brace_R'].map(anim).filter(Boolean);
  // sliding part of each strut (local +X down it), its torque link (../../../blender/aircraft/nf5/exterior_detail.py
  // LINKS: gap between the pivots, reach of the knee behind them) and how far the strut can still close from the pose at rest
  const struts = [['gear_nose_slide', 'gear_link_nose', 0.07], ['gear_main_slide_L', 'gear_link_L', 0.11], ['gear_main_slide_R', 'gear_link_R', 0.11]]
    .map(([slide, link, close]) => ({ slide: anim(slide), link: anim(link), close, hang: 0, x: new THREE.Vector3() }));
  for (const s of struts) if (s.slide) s.x.set(1, 0, 0).applyQuaternion(s.slide.rest);
  const doors = [];
  for (const n of Object.keys(nodes)) if (n.startsWith('gear_door_')) doors.push(anim(n));
  const wheels = [
    { a: anim('wheel_nose'), r: 0.229 },
    { a: anim('wheel_main_L'), r: 0.279 },
    { a: anim('wheel_main_R'), r: 0.279 },
  ].filter((w) => w.a);
  // hidden while nothing outside can see them (../stowed.js): the retracted legs and wheels behind the shut doors
  const bayGear = stowedParts(gltfScene, ['gear_nose', 'gear_main_L', 'gear_main_R', 'gear_brace_L', 'gear_brace_R']);

  // ---- eye, contacts, bounds
  const wpos = (n) => { const o = nodes[n]; return o ? o.getWorldPosition(new THREE.Vector3()) : null; };
  const eye = { pilot: wpos('eye_pilot') || new THREE.Vector3(0, 0.905, -2.62) };
  const contacts = [
    { name: 'contact_nose', position: wpos('contact_nose') || new THREE.Vector3(0, -1.35, -4.0), kind: 'nose' },
    { name: 'contact_main_L', position: wpos('contact_main_L') || new THREE.Vector3(-1.684, -1.35, 0.686), kind: 'main' },
    { name: 'contact_main_R', position: wpos('contact_main_R') || new THREE.Vector3(1.684, -1.35, 0.686), kind: 'main' },
  ];
  const screens = {};
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = box.getSize(new THREE.Vector3());
  const bounds = { length: size.z, span: size.x, height: size.y, radius: size.length() / 2 };

  // legs, struts, torque links, braces and wheels: 28 small meshes in one draw per material. (Not for the loading stand-in,
  // whose meshes are placeholders; a model from the loader's cache comes back with the batches it was given.)
  let gearBatch = gearBatches.get(gltfScene);
  if (gearBatch === undefined) {
    const real = !Object.values(nodes).some((o) => o.userData.placeholder);
    gearBatches.set(gltfScene, gearBatch = real ? batchParts(gltfScene, legs.map((a) => a.node)) : null);
  }
  if (gearBatch) bayGear.meshes.push(...gearBatch.meshes);

  // ---- materials: canopy glass replacement; landing / taxi lamp lenses; nav lenses
  const glassMeshes = [], panes = [];
  const navLensMats = [];
  let lensMat = null;
  singlePassFlatGlass(gltfScene);
  gltfScene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m, i) => {
      if (!m) return;
      if (m.name === 'canopy_glass') {
        const g = canopyGlassMaterial(m);
        if (Array.isArray(o.material)) o.material[i] = g; else o.material = g;
        glassMeshes.push(o); panes.push(o);
        o.renderOrder = 5;
      }
      if (m.name === 'lamp_lens') { lensMat = m; m.emissive = new THREE.Color(1, 0.95, 0.85); m.emissiveIntensity = 0; }
      if (m.name.startsWith('navlens_')) {
        const c = m.name === 'navlens_red' ? [1, 0.06, 0.03] : m.name === 'navlens_green' ? [0.1, 1, 0.3] : [1, 1, 1];
        m.emissive = new THREE.Color(...c); m.emissiveIntensity = 0; navLensMats.push(m);
      }
    });
  });

  // ---- twin J85 afterburners (nozzle_1 left, nozzle_2 right)
  const burners = ['nozzle_1', 'nozzle_2'].map((n, i) => {
    const ab = createAfterburner(i * 3.7);
    (nodes[n] || object).add(ab.group);
    return ab;
  });

  // ---- lights
  const addGlow = (nodeName, color, size) => {
    const n = nodes[nodeName];
    if (!n) return null;
    const s = makeGlow(color, size);
    n.add(s);
    return s;
  };
  let dark = null;
  const navL = addGlow('light_nav_L', 0xff2a1a, 0.40);
  const navR = addGlow('light_nav_R', 0x2aff5a, 0.40);
  const tail = addGlow('light_tail', 0xffffff, 0.34);
  // the red anti-collision light has a lens on each side of the fin tip
  const beacons = ['light_strobe_L', 'light_strobe_R'].map((n) => addGlow(n, 0xff3020, 1.1)).filter(Boolean);
  // the clear noses of the tip tanks carry a light each, lit with the landing lamps
  const displayGlows = ['light_display_L', 'light_display_R'].map((n) => addGlow(n, 0xfff4e0, 0.55)).filter(Boolean);
  const landGlows = ['light_landing_L', 'light_landing_R'].map((n) => addGlow(n, 0xfff4e0, 0.42)).filter(Boolean);
  const taxiGlow = addGlow('light_taxi', 0xfff4e0, 0.32);
  // one spot light for both landing lamps (a light per lamp would add a light to every lit shader)
  const spot = new THREE.SpotLight(0xfff2dd, 0, 600, 14 * D2R, 0.45, 1.6);
  spot.castShadow = false;
  const spotNode = nodes['light_taxi'] || object;     // (on the nose leg: retracts with it)
  // Three starts spots at local y=1. Seat this one at the lens and
  // preserve the original downward aim (1.6 m over 30 m).
  spot.position.set(0, 0, 0);
  spotNode.add(spot);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, -1.6, -30);
  spotNode.add(spotTarget);
  spot.target = spotTarget;

  // ---- state
  const st = { t: 0, dt: 0, view: 'exterior', lef: 0, louvre: 1, louvreOpen: 1, gear: null, gearUp: false };

  function update(dt, v) {
    dt = Math.min(dt || 0, 0.1);
    st.t += dt;
    st.dt = dt;
    const t = v.time ?? st.t;
    // --- flight controls
    const ail = clamp(v.aileron ?? 0, -1, 1);
    const ele = clamp(v.elevator ?? 0, -1, 1);
    const rud = clamp(v.rudder ?? 0, -1, 1);
    const flaps = clamp(v.flaps ?? 0, 0, 1);
    // ailerons: + angle = TE down; right roll → right TE up
    setRot(S.ailR, -ail * MAX.aileron * D2R);
    setRot(S.ailL, ail * MAX.aileron * D2R);
    setRot(S.flapR, flaps * MAX.flap * D2R);
    setRot(S.flapL, flaps * MAX.flap * D2R);
    // stabilators (no differential on the F-5): nose-up → TE up (negative)
    const stab = (ele > 0 ? -ele * MAX.stab : -ele * MAX.stabUp) * D2R;
    setRot(S.stabR, stab);
    setRot(S.stabL, stab);
    // rudder: the hinge axis points up → + = TE right = yaw right
    setRot(S.rudder, rud * MAX.rudder * D2R);
    // leading-edge flaps: droop with the flap lever or with AoA (manoeuvre schedule), negative = LE down
    const aoaDeg = (v.aoa ?? 0) / D2R;
    const lefTarget = clamp(Math.max(flaps, typeof v.slats === 'number' ? v.slats : (aoaDeg - 6) / 10), 0, 1);
    st.lef = approach(st.lef, lefTarget, 1.5, dt);
    setRot(S.lefR, -st.lef * MAX.lef * D2R);
    setRot(S.lefL, -st.lef * MAX.lef * D2R);
    // auxiliary intake louvres behind the wing: they shut at Mach 0.4 and open again at 0.375 (F-5E, which took them over
    // from the CF-5 and NF-5 [K29][K30]; open on 71-3048 and 71-3049 landing). Shut they lie sunk in the skin
    if (S.louvre) {
      const m = v.mach ?? 0;
      if (m > 0.4) st.louvreOpen = 0; else if (m < 0.375) st.louvreOpen = 1;
      st.louvre = approach(st.louvre, st.louvreOpen, 0.8, dt);
      S.louvre.node.visible = st.louvre > 0;
      S.louvre.node.scale.x = 1 - 0.04 * (1 - st.louvre);
    }
    // speedbrakes (belly, open down)
    const sb = clamp(v.speedbrake ?? 0, 0, 1);
    for (const a of [S.sbR, S.sbL]) if (a) setRot(a, sb * (a.data.open_angle ?? 0.8));
    // canopy (rear-hinged, opens up)
    if (S.canopy) setRot(S.canopy, clamp(v.canopy ?? 0, 0, 1) * (S.canopy.data.open_angle ?? 0.85));

    // --- landing gear: bay doors open (0..0.2) → legs swing (0.15..0.85) → bay doors close (0.8..1);
    //     the doors beside the legs follow them ('leg' sequence)
    const g = clamp(v.gear ?? 1, 0, 1);
    const retract = 1 - smooth(0.15, 0.85, g);
    if (g !== st.gear) { st.gearUp = st.gear == null ? g < 0.5 : g < st.gear; st.gear = g; }     // which way the handle stands
    for (const a of legs) setRot(a, (a.data.retract_angle ?? 0) * Math.min(1, retract * (a.data.lead ?? 1)));   // (the braces lead)
    // struts: gearCompression 0 = clear of the ground, 0.35 = the pose at rest; 0.1 m between the two as in spec.gear.
    // Off the ground the main struts hang 7 cm further (Turkish Stars fly-pasts with the gear down)
    const comp = v.gearCompression, down = 1 - retract;
    const steer = clamp(v.steer ?? 0, -0.7, 0.7) * down;                 // nose-wheel angle (rad, + = right)
    for (let i = 0; i < struts.length; i++) {
      const s = struts[i];
      if (!s.slide) continue;
      const c = comp && comp[i] != null ? comp[i] : 0.35;
      // (the strut takes the 7 cm up again within an eighth of a second of the touchdown, not in one frame)
      s.hang = i > 0 && c <= 0 ? approach(s.hang, 0.07, 0.25, dt) : approach(s.hang, 0, 0.56, dt);
      const d = (Math.max((0.35 - c) * (0.1 / 0.35), -s.close) + s.hang) * down;
      s.slide.node.position.copy(s.slide.restPos).addScaledVector(s.x, d);
      if (i === 0) setRot(s.slide, steer);
      if (!s.link) continue;
      if (i === 0) setRot(s.link, steer);
      // both arms of the torque link keep their length: the knee comes in as the pivots part
      const { gap = 1, reach = 1 } = s.link.data;
      const half = (gap + d) / 2, arm2 = reach * reach + gap * gap / 4;
      s.link.node.scale.set((gap + d) / gap, Math.sqrt(Math.max(arm2 - half * half, 1e-4)) / reach, 1);
    }
    const doorOpen = smooth(0.0, 0.2, g) - smooth(0.8, 1.0, g);
    for (const a of doors) {
      if (!a) continue;
      const k = (a.data.sequence || 'cycle') === 'leg' ? 1 - retract : doorOpen;
      setRot(a, (a.data.open_angle ?? 0) * clamp(k, 0, 1));
    }
    bayGear.set(g <= 0);
    const ws = v.wheelSpeed ?? 0;
    for (const w of wheels) {
      w.a.cur -= (ws / w.r) * dt;
      w.a.node.quaternion.copy(w.a.rest).multiply(tmpQ.setFromAxisAngle(X_AXIS, w.a.cur));
    }
    if (g > 0) gearBatch?.update();

    // --- engines: afterburner + heat glow per nozzle
    const eng = v.engines || [];
    for (let i = 0; i < burners.length; i++) {
      const e = eng[i] || eng[0] || { n1: 0.3, afterburner: 0 };
      burners[i].update(t, clamp(e.afterburner ?? 0, 0, 1), clamp(e.n1 ?? e.throttle ?? 0, 0, 1));
    }

    // --- lights
    const L = v.lights || {};
    if (navL) navL.visible = !!L.nav;
    if (navR) navR.visible = !!L.nav;
    if (tail) tail.visible = !!L.nav;
    const ph = t % 1.0;
    const flash = !!(L.beacon || L.strobe) && ph < 0.12;
    for (const s of beacons) s.visible = flash;
    const gearDown = g > 0.95;
    const landOn = !!L.landing && gearDown;
    const taxiOn = !!L.taxi && gearDown;
    spot.intensity = landOn ? 800 : taxiOn ? 260 : 0;
    for (const s of landGlows) s.visible = landOn;
    for (const s of displayGlows) s.visible = !!L.landing;
    if (taxiGlow) taxiGlow.visible = taxiOn;
    if (lensMat) lensMat.emissiveIntensity = taxiOn || landOn ? 6 : 0;
    for (const m of navLensMats) m.emissiveIntensity = L.nav ? 3 : 0;
    dark?.(!!L.nav, Math.max(eng[0]?.afterburner ?? 0, eng[1]?.afterburner ?? 0), dt, clamp(eng[0]?.n1 ?? 0, 0, 1));

    if (hands && st.view === 'cockpit') moveControls(v, ail, ele, rud);

    // shadows: glass must never cast (the host enables both flags on every mesh after createRig). From the pilot's seat the
    // canopy is two thirds of the picture and shadows on it do not show: no lookups there. From outside they do
    for (const m of glassMeshes) if (m.castShadow) m.castShadow = false;
    const outside = st.view !== 'cockpit';
    for (const m of panes) if (m.receiveShadow !== outside) m.receiveShadow = outside;
  }

  // ---- what the pilot's hands and feet move (cockpit view only). Nose up brings the stick back; the pedals swing about
  // their heels, the right one forward for a right turn; the gear handle rises a third of a circle
  let hands = null;
  const tmpE = new THREE.Euler();
  function moveControls(v, ail, ele, rud) {
    const h = hands;
    if (h.stick) h.stick.node.quaternion.copy(h.stick.rest).multiply(tmpQ.setFromEuler(tmpE.set(0.20 * ele, 0, -0.17 * ail)));
    const e = v.engines;
    setRot(h.throttle, 0.30 - 0.60 * clamp(e?.[0]?.throttle ?? 0, 0, 1));
    setRot(h.pedal_L, 0.16 * rud);
    setRot(h.pedal_R, -0.16 * rud);
    if (h.canopy) setRot(h.canopy, clamp(v.canopy ?? 0, 0, 1) * (S.canopy?.data.open_angle ?? 0.75));
    if (h.gear) setRot(h.gear, approach(h.gear.cur, st.gearUp ? -0.62 : 0, 3, st.dt));
    h.arms?.();
    h.parts?.update();
  }

  // ---- detailed cockpit (second GLB, root node 'interior', same frame as the exterior) + light stand-in
  let interior = nodes.interior || null;
  const interiorLite = nodes.interior_lite || null;
  let cockpitReady = !!interior && !interiorLite;
  function applyView() {
    const cockpit = st.view === 'cockpit';
    // the pilot figure would enclose the camera: hidden in the cockpit view
    if (nodes.pilot) nodes.pilot.visible = !cockpit;
    const detailed = cockpit && cockpitReady && !!interior;
    if (interior) interior.visible = detailed;
    if (interiorLite) interiorLite.visible = !detailed;
  }
  function setView(view) {
    if (view === st.view) return;
    st.view = view;
    applyView();
  }
  let burn = null;
  /** At night, on every frame: the lamps of night.js; by day the host's light as it always was. */
  function illuminateCockpit(light, night) {
    const t = clamp(night || 0, 0, 1), dials = screens.screen_instruments?.material;
    cabinLight(light, t, st.view === 'cockpit', eye, NIGHT.fill, !!burn);
    burn?.(t);
    if (t && dials?.map) dials.color.setRGB(...NIGHT.dials);
  }
  function attachCockpit(cockpitScene) {
    if (!cockpitScene) return;
    const root = cockpitScene.getObjectByName('interior') || cockpitScene;
    if (interior && interior !== root && interior.parent) interior.parent.remove(interior);
    // exported in the exterior's frame (origin = CG): no offset, just parent it next to the exterior
    gltfScene.add(cockpitScene);
    cockpitScene.updateMatrixWorld(true);
    singlePassFlatGlass(cockpitScene);
    interior = root;
    const glass = root.getObjectByName('hud_glass');
    if (glass?.isMesh) screens.screen_hud = glass.getObjectByName('screen_hud') || hudSurface(glass);
    if (root.getObjectByName('gauge_glass')) {
      screens.screen_instruments = root.getObjectByName('screen_instruments') || instrumentSurface(root);
    }
    cockpitScene.traverse((o) => {
      if (o.name && !nodes[o.name]) nodes[o.name] = o;
      if (!o.isMesh) return;
      // The panel overlay also stays out of the shadow passes after it gets its opaque cutout material.
      if (o === screens.screen_instruments || [].concat(o.material).some((m) => m?.transparent)) glassMeshes.push(o);
    });
    hands = cabins.get(root);
    if (!hands) cabins.set(root, hands = bindControls(root));
    else {                                       // handed on in its loaded pose: a step aside, so that every forearm follows again
      for (const n of CONTROLS) setRot(hands[n], 0.01);
      hands.arms?.();
    }
    for (const m of hands.parts?.meshes ?? []) glassMeshes.push(m);      // (small and always inside: no shadow passes)
    cockpitReady = true;
    rig.cockpitReady = true;
    applyView();
  }

  // initial pose: gear down, everything neutral
  update(0, { gear: 1, engines: [{ n1: 0, afterburner: 0 }, { n1: 0, afterburner: 0 }], lights: {} });
  applyView();

  const rig = { object, eye, contacts, screens, bounds, update, setView, attachCockpit, illuminateCockpit, cockpitReady, nodes, stowed: [bayGear],   // (stowed: test hook)
    /** A night page, before attachCockpit: its own lamps light the cockpit. */
    nightCockpit(file) { burn = nightCockpit(file, rig, NIGHT); },
    /** A night page: the air, its lamps and the afterburners light the skin. Once, after the livery. */
    nightLamps() { if (webglHost()) dark = nightSkin(object, NIGHT_SKIN, [navL, navR, tail]); } };
  return rig;
}

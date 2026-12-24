// UH-60M Black Hawk — model + rig (aircraft agent uh60). Blender source: blender/aircraft/uh60/build.py
import * as THREE from 'three';
import { NIGHTFX } from '../../world-sf/night.js';
import { nightSkin } from '../night-skin.js';
import { nightCockpit } from '../cockpit-night.js';
import { CABIN, FLASH, LAMPS, NIGHT, NIGHT_SKIN, nightCaptions, nightGlow } from './night.js';
import { rigidShadowProxies, webglHost } from '../../core/shadow-proxy.js';
import { bindArms } from '../cockpit-arms.js';
import { batchParts, movingParts } from '../cockpit-parts.js';
import { createWash } from './wash.js';
import { uploadContext } from '../../core/canvas-upload.js';

// URLs resolved against this module so they work from index.html and from dev/ pages alike
const repo = (p) => new URL(`../../../${p}`, import.meta.url).href;

export const model = {
  url: repo('assets/aircraft/uh60/uh60.glb'),
  lodUrl: repo('assets/aircraft/uh60/uh60_lod.glb'),
  // detailed cockpit + cabin (CONTRACTS-SF.md §6.2.1), streamed after the exterior; same frame, root node 'interior'
  cockpitUrl: repo('assets/aircraft/uh60/uh60_cockpit.glb'),
  // display liveries (src/aircraft/livery.js): the index the asset build writes (blender/aircraft/uh60/texgen.py --livery <id>);
  // absent: the standard paint only
  liveriesUrl: repo('assets/aircraft/uh60/liveries.json'),
  displays: {
    // four 8x6 in MFDs mounted landscape in two pairs; the portrait avionics pages are pillar-boxed in the glass
    screen_mfd_1: 'uh60.mfd.pfd', // pilot (right seat) outboard: flight page
    screen_mfd_2: 'uh60.mfd.nd', // pilot inboard: moving map
    screen_mfd_3: 'uh60.mfd.eng', // copilot inboard: engine / system page
    screen_mfd_4: 'uh60.mfd.pfd', // copilot (left seat) outboard: flight page
  },
  thumbnail: repo('renders/aircraft/uh60/thumb.jpg'),
};

// ---- real UH-60M numbers
const NR_RPM = 258; // main rotor 100 % NR
const TR_RPM = 1190; // tail rotor 100 %
const MAIN = { R: 8.18, root: 1.3, chord: 0.58, tipStart: 7.52, sweep: Math.tan((20 * Math.PI) / 180), tipTaper: 0.4, cuffR: 0.36, cuffW: 0.17,
  base: 0.5, fres: 1.4, maxA: 0.94, rim: 0.25 };
const TAIL = { R: 1.675, root: 0.3, chord: 0.246, tipStart: 99, sweep: 0, tipTaper: 0, cuffR: 0.18, cuffW: 0.12,
  base: 0.6, fres: 1.4, maxA: 0.9, rim: 0.85 };
// the blur a 1/60 s look at the rotor shows (26 deg of main rotor travel), whatever the frame rate: a slower frame must
// not smear the blades into a solid plate
const EXPOSURE = 1 / 60;
const DEG = Math.PI / 180;
// the bare shell around the crew's own view: dark, like the frames of the detailed cockpit in front of it, which has its light in its colours
const COCKPIT_FILL = 0.12, COCKPIT_SHELL = 0.32;
const EXTERIOR_FILL = 0.34, DOOR_FILL = 0.34; // share of the interior fill light in the exterior views: doors shut, open
const EXTERIOR_GLASS = { color: 0x0a0e10, opacity: 0.44, env: 2.8 };
// travel of the cockpit controls from their modelled rest position (cyclic and pedals centred, collective down)
const CONTROL_TRAVEL = { cyclicLat: 10 * DEG, cyclicLon: 11 * DEG, collective: 17 * DEG, pedal: 11 * DEG };
// landing gear: the legs swing about their hinges (lever = hinge to axle), modelled at the static height. The flight model
// gives a wheel's travel as a share of static compression + stroke (src/data/aircraft.js uh60 gear)
const GEAR = { lever: 0.74, tailLever: 0.79, rest: 0.12, travel: 0.54, rate: 6, trail: 0.195 };
const CREW_DOOR = { open: 1.2, rate: 0.55 };   // rad, 1/s (share of the way)
const SEARCH = { rest: 22 * DEG, low: 72 * DEG, yaw: 35 * DEG };   // beam below the horizon: landing light, searchlight in the hover
const BEAM_LENGTH = 46;   // m of lit air ahead of the searchlight
const BLADE_SWITCH = 0.07; // rad swept per exposure above which the shader disc replaces the blade meshes

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const approach = (cur, target, rate, dt) => cur + Math.max(-rate * dt, Math.min(rate * dt, target - cur));

/**
 * Motion-blurred rotor disc: for every fragment computes the fraction of the exposure (EXPOSURE) during which a blade
 * covered it, from the true rotor azimuth psi and the swept angle delta = omega * EXPOSURE: four fans as wide as the
 * blades travel, dense at the root, thin at the tip, and nearly nothing between them, as photographs at 1/60 s show it.
 * Crisp blades at low rpm (BLADE_SWITCH).
 * plane: 'xz' (main rotor, azimuth atan2(-z, x)) or 'yz' (tail rotor, azimuth atan2(z, y)).
 */
function rotorGLSL(plane) {
  const az = plane === 'xz' ? 'atan(-vRotorPos.z, vRotorPos.x)' : 'atan(vRotorPos.z, vRotorPos.y)';
  const rr = plane === 'xz' ? 'length(vRotorPos.xz)' : 'length(vRotorPos.yz)';
  return `
varying vec3 vRotorPos;
uniform float uPsi, uDelta, uFade, uR, uRoot, uChord, uTip, uSweep, uTaper, uCuffR, uCuffW;
uniform float uBase, uMaxA, uRim;
float bladeChord(float r) {
  float c = uChord;
  if (r > uTip) { float k = (r - uTip) / (uR - uTip); c *= 1.0 - uTaper * pow(k, 1.2); }
  // the cuff widens into the blade
  return mix(uCuffW, c, smoothstep(uCuffR + 0.4 * (uRoot - uCuffR), uRoot * 1.12, r));
}
// time-averaged coverage of one blade whose quarter-chord line ends the exposure at relative angle 0
float bladeCov(float rel, float r) {
  float c = bladeChord(r), off = 0.0;
  if (r > uTip) off = -(r - uTip) * uSweep;
  off += (0.5 * uCuffW - 0.25 * c) * (1.0 - smoothstep(uCuffR, uRoot * 1.12, r));
  // blade spans arc distance [off - 0.75c, off + 0.25c] around its axis (positive = ahead in rotation)
  float s = rel * r;
  float a = s - (off + 0.25 * c), b = s - (off - 0.75 * c);
  float d = max(uDelta * r, 1e-4);
  float lo = max(a, -d), hi = min(b, 0.0);
  return clamp((hi - lo) / d, 0.0, 1.0);
}
// density of the spinning rotor as a camera sees it: the blades' motion-blurred fans (a tail blade sweeps more than the
// 90 degrees to the next one: three blades can have crossed a fragment) + the faint trace of earlier passes
float rotorDensity() {
  float r = ${rr};
  if (r > uR || r < uCuffR) return 0.0;
  float th = ${az};
  float u = mod(th - uPsi, 1.5707963);
  float fan = clamp(bladeCov(u, r) + bladeCov(u - 1.5707963, r) + bladeCov(u - 3.1415927, r), 0.0, 1.0);
  float solidity = 4.0 * bladeChord(r) / (6.2831853 * r);
  fan *= 1.0 - uRim * smoothstep(0.93 * uR, uR, r);   // (the tips: nothing of them stands still long enough for a hard rim)
  float edge = smoothstep(uR, uR - 0.12 * uR, r) * smoothstep(uCuffR, uCuffR + 0.25 * uR, r);
  return fan + uBase * min(solidity, 0.075) * edge;
}`;
}

function makeRotorDiscMaterial(p, plane, color) {
  // near-black: a blurred rotor mostly *darkens* what is behind it (blades are dark and largely self-shadowed);
  // a lit grey disc ends up as bright as sunlit concrete and disappears
  // diffuse-only (Lambert): a Standard material shows a strong grazing-angle Fresnel sheen of the sky, which is wrong for
  // a blur of discrete blades and made the disc as bright as the ground
  const mat = new THREE.MeshLambertMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  mat.forceSinglePass = true;
  const uniforms = {
    uPsi: { value: 0 }, uDelta: { value: 0 }, uFade: { value: 0 },
    uR: { value: p.R }, uRoot: { value: p.root }, uChord: { value: p.chord }, uTip: { value: p.tipStart },
    uSweep: { value: p.sweep }, uTaper: { value: p.tipTaper }, uCuffR: { value: p.cuffR }, uCuffW: { value: p.cuffW },
    uBase: { value: p.base }, uFres: { value: p.fres }, uMaxA: { value: p.maxA }, uRim: { value: p.rim },
  };
  mat.userData.uniforms = uniforms;
  const vert = (shader) => shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vRotorPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRotorPos = position;');
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = vert(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFres;\n' + rotorGLSL(plane))
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float dens = rotorDensity();
  // fresnel-like term: a disc seen edge-on shows much more blade per pixel (and reads as a thin dark band)
  vec3 nV = normalize(vNormal);
  float cosv = abs(dot(nV, normalize(vViewPosition)));
  float fres = 1.0 + uFres * pow(1.0 - cosv, 4.0);
  diffuseColor.a = clamp(dens * fres, 0.0, uMaxA) * uFade; if (diffuseColor.a < 0.004) discard; }`);
  };
  mat.customProgramCacheKey = () => `uh60rotor-${plane}`;
  // shadow: hashed alpha from the same density (no view-dependent term) -> faint rotor shadow with blade streaks
  const depth = new THREE.MeshDepthMaterial({ alphaHash: true, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = vert(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + rotorGLSL(plane))
      .replace('#include <alphatest_fragment>', `{ diffuseColor.a = clamp(rotorDensity() * 0.7, 0.0, uMaxA) * uFade; }
#include <alphatest_fragment>`);
  };
  depth.customProgramCacheKey = () => `uh60rotor-depth-${plane}`;
  mat.userData.depthMaterial = depth;
  return mat;
}

/** Lit air in the searchlight's beam at night: one soft sheet along the axis (-Z) that turns about it to face the camera. */
function searchBeam() {
  const ROWS = 10, LEN = BEAM_LENGTH, pos = [], uv = [], idx = [];
  for (let j = 0; j <= ROWS; j++) {
    const z = (j / ROWS) ** 1.6, w = 0.10 + z * LEN * Math.tan(0.30);
    pos.push(-w, 0, -z * LEN, w, 0, -z * LEN); uv.push(0, z, 1, z);
    if (j) { const p = 2 * j - 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const x = uploadContext(c);
  for (let row = 0; row < 128; row++) {                          // across: soft edges; along: thins out with the widening, ends softly
    const z = row / 127, f = (1 / (1 + 7 * z)) * Math.min(1, z / 0.02) * Math.min(1, (1 - z) / 0.10), l = x.createLinearGradient(0, 0, 64, 0);
    for (let k = 0; k <= 8; k++) l.addColorStop(k / 8, `rgba(255,246,226,${(f * Math.max(0, Math.exp(-(((k / 4) - 1) ** 2) * 5) - 0.0067)).toFixed(4)})`);
    x.fillStyle = l; x.fillRect(0, row, 64, 1);
  }
  const map = new THREE.CanvasTexture(c);
  map.flipY = false; map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }));
  m.name = 'search_beam'; m.renderOrder = 19; m.visible = false;
  m.userData.ownGeometry = true;                                  // (freed with the stand-in: disposeStandIn, src/app/main.js)
  const eye = new THREE.Vector3();
  m.onBeforeRender = (_r, _s, camera) => {
    m.parent.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld));
    m.rotation.z = Math.atan2(eye.y, eye.x) + Math.PI / 2;
    m.updateMatrix(); m.matrixWorld.multiplyMatrices(m.parent.matrixWorld, m.matrix);
  };
  return m;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = uploadContext(c);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createRig(gltfScene) {
  const object = new THREE.Group();
  object.name = 'uh60_rig';
  object.add(gltfScene);
  object.updateMatrixWorld(true);
  const find = (n) => gltfScene.getObjectByName(n);
  const localPos = (n) => {
    const o = find(n);
    if (!o) return null;
    o.getWorldPosition(_v);
    return object.worldToLocal(_v.clone());
  };

  // ---- contract data
  const eye = { pilot: localPos('eye_pilot') || new THREE.Vector3(0.54, 0.39, -3.28) };
  const cop = localPos('eye_copilot');
  if (cop) eye.copilot = cop;
  const contacts = [];
  for (const [name, kind] of [['contact_main_L', 'main'], ['contact_main_R', 'main'], ['contact_tail', 'tail']]) {
    const p = localPos(name);
    if (p) contacts.push({ name, position: p, kind });
  }
  const screens = {};
  gltfScene.traverse((o) => { if (o.isMesh && o.name.startsWith('screen_')) screens[o.name] = o; });
  const bounds = { length: 19.76, span: 16.36, height: 5.13, radius: 10.4 };

  // ---- nodes
  const rotorMain = find('rotor_main');
  const rotorTail = find('rotor_tail');
  const blurMain = find('rotor_main_blur');
  const blurTail = find('rotor_tail_blur');
  const swash = find('swashplate');
  const stab = find('ctl_stabilator');
  const interiorLite = find('interior_lite');
  const crew = find('pilot');      // the two seated figures
  let interior = find('interior'); // legacy single-GLB build; the detailed one arrives with attachCockpit
  let cockpitRoot = null;          // the attached cockpit file: 'interior' and the batch of its moving parts
  let lowCasters = [];             // all of it but the frames, the panels, the seats and the glareshield, which shade the crew, the floor and the cabin
  let cockpitReady = !!interior;
  const blades = [1, 2, 3, 4].map((i) => find(`blade_${i}`)).filter(Boolean);
  const tailBlades = [1, 2, 3, 4].map((i) => find(`tail_blade_${i}`)).filter(Boolean);
  // the full model keeps the blade roots (spindle, damper, hoses: their own meshes) turning with the hub at any speed; only the
  // blade itself gives way to the blurred disc. The LOD hides the whole blade
  const bladeSkins = crew ? blades.map((b) => b.children.filter((c) => c.isMesh && c.material && c.material.name === 'blade')) : [];
  const roots = bladeSkins.length > 0 && bladeSkins.every((l) => l.length);
  const bladeBase = blades.map((b) => b.quaternion.clone());
  const tailBase = tailBlades.map((b) => b.quaternion.clone());
  const blurMainBase = blurMain ? blurMain.quaternion.clone() : null;
  const swashBase = swash ? { q: swash.quaternion.clone(), p: swash.position.clone() } : null;
  const wheels = ['wheel_main_L', 'wheel_main_R', 'wheel_tail'].map(find).filter(Boolean);
  const wheelR = [0.33, 0.33, 0.24];
  // legs, castor and crew doors (absent in the light LOD and in older files: everything stays where it was modelled)
  const legs = ['gear_main_L', 'gear_main_R', 'gear_tail'].map((n, i) => { const o = find(n); return o ? { o, i, lever: i < 2 ? GEAR.lever : GEAR.tailLever, dz: 0 } : null; }).filter(Boolean);
  const fork = find('gear_tail_fork');
  const crewDoors = [['door_pilot', 1], ['door_copilot', -1]].map(([n, side]) => ({ o: find(n), side })).filter((d) => d.o);
  const doors = ['door_cabin_L', 'door_cabin_R'].map((n) => {
    const o = find(n);
    return o ? { o, base: o.position.clone(), side: n.endsWith('_R') ? 1 : -1 } : null;
  }).filter(Boolean);

  // rotor discs get the motion-blur shader
  const discMat = {};
  if (blurMain) {
    discMat.main = makeRotorDiscMaterial(MAIN, 'xz', 0x191b19);
    // high renderOrder: drawn after the world's transparent layers (runway markings, water), which would otherwise
    // paint over the depth-write-free disc
    blurMain.traverse((o) => { if (o.isMesh) { o.material = discMat.main; o.customDepthMaterial = discMat.main.userData.depthMaterial; o.renderOrder = 20; } });
  }
  if (blurTail) {
    discMat.tail = makeRotorDiscMaterial(TAIL, 'yz', 0x191b19);
    blurTail.traverse((o) => { if (o.isMesh) { o.material = discMat.tail; o.customDepthMaterial = discMat.tail.userData.depthMaterial; o.renderOrder = 20; } });
  }
  // the discs cast a faint hashed shadow through customDepthMaterial (castShadow is enabled by the loader)
  const discMeshes = [];
  for (const d of [blurMain, blurTail]) if (d) d.traverse((o) => { if (o.isMesh) discMeshes.push(o); });

  // ---- lights: emissive lenses + additive glow sprites, one spot light for the landing light
  const glowTex = glowTexture();
  const mkGlow = (node, color, size) => {
    const m = new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const s = new THREE.Sprite(m);
    s.scale.setScalar(size);
    s.renderOrder = 21;
    node.add(s);
    return s;
  };
  const L = {};
  const addL = (key, name, color, size) => { const n = find(name); if (n) L[key] = mkGlow(n, color, size); };
  addL('navL', 'light_nav_L', 0xff2a1a, 0.55);
  addL('navR', 'light_nav_R', 0x22ff55, 0.55);
  addL('tail', 'light_tail', 0xffffff, 0.5);
  addL('beaconTop', 'light_beacon_top', 0xff2010, 1.1);
  addL('beaconBottom', 'light_beacon_bottom', 0xff2010, 1.1);
  const lensMats = [];
  gltfScene.traverse((o) => {
    if (o.isMesh && o.name.startsWith('lens_')) {
      o.material = o.material.clone();
      lensMats.push([o.name, o.material]);
    }
  });
  let spot = null, beam = null;
  const landingNode = find('light_landing');
  if (landingNode) {
    spot = new THREE.SpotLight(0xfff4e0, 0, 260, 0.32, 0.45, 1.2);
    spot.position.set(0, 0, 0);
    spot.target.position.set(0, 0, -10);
    landingNode.add(spot, spot.target);
    L.landing = mkGlow(landingNode, 0xfff4e0, 0.9);
    beam = searchBeam();
    landingNode.add(beam);
  }

  // ---- interior fill: the cabin/cockpit sit inside a closed shell, so image-based light and the sun barely reach them.
  // Interior materials get an emissive term equal to their own albedo, scaled by a day factor from the scene's sun.
  // Baked-lighting atlases (int_atlas_*) already carry their ambient occlusion, so they take a lower fill; the crew sit
  // behind the glass, where the sky and the sun do reach them: lower still.
  // Seen from outside in daylight a cabin is a dark hole behind reflecting panes: the fill drops to EXTERIOR_FILL of the
  // crew's own view of it (an open cabin door lets more in).
  const interiorMats = new Map(), shellColors = new Map();
  function addInteriorMats(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || interiorMats.has(m) || !/^int_/.test(m.name) || /lamp|glow/.test(m.name) || !m.emissive) continue;
        interiorMats.set(m, m.name === 'int_atlas_pilot' ? 0.25 : /^int_atlas/.test(m.name) ? 0.62 : 0.95);
        m.emissive.copy(m.color);
        shellColors.set(m, m.color.clone());
        if (m.map) m.emissiveMap = m.map;
        m.emissiveIntensity = 0;
        m.needsUpdate = true;
      }
    });
  }
  addInteriorMats(gltfScene);
  // window glass per view: clear from the crew's seats (as authored); from outside tinted, dark and reflecting. One pass
  // for the double-sided panes: they are all the same tint, so the order of a near and a far pane does not show.
  const glass = new Map();
  gltfScene.traverse((o) => {
    if (o.isMesh) for (const m of [].concat(o.material)) if (m && m.name === 'glass' && !glass.has(m)) {
      m.forceSinglePass = true;
      glass.set(m, { color: m.color.clone(), opacity: m.opacity, envMapIntensity: m.envMapIntensity });
    }
  });
  function applyGlass(cp) {
    for (const [m, g] of glass) {
      if (cp) { m.color.copy(g.color); m.opacity = g.opacity; m.envMapIntensity = g.envMapIntensity; }
      else { m.color.setHex(EXTERIOR_GLASS.color); m.opacity = EXTERIOR_GLASS.opacity; m.envMapIntensity = EXTERIOR_GLASS.env; }
    }
  }
  // electroluminescent formation lights (emissive mask in the hull atlas), on with the nav lights, stronger at night
  let hullMat = null;
  gltfScene.traverse((o) => {
    if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.name === 'hull' && m.emissiveMap) hullMat = m;
  });
  if (hullMat) hullMat.emissiveIntensity = 0;
  let dayLevel = 1;
  let view = 'exterior';
  let doorOpen = 0; // cabin doors, 0..1
  let sunLight = null;
  let sunSearch = 0;
  const _sd = new THREE.Vector3();
  function interiorFill(dt) {
    if (!interiorMats.size && !hullMat) return;
    let root = object;
    while (root.parent) root = root.parent;
    // night pages: the environment's night factor (environment.js), unless ?nightfx turns the cockpit part off
    const night = root.userData && root.userData.nightK > 0;
    const nk = NIGHTFX.cockpit && night ? root.userData.nightK : 0;
    if (!(nk > 0) && !sunLight && (sunSearch -= dt) <= 0) {
      sunSearch = 2;
      // (night pages with the cockpit part off: the moon is the environment's SunLight (NIGHTFX.moon), which has no
      // target; day pages keep the staging search, DirectionalLights only)
      // (only while the moon part is on: with nightfx=0 the SunLight is the real sun, which at dusk can outshine the moon)
      root.traverse((o) => { if ((o.isDirectionalLight || (night && NIGHTFX.moon && o.isSunLight)) && (!sunLight || o.intensity > sunLight.intensity)) sunLight = o; });
    }
    let day = 0.6;
    if (nk > 0) day = 0.6 * (1 - nk);
    else if (sunLight) {
      _sd.copy(sunLight.position);
      if (sunLight.target) _sd.sub(sunLight.target.position);
      _sd.normalize();
      day = smooth(-0.04, 0.25, _sd.y) * Math.min(1.2, sunLight.intensity / 3);
    }
    dayLevel = Math.min(1, day);
    const k = view === 'cockpit' ? COCKPIT_FILL : EXTERIOR_FILL + (DOOR_FILL - EXTERIOR_FILL) * smooth(0.1, 0.9, doorOpen);
    for (const [m, f] of interiorMats) m.emissiveIntensity = f * day * k + (view === 'cockpit' ? 0 : dark ? CABIN.power : 0.03);
  }

  // ---- cockpit controls (both seats) and the crew's forearms: nodes of the cockpit GLB, moved while the crew's view shows
  let controls = null, arms = null, parts = null, liningDoors = [];
  function bindControls(cabin) {
    const [cycR, cycL, col, pedL, pedR] = ['ctl_cyclic_R', 'ctl_cyclic_L', 'ctl_collective', 'ctl_pedal_L', 'ctl_pedal_R'].map((n) => cabin.getObjectByName(n));
    controls = cycR && cycL && col && pedL && pedR ? { cycR, cycL, col, pedL, pedR } : null;
    arms = bindArms(cabin);
    parts = batchParts(cabin, movingParts(cabin, ['ctl_cyclic_R', 'ctl_cyclic_L', 'ctl_collective', 'ctl_pedal_L', 'ctl_pedal_R', 'ctl_door_R', 'ctl_door_L']));
    liningDoors = [['ctl_door_R', 1], ['ctl_door_L', -1]].map(([n, side]) => ({ o: cabin.getObjectByName(n), side })).filter((d) => d.o);
  }
  function moveControls(coll, cx, cy, pedal) {
    const T = CONTROL_TRAVEL, c = controls;
    for (const o of [c.cycR, c.cycL]) { o.rotation.x = cy * T.cyclicLon; o.rotation.z = -cx * T.cyclicLat; }   // aft = nose up, right = roll right
    c.col.rotation.x = Math.min(1, Math.max(0, coll)) * T.collective;
    c.pedR.rotation.x = -pedal * T.pedal;   // right pedal forward = nose right
    c.pedL.rotation.x = pedal * T.pedal;
    arms?.();
  }

  // ---- state
  let psi = 0; // main rotor azimuth (rad)
  let psiT = 0; // tail rotor azimuth
  let stabDeg = 40; // stabilator incidence, + = trailing edge down
  let wheelAngle = 0, tailAngle = 0, wheelSpin = 0; // metres rolled (the tail wheel turns with its fork), m/s
  let castor = 0;                    // tail wheel about the vertical, 0 = trailing aft
  let crewOpen = 0, crewShut = false;   // crew doors, 0..1; they stay shut (the pilots sit at work: src/missions/systems/rescue/)
  let beamReach = BEAM_LENGTH;
  let search = 0, searchYaw = 0;     // searchlight: 0 = landing light, 1 = turned down for the hover
  const _c = new THREE.Color();
  let dark = null;                   // a night page: { air, glow } (./night.js)
  let above = NaN;                   // height of the hub over the ground, from wash()
  let t = 0;
  const lastPos = new THREE.Vector3(NaN, 0, 0), moved = new THREE.Vector3(), velW = new THREE.Vector3(), velB = new THREE.Vector3();

  /** Velocity of the aircraft from its own motion between frames (the visual state carries none): world and body axes. */
  function ownMotion(dt) {
    if (!(dt > 0)) return;
    moved.copy(object.position).sub(lastPos).divideScalar(dt);
    if (moved.lengthSq() < 150 * 150) velW.copy(moved); else velW.set(0, 0, 0);   // (first frame, a reset across the map)
    lastPos.copy(object.position);
    velB.copy(velW).applyQuaternion(_q.copy(object.quaternion).invert());
  }

  /** Struts, castor and rolling wheels. */
  function moveGear(dt, v) {
    const comp = v.gearCompression, flying = v.onGround === false;
    let load = 0;
    for (const g of legs) load += (comp && comp[g.i]) || 0;
    for (const g of legs) {
      // (parked, the flight model holds the helicopter still and publishes no strut travel at all: the static load)
      const c = load > 0 ? comp[g.i] || 0 : flying ? 0 : GEAR.rest / GEAR.travel;
      const want = c * GEAR.travel - GEAR.rest;                              // + = pushed up from the modelled height
      g.dz += (want - g.dz) * (dt > 0 ? Math.min(1, dt * (want > g.dz ? 30 : GEAR.rate)) : 1);
      g.o.rotation.x = -Math.asin(Math.max(-0.5, Math.min(0.5, g.dz / g.lever)));
    }
    const speed = Math.hypot(velB.x, velB.z), rolling = v.onGround !== false && speed > 0.12 && speed < 60;
    const back = velB.z > 0.12;
    if (fork) {
      const want = rolling ? Math.atan2(-velB.x, -velB.z) : v.onGround === false ? 0 : castor;
      const d = Math.atan2(Math.sin(want - castor), Math.cos(want - castor)), lim = (rolling ? speed / GEAR.trail : 1) * dt;
      castor += Math.max(-lim, Math.min(lim, d));
      fork.rotation.y = castor;
    }
    // on the ground the wheels roll with it; in the air they run down, and the brakes hold the main wheels
    const w = v.wheelSpeed || 0;
    if (w > 0) wheelSpin = back ? -w : w; else wheelSpin *= Math.exp(-dt * (v.onGround === false ? 0.35 : 8));
    wheelAngle += wheelSpin * dt; tailAngle += Math.abs(wheelSpin) * dt;
    for (let i = 0; i < wheels.length; i++) wheels[i].rotation.x = -(i === 2 ? tailAngle : wheelAngle) / wheelR[i];
  }

  /** Crew doors: hinged at their front edge, opened with the cabin doors while the helicopter stands (not in a rescue: crewShut). */
  function moveCrewDoors(dt, v) {
    const stands = !crewShut && v.onGround !== false && (v.airspeed || 0) < 12 && Math.hypot(velB.x, velB.z) < 1;
    crewOpen = approach(crewOpen, stands ? v.canopy || 0 : 0, CREW_DOOR.rate, dt);
    const a = CREW_DOOR.open * smooth(0, 1, crewOpen);
    for (const d of crewDoors) d.o.rotation.y = d.side * a;
    for (const d of liningDoors) d.o.rotation.y = d.side * a;
  }

  /** The lamp under the nose: a landing light in forward flight; in the hover the beam turns down to the ground ahead and
   *  follows the pedals. */
  function aimSearchlight(dt, v, pedal) {
    const low = smooth(26, 12, v.airspeed || 0) * (v.onGround === false ? 1 : 0);
    search += (low - search) * Math.min(1, dt * 1.5);
    searchYaw += (pedal * search - searchYaw) * Math.min(1, dt * 2);
    const h = Number.isFinite(above) ? Math.max(0, above - 2) : 20;
    const down = Math.min(SEARCH.low, Math.max(SEARCH.rest, Math.atan2(h, 9 + 0.55 * h)));
    const dip = SEARCH.rest + (down - SEARCH.rest) * search;
    landingNode.rotation.set(-dip, -searchYaw * SEARCH.yaw, 0, 'YXZ');
    beamReach = Number.isFinite(above) ? Math.max(3, above - 3.2) / Math.sin(dip) : BEAM_LENGTH;     // the beam ends on the ground
  }

  // ---- rotor wash over the ground (./wash.js): the host calls wash() once per frame with its world (src/app/main.js)
  let washFx = null;
  function wash(dt, world, phone = false, light = false) {
    if (!world || !rotorMain) return;
    if (!washFx) { washFx = createWash({ phone, radius: MAIN.R }); object.add(washFx.mesh); }
    rotorMain.getWorldPosition(_v); washState.light = light;
    above = washFx.update(dt, world, _v, velW, washState);
  }
  const washState = { rpm: 0, collective: 0, speed: 0, light: false };

  function update(dt, v) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    t += dt;
    ownMotion(dt);
    interiorFill(dt);
    for (const m of lowCasters) if (m.castShadow) m.castShadow = false;   // (the host enables it on every mesh of the file)
    const ro = v.rotor || null;
    let rpm = ro ? ro.rpm : v.engines && v.engines[0] ? v.engines[0].n1 : 0;
    if (rpm > 3) rpm /= NR_RPM; // tolerate absolute rpm
    rpm = Math.max(0, Math.min(1.2, rpm || 0));
    const coll = ro ? ro.collective || 0 : 0.3;
    const cx = ro ? ro.cyclicX || 0 : 0; // roll right +
    const cy = ro ? ro.cyclicY || 0 : 0; // pitch (nose up +)
    const pedal = ro ? ro.pedal || 0 : 0;

    washState.rpm = rpm; washState.collective = coll; washState.speed = v.airspeed || 0;

    if (controls && view === 'cockpit') moveControls(coll, cx, cy, pedal);

    // ---- main rotor (prefer the flight model's exact rotor state when it provides one)
    const omega = ro && Number.isFinite(ro.omega) ? Math.max(0, ro.omega) : (2 * Math.PI * NR_RPM * rpm) / 60;
    psi = (psi + omega * dt) % (Math.PI * 2);
    const delta = omega * EXPOSURE;
    const spin = rpm; // 0..1
    const cone = ro && Number.isFinite(ro.coning) ? Math.max(-3.2 * DEG, ro.coning - 0.9 * DEG * (1 - Math.min(1, spin * 2)))
      : (-3.2 + (4.4 + 2.4 * coll) * Math.min(1, spin * spin)) * DEG; // droop at rest, ~2-3.5 deg coning when turning
    // tip-path-plane tilt: flight model tiltLon (+ forward) / tiltLat (+ right), else from the cyclic
    const pitchTilt = ro && Number.isFinite(ro.tiltLon) ? -ro.tiltLon : cy * 5 * DEG * Math.min(1, spin * 2);
    const rollTilt = ro && Number.isFinite(ro.tiltLat) ? ro.tiltLat : cx * 5 * DEG * Math.min(1, spin * 2);
    const theta0 = (2 + 14 * coll) * DEG;
    if (rotorMain) {
      rotorMain.rotation.y = psi;
      const showBlades = delta < BLADE_SWITCH; // slow rotor: real blade meshes; fast: motion-blurred disc
      for (let i = 0; i < blades.length; i++) {
        const b = blades[i];
        if (roots) for (const m of bladeSkins[i]) m.visible = showBlades;
        else { b.visible = showBlades; if (!showBlades) continue; }
        const az = psi + (i * Math.PI) / 2;
        // first-harmonic flapping: disc tilts toward the cyclic
        const beta = cone + pitchTilt * Math.sin(az) - rollTilt * Math.cos(az);
        const feather = theta0 - cx * 6 * DEG * Math.sin(az) + cy * 6 * DEG * Math.cos(az);
        _q.setFromAxisAngle(AX_Z, beta);
        _q2.setFromAxisAngle(AX_X, feather);
        b.quaternion.copy(bladeBase[i]).multiply(_q).multiply(_q2);
      }
    }
    if (blurMain && discMat.main) {
      const u = discMat.main.userData.uniforms;
      u.uPsi.value = psi;
      u.uDelta.value = delta;
      u.uFade.value = 1;
      u.uBase.value = MAIN.base * smooth(0.12, 0.75, spin);
      blurMain.visible = delta >= BLADE_SWITCH;
      // coning (the disc mesh is built with a 2.5 deg cone) and tip-path-plane tilt
      blurMain.scale.set(1, Math.max(0.05, (cone / DEG) / 2.5), 1);
      _e.set(pitchTilt, 0, -rollTilt);
      blurMain.quaternion.copy(blurMainBase).multiply(_q.setFromEuler(_e));
    }
    if (swash && swashBase) {
      _e.set(pitchTilt * 0.8, 0, -rollTilt * 0.8);
      swash.quaternion.copy(swashBase.q).multiply(_q.setFromEuler(_e));
      swash.position.copy(swashBase.p);
      _v.set(0, (coll - 0.5) * 0.05, 0).applyQuaternion(swashBase.q);
      swash.position.add(_v);
    }

    // ---- tail rotor (spins about its local X)
    const omegaT = ro && Number.isFinite(ro.tailOmega) ? Math.max(0, ro.tailOmega) : (2 * Math.PI * TR_RPM * rpm) / 60;
    psiT = (psiT + omegaT * dt) % (Math.PI * 2);
    const deltaT = omegaT * EXPOSURE;
    if (rotorTail) {
      rotorTail.rotation.x = psiT;
      const show = deltaT < BLADE_SWITCH;
      for (let i = 0; i < tailBlades.length; i++) {
        tailBlades[i].visible = show;
        if (!show) continue;
        _q.setFromAxisAngle(AX_Y, (4 + 12 * pedal) * DEG);
        tailBlades[i].quaternion.copy(tailBase[i]).multiply(_q);
      }
    }
    if (blurTail && discMat.tail) {
      const u = discMat.tail.userData.uniforms;
      u.uPsi.value = psiT;
      u.uDelta.value = deltaT;
      u.uFade.value = 1;
      u.uBase.value = TAIL.base * smooth(0.05, 0.5, spin);
      blurTail.visible = deltaT >= BLADE_SWITCH;
    }

    // ---- stabilator: ~40 deg trailing-edge down in the hover, ~0 in cruise, slightly up at high speed
    const kt = (v.airspeed || 0) * 1.943844;
    let target;
    if (kt < 30) target = 40;
    else if (kt < 80) target = 40 - (40 * (kt - 30)) / 50;
    else target = Math.max(-8, -(kt - 80) * 0.12);
    target -= (coll - 0.5) * 4 * smooth(30, 60, kt); // collective coupling in forward flight
    if (Number.isFinite(v.stabilator)) stabDeg = v.stabilator / DEG; // flight model schedule (rad, TE down +)
    else stabDeg = approach(stabDeg, target, 12, dt);
    if (stab) stab.rotation.x = stabDeg * DEG; // + about X = trailing edge down

    // ---- cabin doors (VisualState.canopy drives the sliding doors)
    doorOpen = approach(doorOpen, v.canopy || 0, 0.6, dt);
    for (const d of doors) {
      const e = smooth(0, 0.12, doorOpen);
      d.o.position.set(d.base.x + d.side * 0.045 * e, d.base.y, d.base.z + 1.74 * smooth(0.06, 1, doorOpen));
    }

    moveCrewDoors(dt, v);
    if (parts && view === 'cockpit') parts.update();       // after everything that moves a part of the cockpit file
    moveGear(dt, v);

    // ---- lights (by day a lamp is a point in the sun, not a star: the glow fades with the daylight)
    const glow = 1 - 0.82 * smooth(0.15, 0.7, dayLevel);
    for (const k in L) L[k].material.opacity = glow;
    const lt = v.lights || {};
    const nav = !!lt.nav;
    if (L.navL) L.navL.visible = nav;
    if (L.navR) L.navR.visible = nav;
    if (L.tail) L.tail.visible = nav;
    const ph = t % (dark ? FLASH : 1.1);
    let flash = !!(lt.beacon || lt.strobe) && (ph < 0.08 || (ph > 0.22 && ph < 0.3)), below = flash;
    if (dark) {      // (a night page: the red lamps, by turns: ./night.js)
      flash = !!(lt.beacon || lt.strobe) && ph < 0.09; below = !!(lt.beacon || lt.strobe) && ph > FLASH / 2 && ph < FLASH / 2 + 0.09;
      dark.air(nav, 0, dt); dark.glow(nav, flash, below);
      if (discMat.tail) discMat.tail.emissive.setRGB(...LAMPS.disc).multiplyScalar(flash ? 1 : 0);
    }
    if (L.beaconTop) L.beaconTop.visible = flash;
    if (L.beaconBottom) L.beaconBottom.visible = below;
    for (const [n, m] of lensMats) {
      const on = n.includes('nav') || n.includes('tail') ? nav : n.includes('beacon') ? (n.includes('bottom') ? below : flash) : n.includes('landing') ? !!lt.landing : true;
      m.emissiveIntensity = on ? 1 : 0.02;
    }
    // (by day the strips are switched off: dull panels in the paint)
    if (hullMat) hullMat.emissiveIntensity = nav ? 1.5 * smooth(0.55, 0.1, dayLevel) : 0;
    const land = !!(lt.landing || lt.taxi);
    if (spot) spot.intensity = land ? 180 : 0;
    if (L.landing) L.landing.visible = land;
    if (landingNode) aimSearchlight(dt, v, pedal);
    if (beam) { beam.visible = land && dayLevel < 0.3 && view !== 'cockpit'; beam.material.opacity = 0.42 * smooth(0.3, 0.05, dayLevel); beam.scale.setScalar(Math.min(1, beamReach / BEAM_LENGTH)); }
  }

  // exterior view: the light stand-in (interior_lite) furnishes the cabin seen through the windows and open doors;
  // cockpit view: the detailed interior (when attached) replaces it; the crew figures would enclose the camera
  function applyView() {
    const cp = view === 'cockpit';
    applyGlass(cp);
    interiorFill(0);
    if (crew) crew.visible = !cp;
    for (const [m, c] of shellColors) m.color.copy(c).multiplyScalar(cp ? COCKPIT_SHELL : 1);
    const detailed = interior && interior !== interiorLite;
    if (detailed) interior.visible = cp || !interiorLite;
    if (cockpitRoot) cockpitRoot.visible = interior.visible;
    if (interiorLite) interiorLite.visible = !(cp && detailed);
  }

  function setView(vw) {
    if (vw === view) return;
    view = vw;
    applyView();
  }

  // The host's permanent cabin light, as light thrown back from the floor and the panels: ahead of the pilot toward the middle,
  // where it reaches the panel, the consoles and the near side of the upper one, and nothing hangs right in front of it.
  let litBy = null;
  const DAYLIGHT = new THREE.Color(0xf2f6ff), PANELS = new THREE.Color(0xc2d3cf);
  let legends = null;                // the printed plates of the cockpit: lit from behind at night
  let burn = null;                   // its own lamps, on a night page (./night.js)
  function illuminateCockpit(light, night) {
    if (light !== litBy) {
      light.position.copy(eye.pilot);
      light.position.x -= 0.25;
      light.position.y -= 0.20;
      light.position.z -= 0.24;
      litBy = light;
    }
    const n = Math.min(1, Math.max(0, night || 0));
    light.intensity = view === 'cockpit' ? 1.25 - (burn ? 1.25 : 0.65) * n : 0;      // (at night its own lamps: this one would hang as a glint in the panes)
    if (legends) legends.emissiveIntensity = (burn ? NIGHT.legends : 0.55) * n;
    if (burn) { burn(n); for (const k in screens) screens[k].material.color?.setScalar(1 - (1 - NIGHT.screens) * n); }
    if (view === 'cockpit') light.color.copy(DAYLIGHT).lerp(PANELS, n);
  }

  /** CONTRACTS-SF.md §6.2.1: add the detailed cockpit/cabin GLB (root node 'interior', same frame as the exterior). */
  function attachCockpit(cockpitScene) {
    if (!cockpitScene) return;
    object.add(cockpitScene);
    cockpitScene.updateMatrixWorld(true);
    cockpitRoot = cockpitScene;
    interior = cockpitScene.getObjectByName('interior') || cockpitScene;
    cockpitScene.traverse((o) => { if (o.isMesh && o.name.startsWith('screen_')) screens[o.name] = o; });
    cockpitScene.traverse((o) => {
      if (!o.isMesh || o.material.name !== 'ck_labels' || !o.material.map) return;
      legends = o.material;
      legends.map.anisotropy = 8;      // (read at a slant)
      legends.emissive.setHex(0xa4d6ae);      // (the green of night-vision lighting; it also keeps the dark plates from turning blue)
      legends.emissiveMap = legends.map;
      legends.emissiveIntensity = 0;
    });
    bindControls(cockpitScene);
    lowCasters = [];
    cockpitScene.traverse((o) => { if (o.isMesh && o.name !== 'int_cockpit') lowCasters.push(o); });      // (with the batches of bindControls)
    interiorFill(0);
    cockpitReady = true;
    applyView();
  }

  // shadow casters: each rigid group (the airframe, every moving node's own parts, every part the rig shows and hides) casts
  // through one shadow-only proxy (../../core/shadow-proxy.js) instead of one draw per mesh and cascade; ?acshadow=0 keeps
  // every mesh casting (A/B). Built by the host once it has set the meshes' shadow flags (src/app/main.js setupShadows →
  // rig.shadowProxies(); once, none while shadows are off). The blur discs cast through their own depth material: left out.
  let shadowProxies = null;
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('acshadow') !== '0') shadowProxies = () => {
    const moving = new Set([rotorMain, rotorTail, blurMain, blurTail, swash, stab, ...blades, ...tailBlades, ...wheels,
      ...doors.map((d) => d.o), ...crewDoors.map((d) => d.o), ...legs.map((g) => g.o), fork].filter(Boolean));
    if (crew) crew.traverse((o) => { o.castShadow = false; });   // seated inside the closed hull: no shadow of its own to draw
    const toggles = new Set([interior, interiorLite].filter(Boolean));   // (interior: a legacy single-GLB one; the attached cockpit is outside gltfScene)
    const made = rigidShadowProxies(gltfScene, { moving, toggles });
    if (made.length) shadowProxies = null;
    return made;
  };

  update(0, { rotor: { rpm: 0, collective: 0, cyclicX: 0, cyclicY: 0, pedal: 0 }, airspeed: 0, lights: {}, canopy: 0 });
  applyView();
  return {
    object, eye, contacts, screens, bounds, update, setView, attachCockpit, illuminateCockpit, wash,
    get cockpitReady() { return cockpitReady; },
    set crewShut(on) { crewShut = !!on; },
    shadowProxies: () => (shadowProxies ? shadowProxies() : []),
    /** A night page (./night.js): the air and its own lamps light the skin. Once, after the livery. */
    nightLamps() {
      if (dark || !webglHost()) return;
      for (const s of [L.navL, L.navR, L.tail]) s?.scale.multiplyScalar(0.75);
      dark = { air: nightSkin(object, NIGHT_SKIN, [L.navL, L.navR]), glow: nightGlow(object) };      // (the white one on the pylon keeps its size from behind: it is the nearest to the camera)
      for (const m of interiorMats.keys()) m.emissive.multiply(_c.setRGB(...CABIN.color));
      if (L.tail) L.tail.position.z = 0.04;      // (clear of the cap above it, which cut into the glow)
    },
    /** A night page, before attachCockpit: the cockpit's lamps. */
    nightCockpit(file) { burn = nightCockpit(file, { object, eye }, NIGHT); nightCaptions(file); },
  };
}

// F-22A Raptor: model definition + runtime rig (CONTRACTS-SF §6.2).
// The GLB is built by blender/aircraft/f22/build.py. Pivoting parts have their local X axis on the hinge and
// rotation 0 = neutral; the rig rotates them about local X from their rest quaternion.
import * as THREE from 'three';
import { stowedParts } from '../stowed.js';
import { rigidShadowProxies, webglHost } from '../../core/shadow-proxy.js';
import { nightSkin } from '../night-skin.js';
import { flameGeometry, flameMaterial } from '../airshow-rig.js';
import { bindArms } from '../cockpit-arms.js';
import { batchParts, movingParts } from '../cockpit-parts.js';
import { nightCockpit, NVIS_GREEN } from '../cockpit-night.js';
import { NIGHT as LAMPS } from './night.js';
import { uploadContext } from '../../core/canvas-upload.js';

// URLs are resolved against this module so they work from index.html and from dev/ pages alike.
const asset = (p) => new URL(`../../../${p}`, import.meta.url).href;

export const model = {
  url: asset('assets/aircraft/f22/f22.glb'),
  lodUrl: asset('assets/aircraft/f22/f22_lod.glb'),
  // detailed cockpit (CONTRACTS-SF.md §6.2.1): streamed after the exterior, root node 'interior', same frame
  cockpitUrl: asset('assets/aircraft/f22/f22_cockpit.glb'),
  displays: {
    screen_hud: 'f22.hud',
    screen_pmfd: 'f22.pmfd',
    screen_ufd_L: 'f22.ufd',
    screen_ufd_R: 'f22.ufd',
    screen_smfd_L: 'f22.smfd',
    screen_smfd_R: 'f22.smfd',
    screen_smfd_C: 'f22.smfd',
  },
  thumbnail: 'renders/aircraft/f22/thumb.jpg',
};

const D2R = Math.PI / 180;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

// travel (deg). No published figures: estimates from photographs, limited by what the model's parts clear (stabDown: past 21 deg
// the stabilator's root comes through the fin; noseGear, mainGear: the wheels lie inside their closed doors)
const MAX = {
  aileron: 25, flaperonRoll: 16, flaperonFlap: 35, stab: 25, stabRoll: 8, stabDown: 20, rudder: 30, lefDroop: 25,
  tvc: 20, nozzleOpen: 9, canopy: 38, noseGear: 108, noseBrace: 56, mainGear: 145, noseDoor: 88, mainDoor: 85,
};

// moving parts of the detailed cockpit; the crew's gloves and boots hang on them (blender/common/crew_kit.py)
const COCKPIT_PARTS = ['cockpit_stick', 'cockpit_throttle', 'cockpit_pedal_L', 'cockpit_pedal_R', 'cockpit_gear'];

function radialTexture(inner = '#ffffff', mid = 'rgba(255,255,255,0.35)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = uploadContext(c);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner); gr.addColorStop(0.18, inner); gr.addColorStop(0.45, mid); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- afterburner
// The layered flame of the airshow rig, one draw per engine, flattened to the F-22's rectangular nozzle and repainted after
// photographs (blender/aircraft/f22/ref/SOURCES.json: rear34_ab, under_ab_vertical): bright inside the nozzle, behind it a
// pale pink streak that thins out evenly. Its disc-shaped nozzle glow stays off: the ab_glow plates are the F-22's.
const FLAME_STRETCH = 1.25;     // (outer cone 4.4 m × 1.25 = 5.6 m, its last third hardly visible; length read off the photographs)
function flameOfF22() {
  const geo = flameGeometry({ radius: 0.46, throat: 0.4, depth: 0.5 });
  const { aFlame, aHot, aCool, position } = geo.attributes;
  const c = new THREE.Color(), pink = new THREE.Color(0xffc4b2), rose = new THREE.Color(0xff8f84);
  for (let i = 0; i < aFlame.count; i++) {
    if (aFlame.getX(i) < 0.5) continue;
    const patch = aFlame.getX(i) > 1.5;
    if (patch) {                           // no shock diamonds: long overlapping patches fill the streak
      const k = aFlame.getW(i);
      aFlame.setY(i, 1.1 + 0.7 * k);
      aFlame.setZ(i, 0.5 - 0.07 * k);
      position.setZ(i, position.getZ(i) * 3.4);
    } else {
      aFlame.setY(i, aFlame.getY(i) * FLAME_STRETCH);
      aFlame.setZ(i, aFlame.getZ(i) * 0.88);
    }
    c.fromBufferAttribute(aHot, i).lerp(pink, patch ? 0.8 : 0.4); aHot.setXYZ(i, c.r, c.g, c.b);
    c.fromBufferAttribute(aCool, i).lerp(rose, 0.75); aCool.setXYZ(i, c.r, c.g, c.b);
  }
  geo.boundingBox.max.z *= FLAME_STRETCH;
  geo.boundingBox.getBoundingSphere(geo.boundingSphere);
  geo.setDrawRange(geo.userData.glow, Infinity);
  return geo;
}

/** At night (../night-skin.js). The strips are the model's own: a photograph of an F-22A that takes off at night shows the same ones lit, on the forward
 *  fuselage, on the aft fuselage and near the top of the fin (U.S. Air Force, 23 September 2014). Their brightness is chosen by eye. */
export const NIGHT_SKIN = {
  type: 'f22', skin: /^f22_skin/, leave: /^(f22_(canopy|lens|formation|cockpit|pilot|hud|ab_glow)|ck_|crew)/,
  look: { paint: .30, edge: .5 },
  burner: { at: [.7, -.09, 7.7], power: 12 }, glow: 1.2,      // (the heat in its rectangular nozzles is the ab_glow plates')
};

export function createRig(gltfScene) {
  const object = new THREE.Group();
  object.name = 'f22_rig';
  if (!gltfScene) throw new Error('f22: GLB not loaded');
  object.add(gltfScene);
  gltfScene.updateMatrixWorld(true);
  const node = (n) => gltfScene.getObjectByName(n);
  const localPos = (n) => {
    const o = node(n);
    if (!o) return null;
    const p = new THREE.Vector3();
    o.getWorldPosition(p);
    return gltfScene.worldToLocal(p);   // gltfScene sits at identity inside `object`
  };

  // ---------------- pivots (rest quaternions)
  const pivots = {};
  const piv = (n) => {
    const o = node(n);
    if (!o) return null;
    pivots[n] = { o, rest: o.quaternion.clone(), restPos: o.position.clone() };
    return pivots[n];
  };
  const names = ['ctl_aileron_L', 'ctl_aileron_R', 'ctl_flaperon_L', 'ctl_flaperon_R', 'ctl_stabilator_L', 'ctl_stabilator_R',
    'ctl_rudder_L', 'ctl_rudder_R', 'ctl_lef_L', 'ctl_lef_R', 'canopy', 'gear_nose', 'gear_main_L', 'gear_main_R',
    'gear_door_nose_L', 'gear_door_nose_R', 'gear_door_main_L', 'gear_door_main_R', 'gear_door_strut_L', 'gear_door_strut_R', 'wheel_nose', 'wheel_main_L', 'wheel_main_R',
    'gear_nose_steer', 'gear_nose_brace',
    'nozzle_flap_upper_1', 'nozzle_flap_lower_1', 'nozzle_flap_upper_2', 'nozzle_flap_lower_2', ...COCKPIT_PARTS];
  for (const n of names) piv(n);
  const q = new THREE.Quaternion();
  const rotX = (n, angle) => {
    const p = pivots[n];
    if (!p) return;
    q.setFromAxisAngle(X_AXIS, angle);
    p.o.quaternion.copy(p.rest).multiply(q);
  };

  // ---------------- canopy material (gold ITO coating, iridescent)
  const canopy = node('canopy');
  const glassMeshes = [];
  const exteriorGlass = new THREE.MeshPhysicalMaterial({
    name: 'f22_canopy_rt', color: 0xa5824a, metalness: 0.62, roughness: 0.095,
    transparent: true, opacity: 0.42, iridescence: 0.16, iridescenceIOR: 1.65,
    iridescenceThicknessMinimum: 95, iridescenceThicknessMaximum: 155,
    specularColor: 0xffdeaa, envMapIntensity: 1.1, side: THREE.FrontSide, depthWrite: false,
  });
  // The pilot looks through the inner face with the approved, lighter transmission tint.
  const interiorGlass = exteriorGlass.clone();
  interiorGlass.setValues({
    color: 0xac661c, metalness: 0.48, roughness: 0.10, opacity: 0.10, iridescence: 0.12,
    iridescenceThicknessMinimum: 130, iridescenceThicknessMaximum: 230, specularColor: 0xffbd61, side: THREE.DoubleSide,
  });
  if (canopy) {
    canopy.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m && !/frame/i.test(m.name) && (m.transparent || /canopy/i.test(m.name))) {
        o.material = exteriorGlass;
        o.renderOrder = 5;
        o.castShadow = false;
        glassMeshes.push(o);
      }
    });
  }
  const hudGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x9fd6b8, roughness: 0.05, transparent: true, opacity: 0.1,
    side: THREE.DoubleSide, depthWrite: false });
  hudGlassMat.forceSinglePass = true;   // flat combiner panes: one pass is pixel-identical (src/aircraft/glass.js)
  const setupHudGlass = (root) => {
    root.traverse((o) => {
      if (o.isMesh && /^hud_glass/.test(o.name)) { o.material = hudGlassMat; o.castShadow = false; o.renderOrder = 4; }
      if (o.isMesh && o.name === 'screen_hud') o.renderOrder = 6;  // project symbology over both transparent panes
    });
  };
  setupHudGlass(gltfScene);

  // ---------------- screens
  const screens = {};
  gltfScene.traverse((o) => { if (o.isMesh && o.name.startsWith('screen_')) { screens[o.name] = o; o.castShadow = false; } });
  const upright = new Map();   // screen → the row order its UVs stand for (as built: a glTF's, top row first)
  const fixScreenUV = () => {
    // The UVs follow the canvas on the screen: a display of another size (main.js refitDisplays) may come with its rows the other way round.
    for (const n in screens) {
      const m = screens[n], map = m.material && m.material.map;
      if (!map || (upright.get(n) || false) === !!map.flipY) continue;
      upright.set(n, !!map.flipY);
      const uv = m.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      uv.needsUpdate = true;
    }
  };

  // ---------------- engine glow + afterburner plumes
  const glow = [node('ab_glow_1'), node('ab_glow_2')].map((o) => {
    if (!o || !o.isMesh) return null;
    o.material = o.material.clone();
    o.material.emissive = new THREE.Color(1.0, 0.40, 0.07);     // (rear_ab_riat2010: yellow-orange, not white)
    o.material.emissiveIntensity = 0;
    o.castShadow = false;
    return o;
  });
  const flameGeo = flameOfF22();
  const plumes = [1, 2].map((i) => {
    const p = localPos(`nozzle_${i}`) || new THREE.Vector3(i === 1 ? -0.7 : 0.7, 0, 7.4);
    const flame = new THREE.Mesh(flameGeo, flameMaterial());
    flame.name = 'flame_' + i;
    flame.position.copy(p);
    flame.position.z -= 0.45;              // it begins inside the nozzle, between the flaps
    flame.scale.y = 0.56;
    flame.visible = false;
    flame.castShadow = false;
    flame.renderOrder = 11;
    flame.userData.ownGeometry = true;     // (freed with a stand-in rig, app/main.js disposeStandIn)
    object.add(flame);
    return flame;
  });
  const abLight = new THREE.PointLight(0xff8a3a, 0, 25, 2);
  const nz1 = localPos('nozzle_1'), nz2 = localPos('nozzle_2');
  if (nz1 && nz2) abLight.position.copy(nz1).add(nz2).multiplyScalar(0.5).add(new THREE.Vector3(0, 0, 2.5));
  object.add(abLight);

  // ---------------- lights
  const flare = radialTexture();
  const sprites = {};
  const mkSprite = (n, color, size) => {
    const p = localPos(n);
    if (!p) return null;
    const m = new THREE.SpriteMaterial({ map: flare, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    const s = new THREE.Sprite(m);
    s.position.copy(p);
    s.scale.setScalar(size);
    s.userData.base = size;
    s.renderOrder = 12;
    const parentNode = node(n).parent;
    // lights on the nose gear retract with it: attach the sprite to the node itself
    if (parentNode && parentNode !== gltfScene && parentNode.name.startsWith('gear_')) { s.position.set(0, 0, 0); node(n).add(s); }
    else object.add(s);
    sprites[n] = s;
    return s;
  };
  mkSprite('light_nav_L', new THREE.Color(1.0, 0.08, 0.05), 0.55);
  mkSprite('light_nav_R', new THREE.Color(0.1, 1.0, 0.25), 0.55);
  mkSprite('light_tail', new THREE.Color(1, 1, 1), 0.45);
  mkSprite('light_strobe_L', new THREE.Color(1, 1, 1), 2.2);
  mkSprite('light_strobe_R', new THREE.Color(1, 1, 1), 2.2);
  mkSprite('light_beacon_top', new THREE.Color(1.0, 0.1, 0.05), 1.4);
  mkSprite('light_beacon_bottom', new THREE.Color(1.0, 0.1, 0.05), 1.4);
  mkSprite('light_landing', new THREE.Color(1.0, 0.97, 0.9), 0.9);
  mkSprite('light_taxi', new THREE.Color(1.0, 0.97, 0.9), 0.7);
  // The beam stands in the aircraft frame at the lamp's place with the gear down: its direction no longer depends on the
  // leg, and it stays in the light list with the gear up (intensity 0).
  const spot = new THREE.SpotLight(0xfff4e0, 0, 245, 0.23, 0.66, 1.64);
  spot.castShadow = false;
  const lamp = localPos('light_landing');
  if (lamp) {
    spot.position.copy(lamp);
    spot.target.position.copy(lamp).add(new THREE.Vector3(0, -0.13, -3));
    object.add(spot, spot.target);
  }
  let dark = null;
  const formation = node('formation_lights');
  if (formation) {
    formation.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.emissive = new THREE.Color(0xb4c379);
        o.material.emissiveIntensity = 0;
        o.castShadow = false;
      }
    });
  }

  // ---------------- contacts, eye, bounds
  const contacts = [];
  for (const [n, kind] of [['contact_nose', 'nose'], ['contact_main_L', 'main'], ['contact_main_R', 'main']]) {
    const p = localPos(n);
    if (p) contacts.push({ name: n, position: p, kind });
  }
  const eye = { pilot: localPos('eye_pilot') || new THREE.Vector3(0, 0.9, -5.3) };
  const bounds = { length: 18.92, span: 13.56, height: 5.08, radius: 10.8 };

  // wheels: radius from geometry
  const wheelR = {};
  for (const n of ['wheel_nose', 'wheel_main_L', 'wheel_main_R']) {
    const o = node(n);
    if (!o) continue;
    const box = new THREE.Box3().setFromObject(o);
    wheelR[n] = Math.max(0.2, (box.max.y - box.min.y) / 2);
  }
  const wheelAngle = { wheel_nose: 0, wheel_main_L: 0, wheel_main_R: 0 };
  // nose strut axis (steer node local +X) expressed in its parent's frame, for oleo travel
  const noseUp = new THREE.Vector3(1, 0, 0);
  if (pivots.gear_nose_steer) noseUp.applyQuaternion(pivots.gear_nose_steer.rest);
  let interior = node('interior');                 // legacy single-GLB builds only; the detailed one comes with attachCockpit
  const interiorLite = node('interior_lite');
  const pilot = node('pilot');
  let cockpitReady = !!interior;
  let arms = null, parts = null, lightAt = null;  // forearms and shins, one draw for the moving parts, the host's cabin light
  // meshes that must never cast shadows (glass would darken the cockpit; plumes/glows are light)
  const noShadow = [];
  const bakedInterior = [];
  const collectNoShadow = () => {
    noShadow.length = 0;
    bakedInterior.length = 0;
    interior?.traverse((o) => { if (o.isMesh && o.material?.name === 'ck_baked') bakedInterior.push(o); });
    for (const n of ['canopy', 'hud_glass', 'hud_glass_lite', 'screen_hud', 'formation_lights', 'ab_glow_1', 'ab_glow_2']) {
      const o = node(n) || (interior && interior.getObjectByName(n));
      if (o) o.traverse((m) => { if (m.isMesh && (n !== 'canopy' || glassMeshes.includes(m))) noShadow.push(m); });
    }
    noShadow.push(...plumes);
  };
  collectNoShadow();
  const formationMeshes = [];
  if (formation) formation.traverse((o) => { if (o.isMesh) formationMeshes.push(o); });
  const stickEuler = new THREE.Euler();

  // ---------------- state smoothing
  const st = { t: 0, sb: 0, flap: 0, tvc: 0, open: [0.25, 0.25], ab: [0, 0], gear: 1, canopy: 0, strobe: 0, handleUp: false, lever: 0 };
  let view = 'exterior';

  // per-frame constants (no allocations inside update)
  const FLAP_U = ['nozzle_flap_upper_1', 'nozzle_flap_upper_2'], FLAP_L = ['nozzle_flap_lower_1', 'nozzle_flap_lower_2'];
  const MAIN_WHEELS = [['wheel_main_L', 1], ['wheel_main_R', 2]];
  const WHEELS = ['wheel_nose', 'wheel_main_L', 'wheel_main_R'];
  // the stowed gear is hidden by its meshes (../stowed.js), not by these nodes: the lamps' sprites hang under gear_nose
  const noseLeg = stowedParts(gltfScene, ['gear_nose']), mainLegs = stowedParts(gltfScene, ['gear_main_L', 'gear_main_R']);
  const NO_ENGINE = {};
  const EMPTY = [];
  let compArr = EMPTY;
  const TRAVEL = 0.26;                       // metres of oleo stroke over gearCompression 0..1 (estimate)
  const SHRINK = 0.07;                       // m: the main struts pull in while they fold (fitted: the wheel clears the upper skin)
  const strutOff = (i) => (clamp(num(compArr[i], 0.35), 0, 1) - 0.35) * TRAVEL;   // + = compressed (wheel up)
  const setS = (n, on, gain = 1) => {
    const sp = sprites[n];
    if (sp) { sp.visible = on && gain > 0.01; sp.material.opacity = gain; sp.scale.setScalar(sp.userData.base * (0.6 + 0.4 * gain)); }
  };

  let shadowFix = 0;
  function update(dt, v) {
    dt = clamp(num(dt, 0.016), 0, 0.1);
    fixScreenUV();
    if (shadowFix < 3) {        // the app enables castShadow on every mesh after createRig(): undo it for glass/FX
      shadowFix++;
      for (const m of noShadow) { m.castShadow = false; m.receiveShadow = false; }
      // Cockpit lighting is baked. The exterior shadow map stripes these centimetre-scale surfaces.
      for (const m of bakedInterior) m.receiveShadow = false;
    }
    st.t += dt;
    const k = 1 - Math.exp(-dt * 12);
    const ail = clamp(num(v.aileron), -1, 1), ele = clamp(num(v.elevator), -1, 1), rud = clamp(num(v.rudder), -1, 1);
    const flaps = clamp(num(v.flaps), 0, 1), sb = clamp(num(v.speedbrake), 0, 1);
    st.sb += (sb - st.sb) * k;
    st.flap += (flaps - st.flap) * (1 - Math.exp(-dt * 4));
    // ailerons (+ = TE down about local X)
    const sbA = st.sb * 30 * D2R;
    rotX('ctl_aileron_R', (-ail * MAX.aileron) * D2R - sbA);
    rotX('ctl_aileron_L', (ail * MAX.aileron) * D2R - sbA);
    // flaperons: flaps + roll + speedbrake (down)
    const fl = st.flap * MAX.flaperonFlap + st.sb * 32;
    rotX('ctl_flaperon_R', (fl - ail * MAX.flaperonRoll) * D2R);
    rotX('ctl_flaperon_L', (fl + ail * MAX.flaperonRoll) * D2R);
    // stabilators (pitch + differential roll); nose-up = TE up = negative
    const buf = clamp(num(v.buffet), 0, 1) * 0.8 * Math.sin(st.t * 41) * Math.sin(st.t * 17.3);
    // (+ = trailing edge down)
    rotX('ctl_stabilator_R', Math.min(MAX.stabDown, -ele * MAX.stab - ail * MAX.stabRoll + buf) * D2R);
    rotX('ctl_stabilator_L', Math.min(MAX.stabDown, -ele * MAX.stab + ail * MAX.stabRoll - buf) * D2R);
    // rudders (hinge axis points up: + = TE to the right = yaw to the right) + toe-out speedbrake
    const rs = st.sb * 25;
    rotX('ctl_rudder_R', clamp(rud * MAX.rudder + rs, -MAX.rudder, MAX.rudder) * D2R);
    rotX('ctl_rudder_L', clamp(rud * MAX.rudder - rs, -MAX.rudder, MAX.rudder) * D2R);
    // LEF: droop with AoA / flaps (negative = LE down). VisualState.aoa is in radians.
    const aoaDeg = num(v.aoa) / D2R;
    const lef = clamp(Math.max(st.flap * 0.8, (aoaDeg - 4) / 16), 0, 1) * MAX.lefDroop;
    rotX('ctl_lef_R', -lef * D2R);
    rotX('ctl_lef_L', -lef * D2R);

    // ---- TVC nozzles
    const tvcT = clamp(num(v.tvc && v.tvc.pitch), -1, 1);
    st.tvc += (tvcT - st.tvc) * (1 - Math.exp(-dt * 8));
    const eng = v.engines || EMPTY;
    for (let i = 0; i < 2; i++) {
      const e = eng[i] || eng[0] || NO_ENGINE;
      const ab = clamp(num(e.afterburner), 0, 1);
      const thr = clamp(num(e.throttle, num(e.n1)), 0, 1);
      // nozzle area: open at idle, closes toward MIL, opens wide in AB
      const openT = Number.isFinite(e.nozzle) && e.nozzle > 0 ? e.nozzle : clamp(0.55 - thr * 0.55, 0, 0.55) + ab * 0.9;
      st.open[i] += (clamp(openT, 0, 1.2) - st.open[i]) * (1 - Math.exp(-dt * 5));
      st.ab[i] += (ab - st.ab[i]) * (1 - Math.exp(-dt * (ab > st.ab[i] ? 10 : 6)));
      const open = st.open[i] * MAX.nozzleOpen;
      const vec = st.tvc * MAX.tvc;
      rotX(FLAP_U[i], (-vec - open) * D2R);
      rotX(FLAP_L[i], (-vec + open) * D2R);
      // nozzle heat: nothing near idle (N1 .68–.70), a dull red at high dry thrust, bright yellow-orange with afterburner
      const g = glow[i], lvl = st.ab[i], n1 = clamp(num(e.n1, thr), 0, 1);
      if (g) g.material.emissiveIntensity = 0.45 * clamp((n1 - 0.74) / 0.2, 0, 1) + 1.8 * lvl;
      const flame = plumes[i], u = flame.material.uniforms;
      flame.visible = lvl > 0.01 && view !== 'cockpit';
      if (flame.visible) {
        flame.rotation.x = -vec * D2R;     // the jet follows the vectored flaps (TE up -> jet up)
        u.uTime.value = st.t + i * 1.37;
        u.uAB.value = lvl;
      }
    }
    abLight.intensity = 20 * (st.ab[0] + st.ab[1]) * (0.9 + 0.1 * Math.sin(st.t * 40));

    // ---- landing gear sequence (0 = up, 1 = down)
    const gear = clamp(num(v.gear, 1), 0, 1);
    if (gear !== st.gear) st.handleUp = gear < st.gear;             // the handle moves first: read it from the direction
    st.gear = gear;
    const doorsNose = sstep(0.0, 0.22, gear);                       // nose doors stay open when down
    const leg = sstep(0.2, 0.85, gear);
    const mainDoor = sstep(0.0, 0.2, gear);          // main doors hang open while the gear is down (F-22)
    rotX('gear_door_nose_R', -doorsNose * MAX.noseDoor * D2R);
    rotX('gear_door_nose_L', doorsNose * MAX.noseDoor * D2R);
    rotX('gear_door_main_R', -mainDoor * MAX.mainDoor * D2R);
    rotX('gear_door_main_L', mainDoor * MAX.mainDoor * D2R);
    // the stowed legs lie inside their closed doors and are hidden with the last gap
    noseLeg.set(gear < 0.004);
    mainLegs.set(gear < 0.004);
    rotX('gear_nose', (1 - leg) * MAX.noseGear * D2R);
    rotX('gear_nose_brace', (leg - 1) * MAX.noseBrace * D2R);       // folds against the leg
    rotX('gear_main_L', (1 - leg) * MAX.mainGear * D2R);
    rotX('gear_main_R', (1 - leg) * MAX.mainGear * D2R);
    // the strut plates lie in the skin with the gear up and turn about the same axis as their legs
    rotX('gear_door_strut_L', -leg * MAX.mainGear * D2R);
    rotX('gear_door_strut_R', -leg * MAX.mainGear * D2R);
    // strut travel: gearCompression 0 = fully extended, 0.35 = static load (modelled pose), 1 = bottomed
    compArr = v.gearCompression || EMPTY;
    const ws = num(v.wheelSpeed);
    const ns = pivots.gear_nose_steer;
    if (ns) {
      ns.o.position.copy(ns.restPos).addScaledVector(noseUp, strutOff(0));
      q.setFromAxisAngle(X_AXIS, -clamp(num(v.steer), -1.3, 1.3));
      ns.o.quaternion.copy(ns.rest).multiply(q);
    }
    for (let k = 0; k < MAIN_WHEELS.length; k++) {
      const p = pivots[MAIN_WHEELS[k][0]];
      if (p) { p.o.position.copy(p.restPos); p.o.position.y += leg * strutOff(MAIN_WHEELS[k][1]) + (1 - leg) * SHRINK; }
    }
    for (const n of WHEELS) {
      if (!pivots[n]) continue;
      wheelAngle[n] -= (ws / (wheelR[n] || 0.4)) * dt;
      wheelAngle[n] %= Math.PI * 2;
      rotX(n, wheelAngle[n]);
    }

    // ---- canopy
    const can = clamp(num(v.canopy), 0, 1);
    st.canopy += (can - st.canopy) * (1 - Math.exp(-dt * 6));
    rotX('canopy', st.canopy * MAX.canopy * D2R);

    // ---- cockpit controls follow the inputs: stick aft = nose up, stick right = roll right, right pedal ahead = yaw right
    if (view === 'cockpit') {
      if (pivots.cockpit_stick) {
        q.setFromEuler(stickEuler.set(ele * 0.2, 0, -ail * 0.2));
        pivots.cockpit_stick.o.quaternion.copy(pivots.cockpit_stick.rest).multiply(q);
      }
      const e0 = eng[0] || NO_ENGINE;
      const thr0 = clamp(num(e0.throttle ?? e0.n1), 0, 1);
      rotX('cockpit_throttle', (-(thr0 - 0.5) * 36 - clamp(num(e0.afterburner), 0, 1) * 6) * D2R);
      rotX('cockpit_pedal_R', rud * 0.2);
      rotX('cockpit_pedal_L', -rud * 0.2);
      st.lever += ((st.handleUp ? 1 : 0) - st.lever) * k;
      rotX('cockpit_gear', -st.lever * 0.95);              // modelled in DN
      if (arms) arms();
      if (parts) parts.update();
    }

    // ---- lights
    const L = v.lights || NO_ENGINE;
    const nav = !!L.nav, strobe = !!L.strobe, beacon = !!L.beacon;
    const tt = st.t;
    setS('light_nav_L', nav); setS('light_nav_R', nav); setS('light_tail', nav);
    const sp = tt % 1.3;
    const sflash = strobe && (sp < 0.05 || (sp > 0.14 && sp < 0.19)) ? 1 : 0;
    setS('light_strobe_L', sflash > 0, sflash); setS('light_strobe_R', sflash > 0, sflash);
    const bp = (tt + 0.4) % 1.0;
    const bflash = beacon ? Math.max(0, 1 - bp / 0.35) : 0;
    setS('light_beacon_top', bflash > 0.01, bflash); setS('light_beacon_bottom', bflash > 0.01, bflash * 0.9);
    const gearDown = leg > 0.95;
    setS('light_landing', !!L.landing && gearDown); setS('light_taxi', !!L.taxi && gearDown);
    spot.intensity = (L.landing && gearDown) ? 410 : (L.taxi && gearDown ? 120 : 0);
    for (const o of formationMeshes) o.material.emissiveIntensity = nav ? dark ? NIGHT_SKIN.glow : 0.27 : 0;
    dark?.(nav, Math.max(...st.ab), dt, clamp(num((v.engines?.[0] || NO_ENGINE).n1), 0, 1));
  }

  // cockpit view: the detailed interior (when attached) replaces interior_lite; the pilot figure is never shown inside
  function applyView() {
    const inside = view === 'cockpit';
    for (const mesh of glassMeshes) mesh.material = inside ? interiorGlass : exteriorGlass;
    const detailed = !!(interior && interior !== interiorLite);
    if (detailed) interior.visible = inside;
    if (interiorLite) interiorLite.visible = !(inside && detailed);
    if (pilot) pilot.visible = !inside;
  }

  function setView(vw) {
    if (vw === view) return;
    view = vw;
    applyView();
  }

  /** CONTRACTS-SF.md §6.2.1: add the detailed cockpit GLB (root node 'interior', same frame as the exterior). */
  function attachCockpit(cockpitScene) {
    if (!cockpitScene) return;
    object.add(cockpitScene);
    cockpitScene.updateMatrixWorld(true);
    interior = cockpitScene.getObjectByName('interior') || cockpitScene;
    cockpitScene.traverse((o) => { if (o.isMesh && o.name.startsWith('screen_')) { screens[o.name] = o; o.castShadow = false; } });
    for (const n of COCKPIT_PARTS) {
      const o = interior.getObjectByName(n);
      if (o) pivots[n] = { o, rest: o.quaternion.clone(), restPos: o.position.clone() };
    }
    setupHudGlass(cockpitScene);
    arms = bindArms(interior);
    parts = batchParts(interior, movingParts(interior, COCKPIT_PARTS));
    collectNoShadow();
    shadowFix = 0;
    cockpitReady = true;
    applyView();
  }

  /** The host's cabin light: daylight through the canopy. At night the cockpit has lamps of its own (night.js); without them (WebGPU) this light stands for all. */
  const DAY = new THREE.Color(0xfff6ea), NIGHT = new THREE.Color(0x8fd0d2);
  const LIT = new THREE.Color().setRGB(...NVIS_GREEN).multiplyScalar(0.7);      // (the light behind the white keys)
  let burn = null, keys = null;
  function illuminateCockpit(light, night) {
    if (light !== lightAt) {
      light.position.copy(eye.pilot);
      light.position.y += 0.28;
      light.position.z += 0.14;
      lightAt = light;
    }
    const inside = view === 'cockpit', t = clamp(num(night), 0, 1);
    light.intensity = inside ? 2.7 - (burn ? 2.7 : 1.3) * t : 0;
    burn?.(t);
    if (!inside) return;
    light.color.copy(DAY).lerp(NIGHT, t);
    for (const m of bakedInterior) {
      m.material.emissiveIntensity = 1 - 0.35 * t;
      if (burn) m.material.emissive.copy(keys ??= m.material.emissive.clone()).lerp(LIT, t);
    }
  }

  // shadow casters: each rigid group (the airframe, every moving node's own parts, every part the rig shows and hides) casts
  // through one shadow-only proxy (../../core/shadow-proxy.js) instead of one draw per mesh and cascade; ?acshadow=0 keeps
  // every mesh casting (A/B). Built by the host once it has set the meshes' shadow flags (src/app/main.js setupShadows →
  // rig.shadowProxies(); once, none while shadows are off), which is before the first update: the glass / FX flags are
  // undone here first (a mesh that stops casting later would stand its group down for good). The stowed gear stands its
  // groups down while hidden.
  let shadowProxies = null;
  if (typeof location === 'undefined' || new URLSearchParams(location.search).get('acshadow') !== '0') shadowProxies = () => {
    for (const m of noShadow) { m.castShadow = false; m.receiveShadow = false; }
    const moving = new Set(Object.values(pivots).map((p) => p.o));
    const toggles = new Set([interior, interiorLite, pilot].filter(Boolean));   // (interior: a legacy single-GLB one; the attached cockpit is outside gltfScene)
    const made = rigidShadowProxies(gltfScene, { moving, toggles });
    if (made.length) shadowProxies = null;
    return made;
  };

  applyView();
  return {
    object, eye, contacts, screens, bounds, update, setView, attachCockpit, illuminateCockpit,
    /** On a night page, before attachCockpit. */
    nightCockpit(cabin) { burn = nightCockpit(cabin, { object, eye }, LAMPS); },
    canopyInside: [interiorGlass],
    get cockpitReady() { return cockpitReady; },
    shadowProxies: () => (shadowProxies ? shadowProxies() : []),
    /** A night page: the air and the afterburners light the skin, the strips burn as they do at night. Once, after the livery. */
    nightLamps() { if (webglHost()) dark = nightSkin(object, NIGHT_SKIN, [sprites.light_nav_L, sprites.light_nav_R, sprites.light_tail]); },
  };
}

// F-4E 2020 Terminator: model definition and runtime rig. Meshes, pivots and paints: blender/aircraft/f4 (make_all.sh).
// Every moving node has its origin on the hinge and its local +X along it; 0 = neutral. About a hinge that points right a
// positive angle moves a trailing edge down; the rudder's points up (+ = trailing edge right). How far doors, legs, struts
// and links move is in the nodes' userData (blender/aircraft/f4/airframe.py pose() is the same schedule for the pictures).
// Data and sources: docs/aircraft/f4-veri.md.
import * as THREE from 'three';
import { exhaust } from '../airshow-rig.js';
import { singlePassFlatGlass } from '../glass.js';
import { stowedParts } from '../stowed.js';
import { batchParts } from '../cockpit-parts.js';
import { nightSkin } from '../night-skin.js';
import { rigidShadowProxies, webglHost } from '../../core/shadow-proxy.js';
import { livingCockpit } from './cockpit.js';
import { cabinLight, nightCockpit } from '../cockpit-night.js';
import { NIGHT } from './night.js';

const ROOT = new URL('../../../', import.meta.url).href;
export const model = {
  url: ROOT + 'assets/aircraft/f4/f4.glb',
  lodUrl: ROOT + 'assets/aircraft/f4/f4_lod.glb',
  cockpitUrl: ROOT + 'assets/aircraft/f4/f4_cockpit.glb',      // front cockpit, in the exterior's frame
  displays: { screen_hud: 'f4.hud', screen_mfd_L: 'f4.mfd', screen_rwr: 'f4.rwr', screen_instruments: 'f4.instruments' },
  thumbnail: ROOT + 'renders/aircraft/f4/thumb.jpg',
  liveriesUrl: ROOT + 'assets/aircraft/f4/liveries.json',
};

const D2R = Math.PI / 180;
// travel, degrees (T.O. 1F-4E-1): ailerons 1 up / 30 down with the spoilers 45 up on the other wing; stabilator 21 leading
// edge down / 7 up; rudder 30; flaps 30, one position; the nozzle feathers' 5: estimate
const MAX = { aileronUp: 1, aileronDown: 30, spoiler: 45, stabUp: 21, stabDown: 7, rudder: 30, flap: 30, petal: 5 };
const SLATS = { out: 4.6, in: 3.6, time: 1.5 };                // degrees of AoA (11.5 and 10.5 units); seconds: estimate
const PETALS = 24, THRUST_AXIS = (5.25 + .565) * D2R;          // nozzles point down against the fuselage, which sits nose up
const HIDE = ['strip_fin', 'pod', 'centre_tank', 'parts_2020', 'chaff'];     // (what a paint may hide, liveries.json)
// The drag chute is a picture only, the flight model has none: out after the nose wheel is down with the levers back, below
// its 200 kt; dropped at taxi speed, when the levers go forward again or after a second in the air. m/s and seconds: only the
// 200 kt are published, the others are estimates
const CHUTE = { fastest: 103, slowest: 14, open: 1.6 };

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const approach = (cur, to, step) => cur + clamp(to - cur, -step, step);

let glowMap = null;
function glow(node, color, size) {
  if (!node) return null;
  if (!glowMap) {
    const n = 48, data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      const r = 4 * (((i % n + .5) / n - .5) ** 2 + ((Math.floor(i / n) + .5) / n - .5) ** 2);
      data.set([255, 255, 255, 255 * clamp(Math.exp(-34 * r) + .3 * Math.exp(-5 * r) - .003)], 4 * i);
    }
    glowMap = new THREE.DataTexture(data, n, n);
    glowMap.magFilter = glowMap.minFilter = THREE.LinearFilter;
    glowMap.needsUpdate = true;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  s.visible = false;
  s.renderOrder = 10;
  node.add(s);
  return s;
}

// The cheap clear glass of the F-16 and NF-5 (same shader, same program).
function canopyGlass() {
  const m = new THREE.MeshPhysicalMaterial({
    name: 'canopy_glass_rt', color: new THREE.Color(.16, .18, .20), metalness: 0, roughness: .035, transparent: true, opacity: .2, depthWrite: false,
    side: THREE.DoubleSide, specularColor: new THREE.Color(1, 1, 1), specularIntensity: 1, ior: 1.6, envMapIntensity: 1.4,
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
  return m;
}

/** The 2 × 24 nozzle feathers from the one in the file, in one draw. Returns set(left, right): opening 0..1. */
function feathers(root, petal, centres) {
  if (!petal?.isMesh || centres.some((c) => !c)) return () => {};
  const mesh = new THREE.InstancedMesh(petal.geometry, petal.material.clone(), 2 * PETALS);      // (a material of its own: one shader each)
  mesh.name = 'petals';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const axis = Z.clone().applyAxisAngle(X, THRUST_AXIS), home = centres[1].clone(), rest = petal.quaternion.clone();
  const place = [], at = new THREE.Vector3().subVectors(petal.position, home), tint = new THREE.Color();
  for (let i = 0; i < 2 * PETALS; i++) {
    const turn = new THREE.Quaternion().setFromAxisAngle(axis, (i % PETALS) * 2 * Math.PI / PETALS);
    place.push([at.clone().applyQuaternion(turn).add(centres[i < PETALS ? 0 : 1]), turn.multiply(rest)]);
    const k = .82 + .36 * ((i * .61803) % 1), warm = ((i * .3247) % 1 - .5) * .12;       // no two feathers have burnt alike
    mesh.setColorAt(i, tint.setRGB(k * (1 + warm), k, k * (1 - warm)));
  }
  petal.visible = false;
  root.add(mesh);
  const last = [-1, -1], m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  return (...open) => {
    for (let e = 0; e < 2; e++) {
      if (Math.abs(open[e] - last[e]) < .004) continue;
      last[e] = open[e];
      for (let i = e * PETALS; i < (e + 1) * PETALS; i++) {
        mesh.setMatrixAt(i, m.compose(place[i][0], q.setFromAxisAngle(X, open[e] * MAX.petal * D2R).premultiply(place[i][1]), one));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

/** Its light at night (../night-skin.js). T.O. 1F-4E-1 p. 1-62: no lamp shines on the aircraft; besides the position lights a second red / green
 *  pair at the trailing edge of the wing tips (join-up lights), and after T.O. 1F-4-776 electroluminescent strips on the wing tips, the fin, the middle and
 *  the front of the fuselage: green, the left wing tip's red. */
export const NIGHT_SKIN = {
  type: 'f4', skin: /^skin(_lod)?$/, leave: /^(navlens|lamp_|canopy|formation|int_|ck_|pl_)/,
  look: { paint: .30, edge: .5, metal: .9 },                 // (matt camouflage: seen by its paint, not by its sheen; its nozzles are in the same material)
  burner: { at: [.58, -.42, 6.6], power: 12, exit: [.58, -.34, 5.12, .44] },
  strips: { name: 'formation', red: -5 },                     // (all that lies left of this)
  join: [[-5.86, -.04, 4.05, 0xff2a1a], [5.86, -.04, 4.05, 0x2aff5a]],
};

export function createRig(scene) {
  const object = new THREE.Group();
  object.name = 'F4_rig';
  object.add(scene);
  object.updateMatrixWorld(true);
  const nodes = {};
  scene.traverse((o) => { if (o.name) nodes[o.name] ??= o; });
  const world = (name) => nodes[name].getWorldPosition(new THREE.Vector3());
  const q = new THREE.Quaternion(), p = new THREE.Vector3();

  const part = (name) => {
    const node = nodes[name];
    return node && { name, node, rest: node.quaternion.clone(), at: node.position.clone(), data: node.userData };
  };
  const turn = (a, angle) => { if (a) a.node.quaternion.copy(a.rest).multiply(q.setFromAxisAngle(X, angle)); };
  const parts = (test) => Object.keys(nodes).filter((n) => test(nodes[n].userData, n)).map(part);

  // ---- what moves
  const pair = (name) => [part(name + '_L'), part(name + '_R')];
  const ailerons = pair('ctl_aileron'), flaps = pair('ctl_flap'), stabs = pair('ctl_stabilator'), brakes = pair('ctl_speedbrake'), aux = pair('ctl_aux_door');
  const rudder = part('ctl_rudder'), hook = part('ctl_hook');
  const spoilers = ['L', 'R'].map((s) => parts((_, n) => n.startsWith('ctl_spoiler_' + s)));
  const slats = parts((_, n) => n.startsWith('ctl_slat_'));
  const canopies = [part('canopy'), part('canopy_rear')];
  const legs = parts((d) => d.retract_angle !== undefined), doors = parts((d) => d.sequence !== undefined), folding = parts((d) => d.fold_angle !== undefined);
  const slides = ['nose', 'main_L', 'main_R'].map((n) => {
    const s = part('slide_' + n);
    return s && { ...s, links: [part(`link_${n}_u`), part(`link_${n}_l`)], axis: Y.clone().applyQuaternion(s.rest) };
  });
  const jacks = parts((d) => d.aim !== undefined).map((a) => ({ ...a, to: nodes[a.data.aim] })).filter((a) => a.to);
  const wheels = parts((d) => d.radius !== undefined).map((w) => ({ ...w, angle: 0 }));
  // (the doors on the legs close their part of the wells: they stay. The stand-in's hang on empty legs, which hide them when hidden)
  const legDoors = ['gear_door_nose_fwd', ...['L', 'R'].flatMap((s) => [`gear_door_main_${s}_strut`, `gear_door_main_${s}_wheel`])].map((n) => part(n)).filter(Boolean);
  const onDoor = (o) => { while (o && !o.name.startsWith('gear_door')) o = o.parent; return !!o; };
  const stowed = stowedParts(scene, ['gear_nose', 'gear_main_L', 'gear_main_R', 'brace_nose', 'brace_main_L', 'brace_main_R'], (o) => !o.userData.placeholder && !onDoor(o));
  const petals = feathers(scene, nodes.petal_2_00, ['nozzle_1', 'nozzle_2'].map((n) => nodes[n]?.position));

  // ---- chute: out of its door in the tail cone
  const chuteDoor = part('chute_door'), chute = part('chute');
  if (chute) chute.node.visible = false;

  // ---- fixed points
  const eye = { pilot: world('eye_pilot') };
  const contacts = ['nose', 'main_L', 'main_R'].map((n) => ({ name: 'contact_' + n, position: world('contact_' + n), kind: n === 'nose' ? 'nose' : 'main' }));
  if (chute) scene.remove(chute.node);                        // (not part of the aircraft's size)
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3());
  if (chute) scene.add(chute.node);
  const bounds = { length: size.z, span: size.x, height: size.y, radius: size.length() / 2 };

  // ---- glass, lenses, formation strips
  const glass = [], nav = [];
  let lamp = null, formation = null;
  singlePassFlatGlass(scene);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const list = [].concat(o.material).map((m) => {
      if (m.name === 'canopy_glass') { glass.push(o); o.renderOrder = 5; return canopyGlass(); }
      if (m.name === 'lamp_lens') { lamp = m; m.emissive = new THREE.Color(1, .95, .85); m.emissiveIntensity = 0; }
      if (m.name === 'formation') { formation = m; m.emissive = new THREE.Color(.62, .85, .30); m.emissiveIntensity = 0; }
      if (m.name?.startsWith('navlens_')) {
        m.emissive = new THREE.Color(...{ red: [1, .06, .03], green: [.1, 1, .3], white: [1, .97, .9] }[m.name.slice(8)]);
        m.emissiveIntensity = 0;
        nav.push(m);
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? list : list[0];
  });

  // ---- the moving parts that are always to be seen, in one draw: their nodes go on turning, empty (the gear is not among
  // them, it is hidden when up; nor is the stand-in, whose few parts live for seconds)
  const loose = [...ailerons, ...flaps, ...stabs, ...brakes, ...aux, rudder, hook, ...spoilers.flat(), ...slats, ...canopies, ...doors, ...legDoors, chuteDoor, part('ctl_refuel_port')].filter(Boolean).map((a) => a.node);
  const skins = [], coats = new Map();
  for (const n of loose) n.traverse((o) => { if (o.isMesh && o.material.name === 'skin' && !o.userData.lod && !o.userData.placeholder && !skins.includes(o)) skins.push(o); });
  for (const o of skins) o.material = coats.get(o.material) ?? coats.set(o.material, o.material.clone()).get(o.material);
  const moving = batchParts(scene, skins);

  // ---- lights: position lights at the wing tips and the fin, three white ones flush in the fuselage, the red anti-collision
  // light in the leading edge of the fin; landing and taxi light on the nose leg and its door
  const steady = [glow(nodes.light_nav_L, 0xff2a1a, .42), glow(nodes.light_nav_R, 0x2aff5a, .42), glow(nodes.light_tail, 0xfff4e0, .34),
    ...['top', 'bottom_L', 'bottom_R'].map((n) => glow(nodes['light_strobe_' + n], 0xfff4e0, .26))].filter(Boolean);
  const beacon = glow(nodes.light_beacon, 0xff3020, 1.3);
  const landing = glow(nodes.light_landing, 0xfff4e0, .55), taxi = glow(nodes.light_taxi, 0xfff4e0, .42);
  const beam = new THREE.SpotLight(0xfff2dd, 0, 600, 14 * D2R, .45, 1.6);     // (one for both: their number must not change)
  beam.castShadow = false;
  beam.target.position.set(0, -1.2, -30);
  beam.position.set(0, contacts[0].position.y + 1.0, -8.75);   // (ahead of the gun fairing, whose underside it would light up)
  beam.target.position.add(beam.position);
  object.add(beam, beam.target);

  for (const n of ['nozzle_1', 'nozzle_2']) nodes[n]?.quaternion.setFromAxisAngle(X, THRUST_AXIS);
  const flames = exhaust((n) => nodes[n], { radius: .46, throat: .37, depth: .55 });

  const st = { t: 0, view: 'exterior', slat: 0, slatOut: false, speed: 0, flown: 0, air: 0, chute: 0, chuteAge: 0, dropped: 0, behind: 0, petal: [0, 0] };
  const inverse = new THREE.Matrix4();

  function gearPose(g, air, v) {
    const swing = 1 - smooth(.18, .92, g);                    // 1 = in the well
    for (const a of legs) turn(a, a.data.retract_angle * swing);
    for (const a of folding) turn(a, a.data.fold_angle * swing);
    for (const a of doors) turn(a, a.data.open_angle * (a.data.sequence === 'early' ? smooth(0, .22, g) : 1 - swing));
    for (const a of aux) if (a) turn(a, a.data.open_angle * smooth(0, .3, g));
    slides.forEach((s, i) => {
      if (!s) return;
      const c = v.gearCompression?.[i] ?? (air ? 0 : .35);     // 0 hanging, 0.35 standing, 1 bottomed
      const travel = c < .35 ? -s.data.extend * (1 - c / .35) : s.data.bottom * (c - .35) / .65;
      const d = s.data.shrink * swing + travel * (1 - swing);
      s.node.position.copy(s.at).addScaledVector(s.axis, d);
      const steer = i ? 0 : -(v.steer ?? 0);
      s.node.quaternion.copy(s.rest);
      if (!i) s.node.quaternion.premultiply(q.setFromAxisAngle(s.axis, steer));
      s.links.forEach((l, k) => {
        if (!l) return;
        const L = Math.abs(l.data.link), h = l.data.half;
        turn(l, (Math.asin(clamp((h - d / 2) / L, -1, 1)) - Math.asin(h / L)) * Math.sign(l.data.link));
        if (!i && !k) {                                       // the upper nose link swivels with the wheels
          q.setFromAxisAngle(s.axis, steer);
          l.node.quaternion.premultiply(q);
          l.node.position.copy(l.at).sub(s.at).applyQuaternion(q).add(s.at);
        }
      });
    });
    // the two halves of each retraction jack point at each other
    for (const a of jacks) a.node.quaternion.copy(a.rest);
    for (const a of jacks) a.to.updateWorldMatrix(true, false);
    const aim = jacks.map((a) => {
      a.node.updateWorldMatrix(true, false);
      const t = p.setFromMatrixPosition(a.to.matrixWorld).applyMatrix4(inverse.copy(a.node.matrixWorld).invert());
      return Math.atan2(t.y, -t.z) - a.data.aim_rest;
    });
    jacks.forEach((a, i) => turn(a, aim[i]));
  }

  function chutePose(dt, v, wheels, ground) {
    if (!chute) return;
    // (the wheels run down in the air and spin up in one frame on touching down: a jump of the airspeed is a new flight)
    const lever = v.engines?.[0]?.throttle ?? 0, through = v.airspeed ?? wheels, speed = ground ? wheels : through;
    if (Math.abs(through - st.speed) > 25) st.chute = st.flown = 0;
    st.speed = through;
    st.air = ground ? 0 : st.air + dt;
    st.flown = !ground ? Math.min(st.flown + dt, 10) : speed < CHUTE.slowest ? 0 : st.flown;
    // (loads: a stand-in with stiff legs holds its struts and tells apart what the wheels carry, rigStandIn in aircraft-lod.js)
    if (!ground && st.flown > 4) st.chute = 0;
    else if (ground && !st.chute && st.flown > 4 && speed > CHUTE.slowest + 8 && speed < CHUTE.fastest && lever < .3 && ((v.loads ?? v.gearCompression)?.[0] ?? 0) > .05) {
      st.chute = 1; st.chuteAge = st.dropped = st.behind = st.flown = 0;
    } else if (st.chute === 1 && (speed < CHUTE.slowest || lever > .7 || st.air > 1)) st.chute = 2;
    st.chuteAge += dt;
    turn(chuteDoor, st.chute ? chuteDoor.data.open_angle * smooth(0, .35, st.chuteAge) : 0);
    const out = st.chute ? smooth(.2, .8, st.chuteAge) : 0, full = smooth(.6, CHUTE.open, st.chuteAge);
    if (st.chute === 2) st.dropped += dt;
    chute.node.visible = out > 0 && st.dropped < 5;
    if (!chute.node.visible) return;
    const fall = smooth(0, 1.2, st.dropped), t = st.t, breathe = 1 + .035 * Math.sin(t * 7.3) * full;
    const width = (.10 + .90 * full) * breathe * (1 - .65 * fall);
    chute.node.scale.set(width, width * (1 - .6 * fall), (.35 + .65 * out) * (2 - breathe));
    // it swings behind the aircraft, sinks as the speed goes, and once let go stays behind on the runway
    const sag = .10 * smooth(45, 14, speed);
    chute.node.quaternion.copy(chute.rest)
      .premultiply(q.setFromAxisAngle(X, .02 * Math.sin(t * 2.3) + sag)).premultiply(q.setFromAxisAngle(Y, .035 * Math.sin(t * 1.7 + 1)));
    if (st.chute === 2) st.behind += speed * dt;
    chute.node.position.copy(chute.at).add(p.set(0, -(chute.at.y - contacts[0].position.y - .5) * fall, st.behind));
  }

  let lastGear = '';
  function update(dt, v) {
    dt = Math.min(dt || 0, .1);
    st.t += dt;
    const t = v.time ?? st.t, ground = v.onGround ?? true, speed = v.wheelSpeed ?? 0;

    // ---- controls: roll to the right = right spoilers and aileron up, left aileron down
    const roll = clamp(v.aileron ?? 0, -1, 1), pitch = clamp(v.elevator ?? 0, -1, 1), flap = clamp(v.flaps ?? 0);
    [roll, -roll].forEach((r, i) => {
      turn(ailerons[i], (r > 0 ? r * MAX.aileronDown : r * MAX.aileronUp) * D2R);
      const up = Math.max(clamp(-r), clamp(v.spoilers ?? 0));
      for (const s of spoilers[i]) turn(s, s.data.open_angle * up);
      turn(flaps[i], flap * MAX.flap * D2R);
      turn(stabs[i], -(pitch > 0 ? pitch * MAX.stabUp : pitch * MAX.stabDown) * D2R);
      if (brakes[i]) turn(brakes[i], brakes[i].data.open_angle * clamp(v.speedbrake ?? 0));
    });
    turn(rudder, clamp(v.rudder ?? 0, -1, 1) * MAX.rudder * D2R);
    // the slats have two positions and open by themselves; with the flaps down they stay out
    const alpha = (v.aoa ?? 0) / D2R;
    st.slatOut = flap > .05 || (!ground && (st.slatOut ? alpha > SLATS.in : alpha > SLATS.out));
    st.slat = dt ? approach(st.slat, +st.slatOut, dt / SLATS.time) : +st.slatOut;
    for (const s of slats) turn(s, s.data.open_angle * st.slat);
    for (const c of canopies) if (c) turn(c, c.data.open_angle * clamp(v.canopy ?? 0));

    // ---- gear: only worked out when something of it moves
    const g = clamp(v.gear ?? 1), key = g <= 0 ? 'up' : g + '|' + (v.steer ?? 0).toFixed(3) + '|' + (v.gearCompression ?? []).map((c) => c.toFixed(3)).join() + ground;
    if (key !== lastGear) { lastGear = key; gearPose(g, !ground, v); }
    stowed.set(g <= 0);
    for (const w of wheels) {
      w.angle = (w.angle - speed / w.data.radius * dt) % (2 * Math.PI);
      turn(w, w.angle);
    }
    chutePose(dt, v, speed, ground);
    moving?.update();

    // ---- engines
    const e = v.engines ?? [];
    for (let i = 0; i < 2; i++) st.petal[i] = clamp(e[i]?.afterburner ?? 0);
    petals(...st.petal);
    flames(v, t, false);

    // ---- lights
    const L = v.lights ?? {}, down = g > .95;
    for (const s of steady) s.visible = !!L.nav;
    for (const m of nav) m.emissiveIntensity = L.nav ? 3 : 0;
    if (formation) formation.emissiveIntensity = L.nav ? st.night ? .62 : .13 : 0;
    if (st.night) { st.night(!!L.nav, Math.max(...st.petal), dt, clamp(e[0]?.n1 ?? 0)); for (const s of st.join) s.visible = !!L.nav; }
    if (beacon) beacon.visible = !!L.beacon && t % 1.0 < .12;
    const bright = down && !!L.landing, low = down && !!L.taxi;
    beam.intensity = bright ? 800 : low ? 260 : 0;
    if (landing) landing.visible = bright;
    if (taxi) taxi.visible = low;
    if (lamp) lamp.emissiveIntensity = bright || low ? 6 : 0;
    for (const m of glass) m.castShadow = false;              // (the host turns shadows on for every mesh)
    if (st.view === 'cockpit') cabin?.update(dt, v, st.chute === 1);
  }

  // ---- the front cockpit: a light one belongs to the exterior, the full one comes in its own file
  let cabin = null, interior = null;
  function applyView() {
    const inside = st.view === 'cockpit';
    if (nodes.pilot) nodes.pilot.visible = !inside;            // the figure would enclose the camera
    if (interior) interior.visible = inside;
    if (nodes.interior_lite) nodes.interior_lite.visible = !(inside && interior);
  }
  let burn = null;
  /** At night, on every frame: the lamps of night.js; by day the host's light as it always was. */
  function illuminateCockpit(light, night) {
    const t = clamp(night || 0, 0, 1), dials = rig.screens.screen_instruments?.material;
    cabinLight(light, t, st.view === 'cockpit', eye, NIGHT.fill, !!burn);
    burn?.(t);
    if (t && dials?.map) dials.color.setRGB(...NIGHT.dials);
  }
  function attachCockpit(file) {
    if (!file) return;
    interior = file.getObjectByName('interior') ?? file;
    scene.add(file);
    singlePassFlatGlass(file);
    cabin = livingCockpit(interior);
    cabin.parts?.update(true);
    Object.assign(rig.screens, cabin.screens);
    file.traverse((o) => { if (o.isMesh && [].concat(o.material).some((m) => m.transparent)) glass.push(o); });
    rig.cockpitReady = true;
    applyView();
  }

  // ---- shadows: what never moves casts through one mesh (../../core/shadow-proxy.js; ?acshadow=0: every mesh by itself).
  // The host calls this once, when it has set the meshes' shadow flags
  let cast = typeof location !== 'undefined' && new URLSearchParams(location.search).get('acshadow') === '0';
  function shadowProxies() {
    if (cast) return [];
    const apart = [...loose, ...[...legs, ...folding, ...jacks, ...wheels, ...slides.flatMap((s) => (s ? [s, ...s.links] : [])), chute].filter(Boolean).map((a) => a.node)];
    const made = rigidShadowProxies(scene, { moving: new Set(apart), toggles: new Set(['pilot', 'interior_lite', ...HIDE].map((n) => nodes[n]).filter(Boolean)) });
    cast = made.length > 0;
    return made;
  }

  const rig = {
    object, eye, contacts, screens: {}, bounds, nodes, stowed: [stowed], update, attachCockpit, illuminateCockpit, shadowProxies, cockpitReady: false,
    /** A night page, before attachCockpit: its own lamps light the cockpit. */
    nightCockpit(file) { burn = nightCockpit(file, rig, NIGHT); },
    setView(view) { st.view = view; applyView(); },
    /** A night page (../night-skin.js): the air's light, the afterburners; the join-up lights and the strips in their night colours. Once, after the livery. */
    nightLamps() {
      if (!webglHost()) return;
      st.join = NIGHT_SKIN.join.map(([x, y, z, c]) => { const s = glow(object, c, .36); s.position.set(x, y, z); return s; });
      st.night = nightSkin(object, NIGHT_SKIN, [...steady, ...st.join]);
    },
  };
  update(0, { gear: 1, engines: [{}, {}], lights: {} });
  return rig;
}

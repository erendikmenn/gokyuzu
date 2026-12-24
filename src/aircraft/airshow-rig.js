// Flight-only rig for the game's original airshow models. The offline builds put
// rigid groups at their pivots in the aircraft frame. No per-frame name lookups.
import * as THREE from 'three';
import { rigidShadowProxies, webglHost } from '../core/shadow-proxy.js';
import { nightSkin } from './night-skin.js';
import { bindArms } from './cockpit-arms.js';
import { nightCockpit } from './cockpit-night.js';

const X = [1, 0, 0], Y = [0, 1, 0];
const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
const empty = {};

function gradient(w, h, ink) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; ++y) for (let x = 0; x < w; ++x) {
    data.set(ink((x + .5) / w, (y + .5) / h), 4 * (y * w + x));
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };

function lighting(root, node) {
  const glow = gradient(48, 48, (u, v) => {
    const r = 4 * ((u - .5) ** 2 + (v - .5) ** 2);
    return [255, 255, 255, 255 * clamp(Math.exp(-34 * r) + .32 * Math.exp(-5 * r))];
  });
  function bulb(name, color, size) {
    const socket = node('light_' + name);
    if (!socket) return null;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ ...additive, color, map: glow }));
    sprite.scale.setScalar(size);
    sprite.visible = false;
    sprite.renderOrder = 12;
    socket.add(sprite);
    return sprite;
  }
  const red = 0xff3324, white = 0xfff7de;
  const navL = bulb('nav_L', red, .84), navR = bulb('nav_R', 0x43ff94, .84), tail = bulb('tail', white, .52);
  const beacon = bulb('beacon_top', red, 1.18), beaconLow = bulb('beacon_bottom', red, 1.18);
  const flashL = bulb('strobe_L', white, 1.35), flashR = bulb('strobe_R', white, 1.35);
  const landing = bulb('landing', white, 1.05);
  // Keep the light count stable even with the nose leg hidden. Vary intensity only.
  let beam;
  if (landing) {
    beam = new THREE.SpotLight(white, 0, 245, .23, .66, 1.64);
    beam.position.copy(node('light_landing').getWorldPosition(new THREE.Vector3()));
    beam.target.position.copy(beam.position).add(new THREE.Vector3(0, -.13, -3));
    root.add(beam, beam.target);
  }
  const run = (t, lights, down) => {
    const nav = !!lights.nav;
    if (navL) navL.visible = nav;
    if (navR) navR.visible = nav;
    if (tail) tail.visible = nav;
    const pulse = !!lights.beacon && t % 1.15 < .12;
    if (beacon) beacon.visible = pulse;
    if (beaconLow) beaconLow.visible = pulse;
    const phase = t % 1.36;
    const strobe = !!lights.strobe && (phase < .05 || (phase > .13 && phase < .18));
    if (flashL) flashL.visible = strobe;
    if (flashR) flashR.visible = strobe;
    if (beam) {
      beam.intensity = down ? (lights.landing ? 410 : lights.taxi ? 120 : 0) : 0;
      landing.visible = beam.intensity > 0;
    }
  };
  run.steady = [navL, navR, tail];
  return run;
}

// Afterburner and nozzle glow: the F-16's layered flame (f16/model.js) with all its layers in ONE geometry and one
// material, so an engine is one draw on every device. aFlame = kind (0 glow, 1 cone, 2 shock diamond), length or
// centre [m], gain, seed or index. The vertex shader stretches the cones and sizes the diamonds with the afterburner
// level, and folds away the layers that are off. Without afterburner only the dim glow inside the nozzle is drawn, and
// near idle nothing at all.
const FLAME_VS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aFlame; attribute vec3 aHot; attribute vec3 aCool;
  uniform float uTime; uniform float uAB;
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vPos; varying vec3 vFlame; varying vec3 vHot; varying vec3 vCool;
  void main() {
    vUv = uv; vPos = position; vFlame = aFlame.xzw; vHot = aHot; vCool = aCool;
    vec3 p = position;
    if (aFlame.x > 1.5) {
      float s = (0.8 + 0.25 * sin(uTime * 53.0 + aFlame.w * 1.7)) * (0.6 + 0.4 * uAB) * step(0.15 + 0.12 * aFlame.w, uAB);
      p = vec3(p.xy * s, aFlame.y * (0.78 + 0.22 * uAB) + p.z * step(0.001, s));
    } else if (aFlame.x > 0.5) {
      p.z = -0.12 + p.z * aFlame.y * (0.35 + 0.65 * uAB) * (0.94 + 0.08 * sin(uTime * 37.0 + aFlame.y));
      p *= step(0.004, uAB);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;
const FLAME_FS = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform float uTime; uniform float uAB; uniform float uGlow;
  varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vPos; varying vec3 vFlame; varying vec3 vHot; varying vec3 vCool;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    #include <logdepthbuf_fragment>
    float t = clamp(vUv.y, 0.0, 1.0);                      // 0 at the nozzle, 1 at the tail (glow: centre to rim, then the wall)
    float ang = abs(atan(vPos.x, vPos.y));                 // (from +pi to -pi the noise is another one: a seam along the underside)
    float n = noise(vec2(ang * 3.0 + vFlame.z, vPos.z * 2.2 - uTime * 18.0)) * 0.6 + noise(vec2(ang * 7.0, vPos.z * 5.0 - uTime * 31.0)) * 0.4;
    float a;
    if (vFlame.x > 0.5) {
      float facing = abs(dot(normalize(vN), normalize(vV)));  // thick in the middle, thin at the silhouette
      a = (0.25 + 0.75 * pow(facing, 1.3)) * pow(1.0 - t, 0.85) * (0.65 + 0.7 * n) * vFlame.y * sqrt(uAB);
    } else {
      a = pow(1.0 - t, 1.5) * (0.82 + 0.3 * n) * vFlame.y * uGlow;
    }
    vec3 col = mix(vHot, vCool, smoothstep(0.0, 0.8, t));
    if (vFlame.x < 0.5) col *= vec3(1.0, 0.5 + 0.5 * uAB, 0.35 + 0.65 * uAB);   // dry thrust: a dull red heat
    gl_FragColor = vec4(col * a, a);
  }`;

// Gain and colours of the shock diamonds: white at the nozzle, each one further out dimmer and more orange, so that the
// last ones sink into the flame instead of flying behind it as separate dots (as in f16/model.js).
const DIAMOND = [[1.9, 0xfffae0, 0xffd090], [1.25, 0xffeec4, 0xffbc70], [.75, 0xffd89a, 0xffa050], [.42, 0xffbe74, 0xff8438], [.22, 0xffa558, 0xff6c28]];

/** radius: exit radius [m]; throat / depth: radius and distance ahead of the exit of the dark face inside the nozzle. */
export function flameGeometry({ radius, throat, depth }) {
  const data = { position: [], normal: [], uv: [], aFlame: [], aHot: [], aCool: [] }, index = [];
  const layer = (nu, nv, flame, hot, cool, at) => {
    const base = data.position.length / 3, h = new THREE.Color(hot).toArray(), c = new THREE.Color(cool).toArray();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [r, z, nr, nz, v] = at(j / nv), q = i / nu * 2 * Math.PI, x = Math.cos(q), y = Math.sin(q);
      data.position.push(x * r, y * r, z);
      data.normal.push(x * nr, y * nr, nz);
      data.uv.push(0, v);
      data.aFlame.push(...flame);
      data.aHot.push(...h);
      data.aCool.push(...c);
      if (i < nu && j < nv) {
        const k = base + j * (nu + 1) + i;
        index.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1);
      }
    }
  };
  const geo = new THREE.BufferGeometry();
  // Lengths grow slower than the nozzle, so a wide exit does not make a comet tail.
  const s = radius / .44, long = Math.sqrt(s);
  layer(24, 2, [0, 0, 1, 9.9], 0xff7a30, 0xff3a08, v => [throat * v, -depth, 0, 1, .34 * v]);
  layer(24, 2, [0, 0, .8, 5.2], 0xff7a30, 0xff3a08, v => [throat + (radius - throat) * v, -depth * (1 - v), -1, 0, .34 + .66 * v]);
  geo.userData.glow = index.length;
  const cone = (r0, r1, len, gain, seed, hot, cool) => layer(24, 3, [1, len * long, gain, seed], hot, cool,
    v => [s * (r0 + (r1 - r0) * v), v, 1, (r0 - r1) / len, v]);
  cone(.42, .16, 4.4, .75, 1.3, 0xff8a3a, 0xb03a10);
  cone(.34, .08, 3, 1.05, 4.1, 0xffc070, 0xff6a20);
  cone(.25, .04, 2.2, 1.4, 7.7, 0xfff0d8, 0xffb070);
  for (let i = 0; i < 5; i++) {
    const r = s * (.15 - i * .017), l = long * (.42 - i * .03);
    layer(12, 6, [2, long * (.36 + i * .55), DIAMOND[i][0], i], DIAMOND[i][1], DIAMOND[i][2], v => {
      const q = Math.PI * v;
      return [r * Math.sin(q) ** .9, (v - .5) * l, Math.sin(q), -Math.cos(q), v];
    });
  }
  for (const [name, list] of Object.entries(data)) {
    geo.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'uv' ? 2 : name === 'aFlame' ? 4 : 3));
  }
  geo.setIndex(index);
  const far = 4.6 * long;       // (the shader stretches the cones: bounds of the full flame)
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, (far - depth) / 2), (far + depth) / 2 + radius);
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-radius, -radius, -depth), new THREE.Vector3(radius, radius, far));
  return geo;
}

/** One per engine. uAB: afterburner 0..1, uGlow: heat of the nozzle. The F-22 uses it too. */
export function flameMaterial() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAB: { value: 0 }, uGlow: { value: 0 } },
    vertexShader: FLAME_VS, fragmentShader: FLAME_FS,
    ...additive, side: THREE.DoubleSide, fog: false,
  });
  material.forceSinglePass = true;
  material.customProgramCacheKey = () => 'airshow-flame';   // (the node path's port key, world-sf/node/aircraft.js)
  return material;
}

// Nozzle flaps that open: `petals_1/2` pivot at the hinge line, the exit edge moves out by nozzle.open metres. One mesh
// an engine, bent on the CPU and only while it moves. Returns the opening 0..1 of engine i (1 without such flaps).
function petals(node, nozzle, moving) {
  const sets = [1, 2].map(i => {
    const part = nozzle.open && node('petals_' + i), meshes = [];
    part?.traverse(o => { if (o.isMesh) meshes.push(o); });
    if (!meshes.length) return null;
    moving.add(part);
    return { now: -1, meshes: meshes.map(({ geometry }) => ({ geometry, rest: geometry.attributes.position.clone() })) };
  });
  const shape = (set, open) => {
    for (const { geometry, rest } of set.meshes) {
      const p = geometry.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const x = rest.getX(k), y = rest.getY(k), z = rest.getZ(k), r = Math.hypot(x, y);
        if (z <= 0 || r < 1e-4) continue;
        const grow = 1 + open * nozzle.open * z / nozzle.flap / r;
        p.setXY(k, x * grow, y * grow);
      }
      p.needsUpdate = true;
    }
  };
  for (const set of sets) for (const { geometry } of set?.meshes || []) {
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, nozzle.flap / 2), 2 * nozzle.radius);
    const p = geometry.attributes.position; (p.isInterleavedBufferAttribute ? p.data : p).setUsage(THREE.DynamicDrawUsage);   // (rig-draw-batch.js leaves them alone)
  }
  return (i, e, dt) => {
    const set = sets[i];
    if (!set) return 1;
    // Wide at idle, narrow at full dry thrust, wide again with afterburner (as in f16/model.js).
    const ab = clamp(e.afterburner || 0), n1 = clamp(e.n1 ?? e.throttle ?? 0);
    const to = Number.isFinite(e.nozzle) ? clamp(e.nozzle) : ab > .01 ? .3 + .7 * ab : clamp((.96 - n1) / .28) * .7;
    const next = set.now < 0 ? to : set.now + Math.max(-1.2 * dt, Math.min(1.2 * dt, to - set.now));
    if (Math.abs(next - set.now) > 1e-4) shape(set, set.now = next);
    return set.now;
  };
}

/**
 * Flames at nozzle_1 and nozzle_2 (+Z = aft), one draw an engine; node(name) finds them. `moving` (a Set) receives the
 * flaps of a nozzle that has `open`. Returns update(visual, time, hide, dt); dt is needed for such flaps only.
 */
export function exhaust(node, nozzle, moving) {
  const geo = flameGeometry(nozzle), opening = petals(node, nozzle, moving);
  const parts = [];
  for (let i = 1; i <= 2; i++) {
    const anchor = node('nozzle_' + i);
    if (!anchor) continue;
    const flame = new THREE.Mesh(geo, flameMaterial());
    flame.name = 'flame_' + i;
    flame.visible = false;
    flame.renderOrder = 11;
    flame.userData.ownGeometry = true;     // (freed with a stand-in rig, app/main.js disposeStandIn)
    anchor.add(flame);
    parts.push(flame);
  }
  return (v, t, inside, dt) => {
    let burning = false;
    for (let i = 0; i < parts.length; ++i) {
      const e = v.engines?.[i] || empty, u = parts[i].material.uniforms;
      const wide = 1 - (1 - opening(i, e, dt)) * (nozzle.open || 0) / nozzle.radius;
      parts[i].scale.set(wide, wide, 1);
      const level = clamp(e.afterburner || 0), n1 = clamp(e.n1 ?? e.throttle ?? 0);
      const heat = clamp((n1 - .74) / .2);     // (idle is N1 .68–.70)
      parts[i].visible = !inside && (level > .004 || heat > 0);
      if (!parts[i].visible) continue;
      burning ||= level > .004;
      u.uTime.value = t + i * 1.37;
      u.uAB.value = level;
      u.uGlow.value = Math.min(1.5, heat * (.06 + .42 * n1 * n1) + 1.2 * level);
    }
    geo.setDrawRange(0, burning ? Infinity : geo.userData.glow);     // (the engines share the geometry)
  };
}

export function createAirshowRig(scene, {
  id, bounds, axes = {}, noseRadius = .32, mainRadius = .45, canopyAngle = -.65,
  // radius: widest exit. Flaps that move also give `open` (travel of their edge) and `flap` (their length).
  nozzle = { radius: .515, throat: .5, depth: .6 },
  // Travel in radians. The legs swing forward into their wells before the doors move. `shut`: the doors
  // close again behind the lowered legs, and `gear_slots`, the covers the legs pass through, lift into the wells.
  gear = { nose: 1.53, main: 1.78, noseDoor: 1.75, mainDoor: 1.85 },
  // The pilot's stick at full pitch and full roll.
  stickTravel = [.26, .24],
  coat = null,       // what lights its skin on a night page (night-skin.js)
  // What lights the cockpit on a night page (cockpit-night.js).
  night: lamps = null,
} = {}) {
  const object = new THREE.Group();
  object.name = id + '_rig';
  object.add(scene);
  object.updateMatrixWorld(true);
  const node = name => scene.getObjectByName(name);
  const pos = name => node(name).getWorldPosition(new THREE.Vector3());
  const contacts = ['contact_nose', 'contact_main_L', 'contact_main_R'].map((name, i) =>
    ({ name, position: pos(name), kind: i ? 'main' : 'nose' }));
  const eye = { pilot: pos('eye_pilot') };
  const moving = new Set();
  function hinge(name, axis = X) {
    const part = node(name);
    if (!part) return () => {};
    moving.add(part);
    const a = new THREE.Vector3(...(axes[name] || axis)).normalize();
    return radians => part.quaternion.setFromAxisAngle(a, radians);
  }
  const canopy = hinge('canopy');
  const steer = hinge('gear_nose_steer', Y);
  const wings = ['L', 'R'].map((suffix, i) => {
    const s = i ? 1 : -1;
    const aileron = hinge('ctl_aileron_' + suffix), flap = hinge('ctl_flaperon_' + suffix);
    const stab = hinge('ctl_stabilator_' + suffix), rudder = hinge('ctl_rudder_' + suffix, Y);
    const leading = hinge('ctl_lef_' + suffix);
    const noseDoor = hinge('gear_door_nose_' + suffix, [0, 0, s]);
    const door = hinge('gear_door_main_' + suffix, [0, 0, s]);
    return (v, doors) => {
      const a = v.aileron || 0, brake = v.speedbrake || 0;
      aileron(-s * a * .39 - .42 * brake);
      flap(.46 * (v.flaps || 0) - s * a * .22 + .33 * brake);
      stab(-.38 * (v.elevator || 0) - s * a * .08);
      leading(-.32 * (v.slats || 0));
      rudder(.4 * (v.rudder || 0) + s * .27 * brake);
      noseDoor(doors * gear.noseDoor);
      door(doors * gear.mainDoor);
    };
  });
  const wheels = ['nose', 'main_L', 'main_R'].map((name, i) => {
    const group = node('gear_' + name);
    const wheel = node('wheel_' + name);
    const swing = hinge('gear_' + name), travel = i ? gear.main : gear.nose;
    const spin = hinge('wheel_' + name);
    const restY = wheel?.position.y, radius = i ? mainRadius : noseRadius;
    let angle = 0;
    return (dt, v, extension, open) => {
      // Stowed gear stays in sight until the doors have shut over it.
      if (group) group.visible = open;
      if (!open) return;
      swing((1 - extension) * travel);
      if (wheel) {
        angle = (angle - dt * (v.wheelSpeed || 0) / radius) % (2 * Math.PI);
        spin(angle);
        wheel.position.y = restY + .09 * ((v.gearCompression?.[i] ?? .35) - .35);
      }
    };
  });
  const slots = gear.shut && node('gear_slots');
  if (slots) {
    moving.add(slots);
    slots.userData.y0 = slots.position.y;
  }
  const lit = lighting(object, node), glow = exhaust(node, nozzle, moving);
  const lite = node('interior_lite'), pilot = node('pilot');
  const panes = [];
  scene.traverse(o => {
    if (o.isMesh && o.material.name === 'canopy_glass') {
      o.material = o.material.clone();
      o.material.depthWrite = false;
      o.material.forceSinglePass = true;
      panes.push([o, o.material.opacity]);
    }
  });
  const screens = {};
  const legends = new Set();
  const daylight = new THREE.Color(0xfff5ea), instrumentLight = new THREE.Color(0x88ccde);
  let previousLight = null, burn = null;
  // Reuse the host's permanent cabin fill. The blue-green bounce from the
  // displays falls off toward the rails. No extra dynamic lights or passes.
  function illuminateCockpit(light, night) {
    if (light !== previousLight) {
      light.position.copy(eye.pilot);
      light.position.x -= .076;
      light.position.y += .145;
      light.position.z += .098;
      previousLight = light;
    }
    const t = clamp(night || 0);
    // At night the cockpit has lamps of its own; without them (WebGPU) this light stands for all.
    light.intensity = inside ? 2.04 - (burn ? 2.04 : .72)*t : 0;
    burn?.(t);
    if (!inside) return;
    light.color.copy(daylight).lerp(instrumentLight, t);
    for (const m of legends) m.emissiveIntensity = .015 + (burn ? -.015 : .62)*t;
    const screen = screens.screen_wide?.material;
    if (screen?.isMeshBasicMaterial && screen.map) screen.color.setScalar(1 - .43*t);
  }
  let inside = false, cabin, stick, lever, arch, t = 0;
  let arms = null;
  function visibility() {
    if (lite) lite.visible = !(inside && cabin);
    if (pilot) pilot.visible = !inside;
    if (cabin) cabin.visible = inside;
    for (const [pane, opacity] of panes) pane.material.opacity = inside ? .025 : opacity;
  }
  function attachCockpit(root) {
    if (!root || cabin) return;
    cabin = root;
    object.add(cabin);
    cabin.traverse(o => {
      if (!o.isMesh) return;
      const mat = o.material;
      if (mat?.map && mat.emissive && (mat.name === 'placards' || mat.name === 'atlas')) {
        // The printed labels and the backlight share the same GPU texture.
        if (mat.emissiveMap !== mat.map) {
          mat.emissiveMap = mat.map;
          mat.emissive.setRGB(.22,.78,.68);
          mat.emissiveIntensity = .015;
          mat.needsUpdate = true;
        }
        legends.add(mat);
      }
      if (o.name.startsWith('screen_')) {
        screens[o.name] = o;
        if (o.name === 'screen_hud') o.renderOrder = 6;
      }
    });
    stick = cabin.getObjectByName('cockpit_stick');
    lever = cabin.getObjectByName('cockpit_throttle');
    arch = cabin.getObjectByName('cockpit_arch');
    arms = bindArms(cabin);
    visibility();
  }
  let dark = null;
  function update(dt, v) {
    t += dt;
    const handle = clamp(v.gear ?? 1);
    const down = ease((handle - .15) / (gear.shut ? .7 : .78));
    let doors = ease(handle / (gear.shut ? .15 : .17));
    if (slots) {
      slots.position.y = slots.userData.y0 + .3 * doors;
      slots.visible = doors < 1;
    }
    if (gear.shut) doors *= 1 - ease((handle - .87) / .13);
    wings[0](v, doors);
    wings[1](v, doors);
    const angle = (v.canopy || 0) * canopyAngle;
    canopy(angle);
    if (arch) arch.rotation.x = angle;
    steer(-(v.steer || 0));
    for (const wheel of wheels) wheel(dt, v, down, handle > 0);
    lit(t, v.lights || empty, down > .95);
    if (dark) dark(!!v.lights?.nav, Math.max(v.engines?.[0]?.afterburner || 0, v.engines?.[1]?.afterburner || 0), dt, clamp(v.engines?.[0]?.n1 || 0));
    glow(v, t, inside, dt);
    if (inside && stick) stick.rotation.set(stickTravel[0] * (v.elevator || 0), 0, -stickTravel[1] * (v.aileron || 0));
    if (inside && lever) lever.rotation.x = .35 - .66 * (v.engines?.[0]?.throttle || 0);
    if (inside) arms?.();
  }
  let shadows = typeof location !== 'undefined' && new URLSearchParams(location.search).get('acshadow') === '0';
  function shadowProxies() {
    if (shadows) return [];
    const result = rigidShadowProxies(scene, { moving, toggles: new Set([lite, pilot].filter(Boolean)) });
    if (result.length) shadows = true;
    return result;
  }
  return {
    object, eye, bounds, contacts, screens, update, attachCockpit, shadowProxies, illuminateCockpit,
    // On a night page, before attachCockpit.
    nightCockpit(root) { if (lamps) burn = nightCockpit(root, { object, eye }, lamps); },
    get cockpitReady() { return !!cabin; },
    setView(view) {
      const next = view === 'cockpit';
      if (inside !== next) { inside = next; visibility(); }
    },
    /** A night page: the air, the afterburner and its strips light the skin. Once, after the livery. */
    nightLamps() { if (coat && webglHost()) dark = nightSkin(object, coat, lit.steady); },
  };
}

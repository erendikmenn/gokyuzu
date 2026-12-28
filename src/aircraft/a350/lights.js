import * as THREE from 'three';
import { bindForwardLights } from '../forward-lights.js';

// Positions in the model frame, estimated from the stabilizer and wing
// sections in foils.py. The fin and its rudder share the fuselage paint.
export const NIGHT_SKIN = {
  type: 'a350', skin: /^a350_paint$/, leave: /^(?!a350_(paint|satin|alloy)$)/,
  look: { paint: .74, edge: .58, metal: .42 },
  lamps: [
    { at: [4.7, 1.95, 29.4], aim: [.25, 7.3, 26], power: 21, front: 16, soft: 4 },
    { at: [3.05, .18, -15], aim: [8, -1.45, -9.9], power: 9, floor: -4, front: -14.6, soft: 3 },
  ],
};

// Lens sectors in aircraft axes. Red/green to 110 degrees on either side
// of the nose, white aft. The two flashes share the steady aft outlets.
// Keep the depth test: a far wing behind the fin must stay out of sight.
function nightLenses(shader) {
  shader.vertexShader = 'attribute float sector;\n' + shader.vertexShader.replace('#include <logdepthbuf_vertex>', `
    vec2 bearing = -vec2(dot(modelViewMatrix[3].xyz, modelViewMatrix[0].xyz),
                         dot(modelViewMatrix[3].xyz, modelViewMatrix[2].xyz));
    bearing /= max(length(bearing), .001);
    float aft = smoothstep(.28, .40, bearing.y);
    if (sector == 1.) vColor *= (1. - aft) * smoothstep(-.1, .0, sign(position.x) * bearing.x);
    if (sector == 2.) vColor *= aft;
    if (sector == 3.) vColor *= smoothstep(.5, .98, -bearing.y);
    // The World camera can include the local field transform. Its
    // projection[2].w is then close to -1, but not exactly -1 as required
    // by Three's point attenuation. Scale by the actual projected depth.
    float lensScale = projectionMatrix[2].w < -.5 ? scale / max(1., gl_Position.w) : 1.;
    gl_PointSize = clamp(size * lensScale * (sector == 0. ? 1.6 : 1.1), 3., 42.);
    #include <logdepthbuf_vertex>`);
}

// The game's loading scene reserves one landing light per player aircraft.
// Keep it on the rig, outside the body hidden in the cockpit, and dim it to
// zero instead of changing the scene's light count when the gear comes up.
export function bindLandingSpot(object, nose) {
  const spot = new THREE.SpotLight(0xfff2dd, 0, 900, 16 * THREE.MathUtils.DEG2RAD, .45, 1.6);
  spot.name = 'landing_spot';
  spot.position.set(0, nose.y + 1.25, nose.z - .8);
  spot.target.position.copy(spot.position).add(new THREE.Vector3(0, -4.2, -60));
  object.add(spot, spot.target);
  return bindForwardLights(spot);
}

// One batch for the exterior lamps. The lenses at the tips ride the flexible
// beams, the taxi lamp rides the nose strut. All positions are in model space.
export function bindLights(root, find) {
  const mounts = [
    ['nav_L', 'nav', 0xff2713], ['nav_R', 'nav', 0x12ff67], ['tail', 'nav', 0xffffff],
    ['strobe_L', 'strobe', 0xe7f3ff], ['strobe_R', 'strobe', 0xe7f3ff],
    ['beacon_top', 'beacon', 0xff1906], ['beacon_bottom', 'beacon', 0xff1906],
    ['landing_L', 'landing', 0xfff5da], ['landing_R', 'landing', 0xfff5da], ['taxi', 'taxi', 0xfff5da],
  ].map(([name, type, color]) => {
    const arc = name === 'tail' ? 2 : type === 'nav' ? 1 : (type === 'landing' || type === 'taxi') ? 3 : 0;
    return { node: find('light_' + name), type, arc, color: new THREE.Color(color) };
  });
  const pixels = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < pixels.length / 4; i++) {
    const r = Math.hypot(i % 32 - 15.5, (i >> 5) - 15.5) / 16;
    pixels.fill(255, 4 * i, 4 * i + 3);
    pixels[4 * i + 3] = 255 * Math.min(1, Math.exp(-24 * r * r) + .32 * Math.max(0, 1 - r) ** 2);
  }
  const map = new THREE.DataTexture(pixels, 32, 32);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geometry = new THREE.BufferGeometry();
  const xyz = new THREE.BufferAttribute(new Float32Array(mounts.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const rgb = new THREE.BufferAttribute(new Float32Array(mounts.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', xyz);
  geometry.setAttribute('color', rgb);
  const lamps = new THREE.Points(geometry, new THREE.PointsMaterial({
    map, size: 2.4, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  lamps.name = 'a350_lamps';
  lamps.frustumCulled = false;
  lamps.visible = false;
  root.add(lamps);
  const p = new THREE.Vector3();
  let sector;
  function update(v) {
    const t = (v.time || 0) % 1.08;
    const flash = v.lights?.strobe && (t < .065 || (t > .14 && t < .205));
    let n = 0, moved = false, changed = false, turned = false;
    for (const { node, type, color, arc } of mounts) {
      const aft = type === 'strobe' && !flash;
      if (aft ? !(sector && v.lights?.nav) : !v.lights?.[type]) continue;
      if (type === 'beacon' && t > .15) continue;
      if (type === 'taxi' && v.gear < .98) continue;
      if (type === 'landing' && v.gear <= .5) continue;
      p.copy(node.position);
      for (let o = node.parent; o && o !== root; o = o.parent) p.applyQuaternion(o.quaternion).add(o.position);
      if (sector) {
        const k = aft ? 2 : arc;
        if (sector.getX(n) !== k) { sector.setX(n, k); turned = true; }
      }
      const power = aft || type === 'nav' ? 1.15 : 3.5;
      moved = write(xyz, n, p.x, p.y, p.z) || moved;
      changed = write(rgb, n, color.r * power, color.g * power, color.b * power) || changed;
      n++;
    }
    lamps.visible = n > 0;
    geometry.setDrawRange(0, n);
    if (moved) xyz.needsUpdate = true;
    if (changed) rgb.needsUpdate = true;
    if (turned) sector.needsUpdate = true;
  }
  update.night = () => {
    sector = new THREE.BufferAttribute(new Int8Array(mounts.length), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('sector', sector);
    lamps.material.onBeforeCompile = nightLenses;
    lamps.material.needsUpdate = true;
  };
  return update;
}

function write(a, i, x, y, z) {
  if (a.getX(i) === Math.fround(x) && a.getY(i) === Math.fround(y) && a.getZ(i) === Math.fround(z)) return false;
  a.setXYZ(i, x, y, z);
  return true;
}

import * as THREE from 'three';

// The game's loading scene reserves one landing light per player aircraft.
// Keep it on the rig, outside the body hidden in the cockpit, and dim it to
// zero instead of changing the scene's light count when the gear comes up.
export function bindLandingSpot(object, nose) {
  const spot = new THREE.SpotLight(0xfff2dd, 0, 900, 16 * THREE.MathUtils.DEG2RAD, .45, 1.6);
  spot.name = 'landing_spot';
  spot.position.set(0, nose.y + 1.25, nose.z - .8);
  spot.target.position.copy(spot.position).add(new THREE.Vector3(0, -4.2, -60));
  object.add(spot, spot.target);
  return (v) => {
    const night = object.parent?.userData.nightK > 0;
    const landing = v.lights?.landing && v.gear > .5;
    const taxi = v.lights?.taxi && v.gear > .98;
    spot.decay = night ? 2 : 1.6;
    spot.intensity = landing ? (night ? 30000 : 380) : (night && taxi ? 6000 : 0);
  };
}

// One batch for the exterior lamps. The lenses at the tips ride the flexible
// beams, the taxi lamp rides the nose strut. All positions are in model space.
export function bindLights(root, find) {
  const mounts = [
    ['nav_L', 'nav', 0xff2713], ['nav_R', 'nav', 0x12ff67], ['tail', 'nav', 0xffffff],
    ['strobe_L', 'strobe', 0xe7f3ff], ['strobe_R', 'strobe', 0xe7f3ff],
    ['beacon_top', 'beacon', 0xff1906], ['beacon_bottom', 'beacon', 0xff1906],
    ['landing_L', 'landing', 0xfff5da], ['landing_R', 'landing', 0xfff5da], ['taxi', 'taxi', 0xfff5da],
  ].map(([name, type, color]) => ({ node: find('light_' + name), type, color: new THREE.Color(color) }));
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
  return (v) => {
    const t = (v.time || 0) % 1.08;
    let n = 0;
    for (const { node, type, color } of mounts) {
      if (!v.lights?.[type]) continue;
      if (type === 'strobe' && !(t < .065 || (t > .14 && t < .205))) continue;
      if (type === 'beacon' && t > .15) continue;
      if (type === 'taxi' && v.gear < .98) continue;
      p.copy(node.position);
      for (let o = node.parent; o && o !== root; o = o.parent) p.applyQuaternion(o.quaternion).add(o.position);
      const power = type === 'nav' ? 1.15 : 3.5;
      xyz.setXYZ(n, p.x, p.y, p.z);
      rgb.setXYZ(n++, color.r * power, color.g * power, color.b * power);
    }
    lamps.visible = n > 0;
    geometry.setDrawRange(0, n);
    if (n) xyz.needsUpdate = rgb.needsUpdate = true;
  };
}

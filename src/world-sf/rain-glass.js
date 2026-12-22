// Water on the cockpit's glass: a second skin over whatever panes the aircraft has, drawn only while it is wet. Beads that sit still while the
// aircraft stands, run back over the glass as it moves, and become thin streaks at speed; where it freezes a rime of ice grows from the front.
// A bead is a small lens: it shows the sky at its foot and the ground at its top. Nothing is copied from the frame, so it costs one draw.
import * as THREE from 'three';
import { TO_SCREEN_GLSL } from './cloud-air.js';

/** Materials of panes the crew looks through (src/aircraft/<id>/model.js); gauges, HUD plates and visors are not among them. */
const PANES = /^(canopy_glass|canopy_glass_rt|canopy_glass_int|cockpit_glass|glass_cockpit|glass|f22_canopy.*)$/i;

/** @param {{sky: THREE.Texture, fine: THREE.Data3DTexture}} o  sky: the two mean lights of cloud-march.js; fine: its small noise */
export function createWetGlass({ sky, fine }) {
  const u = { tSky: { value: sky }, tFine: { value: fine }, uWet: { value: 0 }, uIce: { value: 0 }, uRun: { value: 0 }, uFast: { value: 0 }, uTime: { value: 0 }, uFlash: { value: new THREE.Vector3() } };
  const material = new THREE.ShaderMaterial({
    name: 'rain-glass', transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true, uniforms: u, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: /* glsl */`
      varying vec3 vP, vN, vEye, vWorldUp;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vP = position; vN = normal; vEye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vWorldUp = transpose(mat3(modelMatrix)) * vec3(0.0, 1.0, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler2D tSky; uniform sampler3D tFine; uniform float uWet, uIce, uRun, uFast, uTime; uniform vec3 uFlash; varying vec3 vP, vN, vEye, vWorldUp;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      ${TO_SCREEN_GLSL}
      vec4 hash4(vec2 p) { uvec2 q = uvec2(ivec2(floor(p)) + 32768); uint h = q.x * 1597334677u ^ q.y * 3812015801u; h = (h ^ (h >> 15u)) * 2246822519u; uint k = (h ^ (h >> 13u)) * 3266489917u; return vec4(uvec4(h, h >> 16u, k, k >> 16u) & 65535u) / 65535.0; }
      /** One layer of drops: cells of size.x across and size.y along the flow; returns the lens's slope (xy), its cover, its rim. */
      vec4 drops(vec2 at, vec2 size, float share, float stretch) {
        vec2 c = at / size; vec4 h = hash4(c); if (h.x > share) return vec4(0.0);
        float r = mix(0.16, 0.44, h.y * h.y) * smoothstep(0.0, 0.25, share - h.x); vec2 q = (fract(c) - 0.5 - (h.zw - 0.5) * (1.0 - 2.0 * r)) / r; q.y /= stretch; q.x *= 1.0 + 0.35 * q.y;   // (a running drop is thin behind)
        float d = dot(q, q); return d >= 1.0 ? vec4(0.0) : vec4(q, smoothstep(1.0, 0.72, d), smoothstep(0.45, 1.0, d));
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 n = normalize(vN), view = normalize(vP - vEye); if (dot(n, view) > 0.0) n = -n;
        // over the glass: across (round the fuselage's long axis) and along (back and up, as the air goes), in metres
        float r = max(length(vP.xy), 0.25); vec2 at = vec2(atan(vP.x, vP.y + 0.3) * r, vP.z + 0.55 * vP.y);
        vec3 back = normalize(vec3(0.0, 0.35, 1.0) - n * dot(n, vec3(0.0, 0.35, 1.0))), across = cross(n, back);
        float face = clamp(0.35 - n.z * 1.2, 0.12, 1.0);   // (the front catches the most)
        vec2 wob = vec2(textureLod(tFine, vec3(at * 1.7, 0.2), 0.0).a - 0.5, 0.0) * 0.012;
        float patches = smoothstep(0.34, 0.64, textureLod(tFine, vec3(at * vec2(2.6, 1.5), 0.55), 0.0).a), many = uWet * mix(1.0, 0.12 + 0.75 * patches, 0.35 + 0.6 * uFast);   // (water gathers in places, the more the faster the air)
        vec4 a = drops(at + wob, vec2(0.0068), many * (0.80 - 0.40 * uFast), 1.0), e = drops(at * mat2(0.8, 0.6, -0.6, 0.8) + 3.1, vec2(0.0043), many * (0.70 - 0.35 * uFast), 1.0);
        vec4 b = drops(at + wob - vec2(0.0, uRun * 0.35), vec2(0.0105, 0.0105 + 0.030 * uFast), many * face * (0.50 - 0.15 * uFast), 1.0);
        vec4 c = drops(at + wob - vec2(0.0, uRun), vec2(0.0046, 0.050 + 0.16 * uFast), uWet * face * (0.12 + 0.80 * uFast), 1.15); c.z *= mix(1.0, 0.55, uFast) * smoothstep(1.0, -0.6, c.y);
        vec4 d = c.z > b.z ? c : b; d = d.z > a.z ? d : a; d = d.z > e.z ? d : e;
        vec3 sky = texelFetch(tSky, ivec2(0, 0), 0).rgb, ground = texelFetch(tSky, ivec2(1, 0), 0).rgb; sky = mix(sky, vec3(dot(sky, vec3(0.25, 0.5, 0.25))), 0.6); vec3 up = normalize(vWorldUp);
        // the lens turns the world over
        vec3 to = normalize(view - (across * d.x + back * d.y) * 1.5); float h = dot(to, up);
        vec3 seen = mix(ground * 0.42, sky * 1.45, smoothstep(-0.25, 0.32, h)) * (1.0 - 0.5 * d.w) + sky * 0.8 * smoothstep(0.55, 0.0, length(d.xy - vec2(0.25, -0.35)) * 2.2) + uFlash;
        float cover = d.z * mix(0.72, 0.60, uFast);
        // a film between the drops, streaky at speed
        float film = uWet * face * (0.05 + 0.13 * uFast * smoothstep(0.40, 0.66, textureLod(tFine, vec3(at.x * 9.0, (at.y - uRun * 1.6) * 0.9, uTime * 0.12), 0.0).a));
        vec4 o = vec4(seen * cover, cover); o += vec4(sky, 1.0) * film * (1.0 - o.a);
        // rime: grows from the front, in feathers along the flow
        float f1 = textureLod(tFine, vec3(at.x * 3.1, at.y * 1.1, 0.7), 0.0).a, f2 = textureLod(tFine, vec3(at.x * 21.0, at.y * 6.0, 0.3), 0.0).g;
        float rime = smoothstep(0.0, 0.30, uIce * 0.85 - f1 - 0.22 * (1.0 - face) + 0.17) * (0.25 + 0.75 * smoothstep(0.15, 0.7, f2)) * 0.62; o = o * (1.0 - rime) + vec4(mix(sky, ground, 0.3) * 1.15 + uFlash * 0.6, 1.0) * rime;
        if (o.a < 0.004) discard;
        gl_FragColor = vec4(toScreen(o.rgb / o.a) * o.a, o.a);
      }`,
  });
  const skins = []; let rig = null, wet = 0, ice = 0, run = 0, shown = false;
  /** The panes of the aircraft that is there now. */
  function dress(object) {
    for (const s of skins) s.removeFromParent(); skins.length = 0; rig = object;
    const panes = [];
    if (object) object.traverse((o) => { if (o.isMesh && !o.userData.wetGlass && [].concat(o.material).some((m) => m && m.transparent && PANES.test(m.name))) panes.push(o); });
    for (const o of panes) { const s = new THREE.Mesh(o.geometry, material); s.name = 'wet-glass'; s.userData.wetGlass = true; s.renderOrder = o.renderOrder + 0.5; s.castShadow = s.receiveShadow = false; s.raycast = () => {}; s.visible = false; o.add(s); skins.push(s); }
  }
  return {
    material, uniforms: u, get panes() { return skins.length; }, get wet() { return wet; }, get ice() { return ice; },
    /** rate, snow as in rain-near.js; speed (m/s); flash: the light of lightning at the aircraft. */
    update({ object, rate, snow, speed, dt, flash = 0 }) {
      if (object !== rig) dress(object);
      const rain = rate * (1 - snow), fast = Math.min(1, Math.max(0, (speed - 20) / 130));
      wet += ((rain > 0.02 ? Math.min(1, 0.45 + rain) : 0) - wet) * (1 - Math.exp(-dt * (rain > 0.02 ? 0.6 + 1.5 * rain : 0.10 + 0.35 * fast)));
      ice += ((snow > 0.5 && rate > 0.02 ? Math.min(0.8, 0.35 + rate) : 0) - ice) * (1 - Math.exp(-dt * (snow > 0.5 && rate > 0.02 ? 0.10 : 0.06)));
      run = (run + dt * (speed < 3 ? 0.004 : 0.03 + 1.1 * fast)) % 4096;
      const on = wet > 0.015 || ice > 0.015;
      if (on !== shown || on) { shown = on; for (const s of skins) s.visible = on; }
      if (!on) return;
      u.uWet.value = wet; u.uIce.value = ice; u.uRun.value = run; u.uFast.value = fast; u.uTime.value = (u.uTime.value + dt) % 1000; u.uFlash.value.setScalar(flash);
    },
    /** For pictures: as wet, or as iced, as it gets. */
    set(w, i) { wet = w; ice = i; },
    rest() { for (const s of skins) s.visible = false; shown = false; },
    dispose() { dress(null); material.dispose(); },
  };
}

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
/** One layer of drops: a cell of size m holds one or none; r: the smallest and the largest drop in cells (small ones are many, large ones few). Returns the lens's slope (xy), its cover, its rim. px: metres a pixel covers. */
      vec4 drops(vec2 at, float size, float share, vec2 r, float px) {
        vec2 c = at / size; vec4 h = hash4(c); if (h.x > share) return vec4(0.0);
        float big = mix(r.x, r.y, h.y * h.y) * smoothstep(0.0, 0.3, share - h.x), bend = 6.283 * h.z; vec2 q = (fract(c) - 0.5 - (h.zw - 0.5) * (1.0 - 2.0 * big)) / big;
        q *= 1.0 + 0.16 * sin(atan(q.y, q.x) * 2.0 + bend) + 0.09 * sin(atan(q.y, q.x) * 3.0 - bend * 2.0);   // (no drop on glass is round)
        float d = length(q), soft = px / (big * size); return d >= 1.0 ? vec4(0.0) : vec4(q, smoothstep(1.0, 0.86 - min(soft, 0.6), d) * clamp(1.6 - soft, 0.0, 1.0), smoothstep(0.55, 1.0, d));
      }
      /** Water that has run together and goes down the glass: lanes along y with a drop at the head and a thin wet track behind it, broken into beads. Returns as drops(); wipe: how clean the track has swept the glass. */
      vec4 runs(vec2 at, float lane, float len, float share, float px, inout float wipe) {
        float i = floor(at.x / lane); vec4 k = hash4(vec2(i, 7.0)); float y = at.y / len + k.y * 9.0, n = floor(y), f = 1.0 - fract(y); vec4 h = hash4(vec2(i, n + 40.0)); if (h.x > share) return vec4(0.0);
        float wind = (textureLod(tFine, vec3(i * 0.37, at.y * 2.2, 0.4), 0.0).a - 0.5) * 1.1 + 0.10 * sin(at.y * 90.0 + k.z * 6.0), x = (fract(at.x / lane) - 0.5 - wind * 0.5 - (k.w - 0.5) * 0.3) * lane;   // (it seeks its way)
        float head = mix(0.0022, 0.0046, h.y), w = head * mix(0.62, 0.22, clamp(f * 1.3, 0.0, 1.0)), end = 0.55 + 0.4 * h.z; if (f > end) return vec4(0.0);
        float back = f * len; vec2 q = vec2(x, back - head * 1.4) / vec2(head, head * 1.5); float d = length(q);
        wipe = max(wipe, smoothstep(head * 1.7, head * 0.8, abs(x)) * smoothstep(end, end - 0.2, f));
        if (d < 1.0) return vec4(q.x, -q.y, smoothstep(1.0, 0.8, d), smoothstep(0.5, 1.0, d));
        float bead = smoothstep(0.30, 0.55, textureLod(tFine, vec3(i * 0.71, at.y * 17.0, 0.9), 0.0).a), t = smoothstep(w, w * 0.45 - px, abs(x)) * smoothstep(end, end * 0.35, f) * step(head, back);
        return vec4(x / w, 0.0, t * (0.10 + 0.75 * bead), 0.5) * clamp(2.0 - px / w, 0.0, 1.0);
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 n = normalize(vN), view = normalize(vP - vEye); if (dot(n, view) > 0.0) n = -n;
        // over the glass: across (round the fuselage's long axis) and along (back and up, as the air goes), in metres
        float r = max(length(vP.xy), 0.25), arc = atan(vP.x, vP.y + 0.3) * r; vec2 at = vec2(arc, vP.z + 0.55 * vP.y); vec2 gx = vec2(length(vec2(dFdx(at.x), dFdy(at.x))), length(vec2(dFdx(at.y), dFdy(at.y)))); float px = max(gx.x, gx.y);
        vec3 back = normalize(vec3(0.0, 0.35, 1.0) - n * dot(n, vec3(0.0, 0.35, 1.0))), across = cross(n, back);
        float face = clamp(0.35 - n.z * 1.2, 0.12, 1.0);   // (the front catches the most)
        float ahead = smoothstep(0.80, 0.97, -view.z);   // (where one looks to land the glass is kept clear, by its coating and by the air)
        // water gathers: some places are full of drops, others nearly dry, the more so the faster the air
        float a1 = textureLod(tFine, vec3(at * vec2(1.9, 1.3), 0.55), 0.0).a, a2 = textureLod(tFine, vec3(at * vec2(7.0, 4.6), 0.15), 0.0).a, many = uWet * mix(0.16, 1.0, smoothstep(0.38, 0.60, a1 * 0.5 + a2 * 0.5)) * (1.0 - 0.55 * ahead) * (1.0 - 0.6 * uFast);
        float wipe = 0.0, still = 1.0 - smoothstep(0.02, 0.22, uFast);
        vec4 d = vec4(0.0), e;
        if (still > 0.01) { e = runs(vec2(at.y + (arc < 0.0 ? 31.7 : 0.0), abs(arc) - uRun * 4.0), 0.031, 0.33, uWet * 0.40 * (1.0 - 0.6 * ahead) * still * smoothstep(0.05, 0.25, abs(arc)), px, wipe); d = vec4(e.y * (arc < 0.0 ? -1.0 : 1.0), e.x, e.zw); }   // (at rest it runs down both sides)
        if (uFast > 0.02) { e = runs(vec2(at.x, at.y - uRun), 0.017, 0.30 + 0.35 * uFast, uWet * (0.35 + 0.65 * face) * (0.12 + 0.60 * uFast) * (1.0 - 0.5 * ahead), px, wipe); e.z *= mix(1.0, 0.6, uFast); if (e.z > d.z) d = e; }
        e = drops(at + 1.7, 0.026, many * 0.62 * (1.0 - 0.8 * uFast), vec2(0.07, 0.25), px); if (e.z > d.z) d = e;
        float dry = 1.0 - wipe;
        e = drops(at * mat2(0.8, 0.6, -0.6, 0.8) + 3.1, 0.0098, many * 0.85 * dry, vec2(0.11, 0.44), px); if (e.z > d.z) d = e;
        e = drops(at * mat2(0.6, -0.8, 0.8, 0.6), 0.0037, many * 0.9 * dry * smoothstep(0.42, 0.60, a2), vec2(0.14, 0.40), px); if (e.z > d.z) d = e;
        vec3 sky = texelFetch(tSky, ivec2(0, 0), 0).rgb, ground = texelFetch(tSky, ivec2(1, 0), 0).rgb; sky = mix(sky, vec3(dot(sky, vec3(0.25, 0.5, 0.25))), 0.6); vec3 up = normalize(vWorldUp);
        // the lens turns the world over
        vec3 to = normalize(view - (across * d.x + back * d.y) * 1.5); float h = dot(to, up);
        vec3 seen = mix(ground * 0.42, sky * 1.45, smoothstep(-0.25, 0.32, h)) * (1.0 - 0.5 * d.w) + sky * 0.8 * smoothstep(0.55, 0.0, length(d.xy - vec2(0.25, -0.35)) * 2.2) + uFlash;
        float cover = d.z * mix(0.70, 0.60, uFast);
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

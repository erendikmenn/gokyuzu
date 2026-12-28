// Night sky (docs/visual/gece.md "sky"): an analytic night dome instead of the day sky LUT, a moon disk with its real
// phase, ~1800 stars as one THREE.Points draw. WebGL only and night pages only (NIGHTFX.sky): the day sky program is the
// same program as before (SF_NIGHT_SKY is a define), the node path keeps its LUT sky.
//
// Dome radiance (linear, before Neutral tone mapping at exposure 1): a zenith floor of airglow + starlight
// (≈ 0.003, bluish) and the city's sodium / LED skyglow toward the horizon, 0.024 · exp(−elevation / 0.11 rad), stronger
// toward the map's city centres (a bright dome over the centre, darker over the sea / the countryside). The environment
// map is baked from the same shader without the moon disk (no stars either: they are not in the env scene), which also
// fixes the night PMREM that lit the cockpit and the buildings like dusk.
import * as THREE from 'three';

/** City glow centres per map (world x, z, weight): İstanbul — Şişli / Beyoğlu, the historic peninsula, Kadıköy / Ataşehir. */
const GLOW_CENTRES = {
  ist: [[2500, -2500, 1.0], [-1000, 2500, 0.8], [9000, 3500, 0.8]],
  sf: [[-1800, -19000, 0.9], [9700, -20000, 0.8], [43000, 31000, 0.9]],   // San Francisco, Oakland, San José
  tr: [[3000, 0, 1.3], [332000, 112000, 0.9], [-159000, 292000, 0.8]],    // İstanbul, Ankara, İzmir
};
const GLOW_ISO = { ist: 0.35, sf: 0.3, tr: 0.2 };
// Türkiye and Northern Cyprus: the large cities, weight after their size. The dome has room for three at a time (glowCentres).
const CITIES = { tr: [...GLOW_CENTRES.tr,
  [10000, 93000, 0.65], [49000, 32000, 0.5], [135000, 135000, 0.4], [19000, 360000, 0.4], [164000, 455000, 0.6],      // Bursa, Kocaeli, Eskişehir, Denizli, Antalya
  [317000, 338000, 0.5], [576000, 418000, 0.6], [515000, 444000, 0.5], [758000, 391000, 0.6], [883000, 365000, 0.45],  // Konya, Adana, Mersin, Gaziantep, Şanlıurfa
  [1000000, 263000, 0.55], [572000, 223000, 0.5], [825000, 238000, 0.35], [693000, 95000, 0.25], [616000, -70000, 0.4],   // Diyarbakır, Kayseri, Malatya, Sivas, Samsun
  [906000, -75000, 0.35], [1056000, 27000, 0.35], [1268000, 152000, 0.35], [414000, 632000, 0.35]] };                 // Trabzon, Erzurum, Van, Lefkoşa
/** The large cities of a map: [x, z, weight after their size]. */
export const cityLights = (mapId) => CITIES[mapId] || GLOW_CENTRES[mapId] || [];
/** Put the three cities that light the air most at x, z into the dome's uniform (vectors: world x, z, weight). Allocates nothing. */
export function glowCentres(mapId, x, z, out) {
  const all = CITIES[mapId];
  if (!all) return;
  let a = -1, b = -1, c = -1, ga = -1, gb = -1, gc = -1;
  for (let i = 0; i < all.length; i++) {
    const g = all[i][2] * Math.exp(-Math.hypot(all[i][0] - x, all[i][1] - z) / 30000);
    if (g > ga) { c = b; gc = gb; b = a; gb = ga; a = i; ga = g; } else if (g > gb) { c = b; gc = gb; b = i; gb = g; } else if (g > gc) { c = i; gc = g; }
  }
  out[0].fromArray(all[a]); out[1].fromArray(all[b]); out[2].fromArray(all[c]);
}

/**
 * Night air (NIGHTFX.air): what the sky shows above the horizon and the haze takes on over far ground, so that the dark sea
 * no longer ends in a hard line. base = airglow and starlight in the haze, glow = the lights of the city (x cityGlow).
 * The night's tone curve (Neutral) takes nearly all of a dark pixel's lowest channel away, so these are paler than they look:
 * shown they are a brown grey over the city, dark blue away from it and overhead.
 */
export const NIGHT_AIR = { base: [0.0150, 0.0165, 0.0205], glow: [0.0350, 0.0245, 0.0170], zenith: [0.0110, 0.0122, 0.0168] };
/**
 * scene.fog.color is no colour but three numbers for the haze: red and green for the fog bank, blue for the city's light (cityGlow).
 * three turns a fog colour into sRGB when it draws to the canvas and leaves it when it draws into a texture; blue has to arrive as
 * it was set, or the haze is brighter than the sky it ends in (0.21 over the steppe came out as 0.50).
 */
export function carryGlow(color) {
  color.getRGB = function (target, space) { const b = this.b; THREE.Color.prototype.getRGB.call(this, target, space); target.b = b; return target; };
  return color;
}

/** City light in the air around a camera at x, z: the mean over all directions of the dome's own sum (nightSky below). */
export function cityGlow(mapId, x, z, centres, base = GLOW_ISO[mapId] ?? 0.8) {
  let g = base;
  for (const c of centres) {
    const w = c.z, d = Math.hypot(c.x - x, c.y - z), k = Math.min(1, Math.max(0, (d - 3000) / 12000)), far = k * k * (3 - 2 * k);
    g += w * Math.exp(-d / 30000) * (1 - far * (1 - 0.3125));
  }
  return Math.min(g, 1.2);
}

/** Reuse the local sky and atmosphere without moving the flight frame. */
export function regionalGlow(uniforms, frame) {
  const { id, camera, matrix, blend, city } = frame;
  const centres = uniforms.uGlowC.value;
  if (!camera || !matrix || !GLOW_CENTRES[id]) {
    for (const c of centres) c.set(0, 0, 0);
    uniforms.uGlowIso.value = uniforms.uGlowAir.value = 0.8;
    return;
  }
  const { x, z } = camera.position;
  if (id === 'tr') glowCentres(id, x, z, centres);
  else for (let i = 0; i < centres.length; i++) centres[i].fromArray(GLOW_CENTRES[id][i]);
  let iso = GLOW_ISO[id];
  // The country layer shares Galata's metre grid, with a different set
  // of lights. Ease into the original city pattern outside its edges.
  if (id === 'tr' && city > 0) {
    iso += city * (GLOW_ISO.ist - iso);
    for (let i = 0; i < centres.length; i++) {
      const c = centres[i], p = GLOW_CENTRES.ist[i];
      c.set(c.x + city*(p[0]-c.x), c.y + city*(p[1]-c.y), c.z + city*(p[2]-c.z));
    }
  }
  const e = matrix.elements;
  for (const c of centres) {
    c.set(e[0]*c.x + e[8]*c.y + e[12], e[2]*c.x + e[10]*c.y + e[14], c.z * blend);
  }
  const base = 0.8 + blend * (iso - 0.8);
  uniforms.uGlowIso.value = base;
  uniforms.uGlowAir.value = cityGlow(id, e[0]*x+e[8]*z+e[12], e[2]*x+e[10]*z+e[14], centres, base);
}

export const NIGHT_SKY_PARS = /* glsl */`
#ifdef SF_NIGHT_SKY
uniform vec3 uMoonDir; uniform vec3 uRealSun; uniform float uMoonOn; uniform vec3 uGlowC[3]; uniform float uGlowIso; uniform float uGlowAir;
float nsHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 nightSky(vec3 dir, float horizon) {
  float el = asin(clamp(dir.y, -1.0, 1.0));
  vec2 dh = normalize(dir.xz + vec2(1e-5, 0.0));
  float g = uGlowIso;
  for (int i = 0; i < 3; i++) {
    // ShaderMaterial provides the eye for both the dome and the environment bake.
    vec2 to = uGlowC[i].xy - cameraPosition.xz; float dd = length(to);
    float ang = 0.5 + 0.5 * dot(dh, to / max(dd, 1.0));
    g += uGlowC[i].z * exp(-dd / 30000.0) * mix(1.0, ang * ang * ang, smoothstep(3000.0, 15000.0, dd));
  }
  float e = max(el - horizon, 0.0);
#ifdef SF_NIGHT_AIR
  // a dark blue that brightens toward the horizon, the city's light low over it; the last two degrees are the haze's own colour
  const vec3 nBase = vec3(${NIGHT_AIR.base.join()}), nGlow = vec3(${NIGHT_AIR.glow.join()});
  const vec3 nZen = vec3(${NIGHT_AIR.zenith.join()});
  vec3 col = nZen + (nBase - nZen) * exp(-e / 0.35) + nGlow * exp(-e / 0.10) * mix(uGlowAir, min(g, 1.2), smoothstep(0.0, 0.035, e));
#else
  vec3 col = vec3(0.0022, 0.0028, 0.0045) + vec3(1.0, 0.72, 0.38) * 0.024 * exp(-e / 0.11) * min(g, 1.2);
#endif
  // below the horizon (the environment map's lower half): the dark ground with the city's light on it
  col = mix(vec3(1.0, 0.76, 0.56) * 0.006 * g, col, smoothstep(horizon - 0.02, horizon + 0.005, el));
  if (uMoonOn > 0.5) {
    float cm = dot(dir, uMoonDir);
    float d = acos(clamp(cm, -1.0, 1.0));
    const float MR = 0.0085;   // (angular radius: ~1.9 × the real 0.26°, so the disk reads at phone resolution)
    float fwR = fwidth(d) / MR;   // (the disk edge's derivative, taken before the non-uniform branch)
    if (d < MR * 1.2) {
      vec3 t1 = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0))), t2 = cross(t1, uMoonDir);
      vec3 off = dir - uMoonDir * cm;
      vec2 p = vec2(dot(off, t1), dot(off, t2)) / MR;
      float r = length(p);
      vec3 n = p.x * t1 + p.y * t2 - sqrt(max(1.0 - r * r, 0.0)) * uMoonDir;   // (the hemisphere facing the camera)
      float lit = smoothstep(-0.03, 0.10, dot(n, uRealSun));                 // phase: lit by the real sun
      float maria = 0.82 - 0.24 * smoothstep(0.45, 0.8, 0.5 + 0.5 * sin(p.x * 4.7 + 1.3) * sin(p.y * 3.9 - 0.6 + p.x));
      float aa = 1.0 - smoothstep(1.0 - 1.5 * fwR, 1.0, r);
      col = mix(col, vec3(1.0, 0.96, 0.88) * (0.012 + 0.95 * lit * maria), aa);
    }
    col += vec3(0.62, 0.70, 0.95) * (0.015 * exp(-d / 0.07) + 0.045 * exp(-d / 0.012)) * (1.0 - step(d, MR));
  }
  return col;
}
#endif
`;

/** The night branch of the dome's main(): replaces the LUT sample (col) when SF_NIGHT_SKY is defined. */
export const NIGHT_SKY_MAIN = /* glsl */`
#ifdef SF_NIGHT_SKY
        col = nightSky(dir, horizon);
#endif
`;

/** After the colour space conversion: ±0.5/255 dither against banding in the dark gradient (the visible dome only). */
export const NIGHT_SKY_DITHER = /* glsl */`
#ifdef SF_NIGHT_SKY
        gl_FragColor.rgb += (nsHash(gl_FragCoord.xy) - 0.5) / 255.0 * uMoonOn;
#endif
`;

export function nightSkyUniforms(mapId, moonDir, realSun) {
  const c = GLOW_CENTRES[mapId] || [];
  const glow = [0, 1, 2].map((i) => new THREE.Vector3(...(c[i] || [0, 0, 0])));
  return {
    uMoonDir: { value: moonDir.clone() }, uRealSun: { value: realSun.clone() }, uMoonOn: { value: 1 },
    uGlowC: { value: glow }, uGlowIso: { value: GLOW_ISO[mapId] ?? 0.8 }, uGlowAir: { value: 0.8 },
  };
}

/**
 * ~1800 stars as one Points draw, a child of the sky dome (same centre and scale). Magnitudes follow the naked-eye count
 * law N(<m) ∝ 10^(0.5 m) from −1 to 5.2 (a light-polluted city sky: the fainter ones never show); colour from a B−V
 * spread; they fade toward the horizon (extinction + the city's skyglow) and scintillate slightly. Seeded: the same
 * sky every visit. Display-space output (toneMapped: false), additive.
 */
export function createStars(count = 1800) {
  let s = 1234567;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pos = new Float32Array(count * 3), mag = new Float32Array(count), col = new Float32Array(count * 3);
  const a = 10 ** (0.5 * -1.0), b = 10 ** (0.5 * 5.2);
  for (let i = 0; i < count; i++) {
    const z = rnd() * 2 - 1, ph = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    pos.set([r * Math.cos(ph) * 0.97, z * 0.97, r * Math.sin(ph) * 0.97], i * 3);
    mag[i] = Math.log10(a + rnd() * (b - a)) / 0.5;
    const bv = rnd();   // 15 % blue-white, 55 % white, 30 % yellow-orange
    const c = bv < 0.15 ? [0.80, 0.88, 1.0] : bv < 0.70 ? [1.0, 0.98, 0.95] : [1.0, 0.86, 0.66];
    col.set(c, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    name: 'sf-stars',
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uCapCss: { value: 1e3 } },
    vertexShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aMag; attribute vec3 aCol;
      uniform float uTime; uniform float uPx; uniform float uCapCss;
      varying vec3 vCol;
      void main() {
        float up = normalize(position).y;
        float f = pow(10.0, -0.4 * aMag);                       // flux relative to magnitude 0
        float vis = smoothstep(0.02, 0.30, up);                // extinction + skyglow near the horizon
        float tw = 1.0 + (0.08 + 0.25 * (1.0 - vis)) * sin(uTime * (7.0 + fract(aMag * 13.7) * 9.0) + aMag * 41.0);
        float size = (2.5 + 1.3 * clamp(2.0 - aMag, 0.0, 3.5)) * uPx;
        vCol = aCol * clamp(0.10 + f * 6.0, 0.0, 2.0) * vis * tw;
        gl_PointSize = min(size, uCapCss * uPx);   // (uPx: drawing-buffer px per CSS px now; high-DPR displays: at most 1.5 CSS px)
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        if (vis <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vCol;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float k = exp(-dot(c, c) * 2.5);
        gl_FragColor = vec4(vCol * k, 1.0);
      }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = 'sf-stars';
  pts.frustumCulled = false;
  pts.renderOrder = -999;
  return pts;
}

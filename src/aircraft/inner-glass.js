// The canopy seen from the pilot's seat, on the low and medium presets (quality.js plainGlass). It covers most of the picture, often twice (a
// shell has two walls), and as a MeshPhysicalMaterial it cost an integrated card 1.8 to 2.7 of the 10 to 12.5 ms of a frame at 1080p on low,
// for a tint and a faint reflection. Here the same light (sky map, sun, cabin lamp) is worked out at the corners of the triangles and only
// blended per pixel: about nothing. Not there: the small mirror image of the sun. High and ultra keep the full material, and so does every
// view from outside.
import * as THREE from 'three';
import { after } from '../world-sf/cloud-ground.js';

/** The material of a pane; of one with two walls (two-walls.js: [far, near]) the near one, which holds the values. */
const own = (m) => (Array.isArray(m) ? m[m.length - 1] : m);
/** Panes the crew looks through; HUD plates, gauges and visors are small and stay. (Not the 737's glass_cockpit: one-sided, it is not drawn from inside.) */
const PANES = /^(canopy_glass|canopy_glass_rt|canopy_glass_int|f22_canopy_rt|cockpit_glass|glass)$/;

const VERT = /* glsl */`
uniform samplerCube tEnv; uniform float uEnv, uLast, uAlpha, uRough, uMetal, uBack, uTint; uniform vec3 uColor, uF0, uF90, uSun, uSunDir;
varying vec3 vLight;
#if NUM_POINT_LIGHTS > 0
struct PointLight { vec3 position; vec3 color; float distance; float decay; };
uniform PointLight pointLights[NUM_POINT_LIGHTS];
#endif
#include <common>
#include <logdepthbuf_pars_vertex>
vec3 toWorld(vec3 d) { return normalize((vec4(d, 0.0) * viewMatrix).xyz); }
void main() {
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * at;
  #include <logdepthbuf_vertex>
  vec3 v = normalize(-at.xyz), n = normalize(normalMatrix * normal);
  float side = dot(n, v) < 0.0 ? -1.0 : 1.0, nv = abs(dot(n, v));
  n *= side;
  // what a smooth surface gives back of the sky (Karis 2014, the split sum in closed form)
  vec4 r = uRough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  vec2 ab = vec2(-1.04, 1.04) * (min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y) + r.zw;
  vec3 mirrored = uF0 * ab.x + uF90 * ab.y;
  vec3 light = textureLod(tEnv, toWorld(n), uLast).rgb * uEnv;                                             // (all around: divided by pi)
  vec3 sky = textureLod(tEnv, toWorld(reflect(-v, n)), uLast * uRough * (2.0 - uRough)).rgb * uEnv;
  light += uSun * max(dot(n, normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)), 0.0) * RECIPROCAL_PI;
#if NUM_POINT_LIGHTS > 0
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {   // (three's fall-off; without a range: 1 / d^decay)
    vec3 to = pointLights[i].position - at.xyz; float d = max(length(to), 0.01), fall = 1.0 / max(pow(d, pointLights[i].decay), 0.01);
    if (pointLights[i].distance > 0.0) fall *= pow2(saturate(1.0 - pow4(d / pointLights[i].distance)));
    light += pointLights[i].color * fall * max(dot(n, to / d), 0.0) * RECIPROCAL_PI;
  }
#endif
  vLight = uColor * (1.0 - uMetal) * (1.0 - mirrored) * light * uTint + sky * mirrored * (side < 0.0 ? uBack : 1.0);
}`;
const FRAG = /* glsl */`
uniform float uAlpha, uOver;
varying vec3 vLight;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(vLight, uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= uOver;
}`;

// The sun reaches the inner side of a canopy only through the canopy. Below the sills the fuselage is in the way, which the shadow map does not
// show on the glass: in a vertical climb with the sun under the floor its mirror image burned beside the head-up display. Twice: once of the
// light itself and once of the disk in the sky map (environment.js), which is kept to the brightness of the sky around it instead.
const SUNS = ['getSunLightInfo( sunLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );'].reduce((t, sun) => t.replaceAll(sun, sun + ' directLight.color *= uSunIn;'), THREE.ShaderChunk.lights_fragment_begin);
const SKY = `#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( RE_IndirectSpecular )
  radiance = mix( min( radiance, iblIrradiance * ( 2.0 * RECIPROCAL_PI ) ), radiance, uSunIn );
#endif`;
function sunFromAbove(m, sunIn) {
  after(m, '/sun-in', (sh) => { sh.uniforms.uSunIn = sunIn; sh.fragmentShader = 'uniform float uSunIn;\n' + sh.fragmentShader.replace('#include <lights_fragment_begin>', SUNS).replace('#include <lights_fragment_maps>', SKY); });
}
/** 0 … 1: how much of the sun comes in over the sills; `up` is the aircraft's own up. */
export const sunInside = (up, sunDir) => THREE.MathUtils.smoothstep(up.dot(sunDir), -0.1, 0.12);

/** The simple material with the look of `src` (one program for every aircraft: the differences are numbers). */
export function innerGlassMaterial(src) {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, {
    tEnv: { value: null }, uEnv: { value: 1 }, uLast: { value: 0 }, uAlpha: { value: 0 }, uRough: { value: 0 }, uMetal: { value: 0 }, uBack: { value: 1 }, uTint: { value: 1 }, uOver: { value: 1 },
    uColor: { value: new THREE.Color() }, uF0: { value: new THREE.Color() }, uF90: { value: new THREE.Vector3(1, 1, 1) }, uSun: { value: new THREE.Color(0, 0, 0) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  }]);
  const m = new THREE.ShaderMaterial({ name: src.name, uniforms: u, vertexShader: VERT, fragmentShader: FRAG, lights: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true });
  m.forceSinglePass = true;   // (both walls at once: their order does not show)
  return m;
}

/** The numbers of the full material, as they are now (rigs change opacity and shine with the view), and of the light around. */
export function matchGlass(m, src, { env = null, envIntensity = 1, sun = null, sunDir = null } = {}) {
  const u = m.uniforms, metal = src.metalness, spec = src.specularIntensity ?? 1, f = (((src.ior ?? 1.5) - 1) / ((src.ior ?? 1.5) + 1)) ** 2, tint = src.specularColor;
  u.uAlpha.value = src.opacity; u.uRough.value = Math.max(src.roughness, 0.045); u.uMetal.value = metal;
  u.uColor.value.copy(src.color);
  const F = (c, k) => { const plain = Math.min(1, f * (tint ? tint[k] : 1)) * spec; return plain + (c - plain) * metal; };
  u.uF0.value.setRGB(F(src.color.r, 'r'), F(src.color.g, 'g'), F(src.color.b, 'b'));
  u.uF90.value.setScalar(spec + (1 - spec) * metal);
  // the fighters' own glass (premultiplied) adds its shine on top of the picture and dims it on the far side; plain glass blends all of it
  const own = !!src.premultipliedAlpha;
  u.uBack.value = own ? 0.22 : 1; u.uTint.value = own ? src.opacity : 1; u.uOver.value = own ? 1 : src.opacity;
  if (env) { u.tEnv.value = env; u.uEnv.value = envIntensity; u.uLast.value = Math.max(0, (env.mipmaps?.length || 1) - 1); }
  if (sun) u.uSun.value.copy(sun);
  if (sunDir) u.uSunDir.value.copy(sunDir);
}

/**
 * Gives a rig's canopy the simple material while the view is the cockpit and wanted() says so. rig.setView keeps its meaning; it is called
 * every frame, so a preset picked in flight counts from the next one. around(): the light (matchGlass). rig.canopyInside: materials the rig
 * itself puts on its canopy for the cockpit.
 */
export function installInnerGlass(rig, wanted, around) {
  const panes = [];
  rig.object.traverse((o) => { if (o.isMesh && own(o.material)?.transparent && PANES.test(own(o.material).name)) panes.push({ mesh: o, full: null, plain: null }); });
  if (!panes.length || !rig.setView) return null;
  const setView = rig.setView, plain = new Map(), sunIn = { value: 1 }, up = new THREE.Vector3();
  for (const m of new Set([...panes.map((p) => own(p.mesh.material)), ...(rig.canopyInside || [])])) if (m.isMeshStandardMaterial) sunFromAbove(m, sunIn);
  const simple = (src) => { let m = plain.get(src); if (!m) plain.set(src, m = innerGlassMaterial(src)); return m; };
  const fit = (on) => {
    const light = on && around();
    if (on && !light?.env?.isCubeTexture) on = false;   // (three's filtered sky map; anything else: the full material knows)
    for (const p of panes) {
      const o = p.mesh;
      if (o.material !== p.plain) { p.full = o.material; p.plain = null; }   // (the rig has set its own, or nothing is set yet)
      if (!on) { if (p.plain) { o.material = p.full; p.plain = null; } continue; }
      o.material = p.plain = simple(own(p.full));
      matchGlass(p.plain, own(p.full), light);
    }
  };
  rig.setView = function (view) {
    // the rig must find its own material in place
    for (const p of panes) if (p.plain && p.mesh.material === p.plain) { p.mesh.material = p.full; p.plain = null; }
    const r = setView.call(this, view), dir = view === 'cockpit' ? around()?.sunDir : null;
    sunIn.value = dir ? sunInside(up.setFromMatrixColumn(rig.object.matrixWorld, 1).normalize(), dir) : 1;
    fit(view === 'cockpit' && wanted());
    return r;
  };
  return {
    panes,
    /** Compiles the simple material before it is needed (compile: a mesh → a promise). */
    warm(compile) {
      const light = around();
      if (!wanted() || panes[0].plain || !light?.env?.isCubeTexture) return null;
      const o = panes[0].mesh, full = o.material;
      o.material = simple(own(full));
      matchGlass(o.material, own(full), light);
      try { return compile(o); } finally { o.material = full; }
    },
    dispose() { for (const m of plain.values()) m.dispose(); },
  };
}

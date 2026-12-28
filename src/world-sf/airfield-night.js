// The player and camera can be millions of metres from the World origin.
// Compose view -> aircraft once in double precision. All the receivers use
// that small transform, including sloping, re-draped and rotated fields.
import * as THREE from 'three';
import { NIGHTFX } from './night.js';

const view = new THREE.Matrix4(), body = new THREE.Vector4(), gear = new THREE.Vector4();
const structure = new THREE.Vector4(), wheels = { value: 1 };
const nose = new THREE.Vector4(), wing = new THREE.Vector4();
const optics = { value: 0 }; // 0 original spot, 1 nose and wings, 2 single fixed-wing lamp
const uniforms = {
  uFieldView: { value: view }, uFieldBody: { value: body }, uFieldGear: { value: gear },
  uFieldStructure: { value: structure }, uFieldWheels: wheels,
  uFieldNose: { value: nose }, uFieldWing: { value: wing }, uFieldOptics: optics,
};
let current, lights, spot;

function bind(rig, spec) {
  current = rig;
  lights = rig?.__lights;
  spot = lights?.find(l => l.isSpotLight && l.userData.forwardLights);
  optics.value = 0; // also preserves the helicopter's steerable searchlight
  body.x = 0;
  if (!rig?.contacts || !spec || spec.category === 'helicopter') return;
  const front = rig.contacts.find(c => c.kind === 'nose')?.position;
  const trucks = rig.contacts.filter(c => c.kind === 'main');
  if (!front || !trucks.length || !(spec.length > 0 && spec.span > 0)) return;
  let z = 0, x = 0;
  for (const { position: p } of trucks) { z += p.z; x += Math.abs(p.x); }
  gear.set(x / trucks.length, z / trucks.length, front.z, front.y);
  body.set(spec.span / 2, spec.length / 2, spec.fuselageRadius || 1, spec.chord || spec.length * .13);
  const pod = spec.structure?.nacelle;
  structure.set(pod?.x || 0, pod?.z || 0, pod?.clearance || 0, spec.structure?.wingtip?.z ?? .2*body.x);
  const lamps = spot?.userData.forwardLights;
  if (lamps?.nose && lamps.wing) optics.value = 1;
  else if (spec.category === 'fighter') optics.value = 2;
}

export function updateFieldView(rig, spec, camera, extension = 1) {
  if (rig !== current || rig?.__lights !== lights) bind(rig, spec);
  if (!rig || !body.x) return;
  wheels.value = THREE.MathUtils.smoothstep(extension, .65, .98);
  rig.object.updateWorldMatrix(true, false);
  camera.updateWorldMatrix(true, false);
  view.copy(rig.object.matrixWorld).invert().multiply(camera.matrixWorld);
  const lamps = spot?.userData.forwardLights;
  if (optics.value !== 1) return;
  // Relative to the intensity already carried by Three's one light. In a
  // combined setting the taxi beam still steers beneath the fixed pair.
  const k = spot.intensity > 0 ? 1 / spot.intensity : 0;
  nose.set(lamps.nose.y, lamps.nose.z, lamps.steer, lamps.taxi ? 11000 * k : 0);
  wing.set(lamps.wing.x, lamps.wing.y, lamps.wing.z, lamps.landing ? 68000 * k : 0);
}

const fieldHead = `
uniform mat4 uFieldView;
uniform int uFieldOptics;
uniform vec4 uFieldStructure;
uniform float uFieldWheels;
uniform vec4 uFieldBody, uFieldGear, uFieldNose, uFieldWing;

// A soft sky occlusion footprint. Each receiver measures its own clearance
// in the model frame: the wheels lift first at rotation, not all at once.
float fieldVisibility(vec3 p) {
  float gap = abs(p.y - uFieldGear.w);
  if (uFieldBody.x == 0. || gap > 4. || abs(p.z) > uFieldBody.y * 1.2 || abs(p.x) > uFieldBody.x*1.1) return 1.;
  float x = abs(p.x), r = uFieldBody.z;
  float tube = (1. - smoothstep(.4*r, 2.5*r, x)) *
               (1. - smoothstep(.72, 1.08, abs(p.z) / uFieldBody.y));
  float span = x / uFieldBody.x;
  float chord = uFieldBody.w * (1. - .6*min(1., span));
  float sweep = mix(-.42*uFieldBody.w, uFieldStructure.w, min(1., span));
  float foil = (1. - smoothstep(.45, 1.1, span)) *
               (1. - smoothstep(.2*chord, 1.4*chord, abs(p.z - sweep)));
  float shade = max(.51*tube,.32*foil)*(1. - smoothstep(.3,4.,gap));
  // The underslung engines sit much closer to the ramp than the wing.
  // Use each model's existing strike stations and nacelle clearance.
  if (uFieldStructure.x > 0.) {
    vec2 pod = (vec2(x,p.z) - uFieldStructure.xy) * vec2(1.,.58) / r;
    shade = max(shade, .58 * (1. - smoothstep(.12,1.55,dot(pod,pod))) *
                (1. - smoothstep(.5,3.,gap + uFieldStructure.z)));
  }
  vec2 a = vec2(x, p.z) - uFieldGear.xy;
  vec2 b = vec2(x, p.z - uFieldGear.z);
  float wheel = 1. - smoothstep(.12, 1., min(dot(a,a)/(.6*r*r), dot(b,b)/(.23*r*r)));
  return (1. - shade) * (1. - .62*wheel*uFieldWheels*(1. - smoothstep(.15,1.1,gap)));
}
`;

// An incident flux vector per socket. Adding vectors retains the cosine
// response on a slope with just one BRDF evaluation. The effective source
// areas soften the near field, where a point light would burn out the paint.
// The two axes and cutoffs are in aircraft space, never locked to the eye.
const forward = `
#if NUM_SPOT_LIGHTS == 1
// Glass beads on painted markings return more light toward the source.
// Roll off in the strong near beam. The same BRDF, rubber and paint wear
// still apply, and a side view or an unlit marking gets no extra light.
vec3 fieldReturn(vec3 incident, vec3 ray, vec3 pos) {
  #ifdef FIELD_BEADS
    float aligned = smoothstep(.972, .999, dot(ray, normalize(-pos)));
    float weak = 1. - smoothstep(2.5, 12., max3(incident));
    return incident * (1. + 3. * weak * aligned);
  #else
    return incident;
  #endif
}
vec3 fieldLanding(vec3 d) {
  float rr = dot(d,d);
  vec3 L = d * inversesqrt(max(.01,rr));
  float az = 1. - smoothstep(.035,.265,abs(L.x));
  float el = 1. - smoothstep(.036,.16,abs(L.y - .073));
  return L * (az * el * smoothstep(.85,.96,L.z) * uFieldWing.w / (rr + 3000.));
}
void fieldSpot(const in SpotLight lamp, const in vec3 pos, out IncidentLight light) {
  if (uFieldOptics == 0) { getSpotLightInfo(lamp,pos,light); return; }
  light.color = vec3(0.);
  light.direction = lamp.direction;
  light.visible = false;
  // The smaller jets use their own moving gear lamp. Keep its position,
  // azimuth, range, power ratio and stow logic. Limit the upward spill as
  // the nose strut unloads, and spread the lower lobe across the pavement.
  if (uFieldOptics == 2) {
    if (lamp.color.r <= 0.) return;
    vec3 d = lamp.position - pos;
    float rr = dot(d,d), reach = lamp.distance*lamp.distance;
    if (rr >= reach) return;
    light.direction = d * inversesqrt(max(.01, rr));
    vec3 axis = mat3(uFieldView)*lamp.direction;
    vec3 L = mat3(uFieldView)*light.direction;
    float az = smoothstep(.79,.99,dot(L.xz,axis.xz));
    float el = 1. - smoothstep(.05,.18,abs(L.y - clamp(axis.y,.055,.16)));
    float falloff = 1. - smoothstep(.36*reach,reach,rr);
    vec3 incident = lamp.color * (32.*az*el*falloff/(rr + 190.));
    light.color = fieldReturn(incident, light.direction, pos);
    light.visible = az*el > 0.;
    return;
  }
  if (uFieldNose.w + uFieldWing.w == 0.) return;
  vec3 p = (uFieldView * vec4(pos,1.)).xyz;
  if (p.z > 0. || p.z < -560.) return;
  vec3 flux = vec3(0.);
  if (uFieldNose.w > 0. && p.z < uFieldNose.y && p.z > uFieldNose.y - 115.) {
    vec3 d = vec3(0.,uFieldNose.xy) - p;
    float rr = dot(d,d);
    vec3 L = d * inversesqrt(max(.01, rr));
    float el = 1. - smoothstep(.04,.19,abs(L.y - .09));
    float az = 1. - smoothstep(.14,.73,abs(L.x + uFieldNose.z*L.z));
    float turnoff = smoothstep(.42,.91,L.z);
    flux = L * (el * (.74*az + .26*turnoff) * smoothstep(.32,.68,L.z) *
                (1. - smoothstep(3600.,13225.,rr)) * uFieldNose.w / (rr + 260.));
  }
  if (uFieldWing.w > 0.) {
    vec3 d = uFieldWing.xyz - p;
    vec3 pair = fieldLanding(d);
    d.x -= 2.*uFieldWing.x;
    flux += (pair + fieldLanding(d)) * (1. - smoothstep(310.,560.,-p.z));
  }
  float energy = length(flux);
  if (energy > 0.) {
    light.direction = (flux / energy) * mat3(uFieldView);
    light.color = fieldReturn(lamp.color * energy, light.direction, pos);
    light.visible = true;
  }
}
#define getSpotLightInfo fieldSpot
#endif
`;

const groundLight = `
  vec3 fieldP = (uFieldView * vec4(-vViewPosition, 1.)).xyz;
  float visibilityBelow = fieldVisibility(fieldP);
  // Local sky adaptation after dusk. Keep the rubber, slab joints, paint
  // wear and colour in the response, including where the lamps are off.
  float nearby = 1. - smoothstep(90.,640.,length(vViewPosition));
  vec3 fieldSky = vec3(.092,.102,.127) * (.16 + .84*nearby);
  vec3 albedo = material.diffuseColor;
  reflectedLight.indirectDiffuse += albedo * fieldSky / (.61 + max3(albedo));
  reflectedLight.indirectDiffuse *= visibilityBelow;
  reflectedLight.indirectSpecular *= visibilityBelow;
  reflectedLight.directDiffuse *= visibilityBelow;
  reflectedLight.directSpecular *= visibilityBelow;
`;

export function fieldNight(ctx) {
  return ctx.nightK > 0 && NIGHTFX.apt && !ctx.renderer?.isWebGPURenderer;
}

// Wrap the original material last. Keep depth bias, rubber and cloud
// hooks intact. No changes to global chunks, geometry, daytime or WebGPU.
export function fieldReceiver(mat, markings = false) {
  const compile = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey() + (markings ? '/beads' : '');
  const head = markings ? '#define FIELD_BEADS\n' + fieldHead : fieldHead;
  mat.customProgramCacheKey = () => key + '/field-night';
  mat.onBeforeCompile = (sh, renderer) => {
    compile.call(mat, sh, renderer);
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = head + sh.fragmentShader
      .replace('#include <lights_pars_begin>', '#include <lights_pars_begin>\n' + forward)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + groundLight);
  };
  return mat;
}

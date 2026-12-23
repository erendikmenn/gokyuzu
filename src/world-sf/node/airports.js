// Airport ground on the node path (docs/perf/webgpu-port.md): pavement and paint layers with the depth pull of
// depthBias as a depthNode in the backend's depth mode (src/core/node-depth.js). Node-only. GLSL reference:
// src/world-sf/airports_ground.js (depthBias, RUBBER_GLSL, pavementMaterial, paintMaterial), airports_extras.js.
import {
  Fn, vec2, vec3, vec4, float, attribute, positionLocal, modelViewMatrix, varying, texture, materialReference, materialColor,
  materialRoughness, materialOpacity, vertexColor, smoothstep, clamp, mix, max, min, abs, floor, fract, sin, select,
} from 'three/tsl';
import { registerPort, nodeEnv } from '../../core/node-ports.js';
import { biasedDepthNode } from '../../core/node-depth.js';
import { SINK } from '../airports_ground.js';

const UD = (name, type) => materialReference(`userData.uniforms.${name}.value`, type);

/** rubberAmount(rw) (the texture is sampled before the early-out: uniform control flow) */
function rubberAmount(rw, tRubber, uRubber) {
  const at = abs(rw.x);
  const lat = max(float(1).sub(smoothstep(4, 12.5, abs(at.sub(3.5)))), float(1).sub(smoothstep(0, 2.2, abs(at.sub(6.2)))).mul(0.55));
  const a = smoothstep(60, 260, rw.z).mul(float(1).sub(smoothstep(550, 1250, rw.z)));
  const b = smoothstep(60, 260, rw.w).mul(float(1).sub(smoothstep(550, 1250, rw.w)));
  const tail = float(1).sub(smoothstep(1200, 2200, min(max(rw.z, 0), max(rw.w, 0)))).mul(0.18);
  const env = max(max(a, b), tail).mul(lat);
  const streak = texture(tRubber, vec2(rw.x.div(16), rw.y.div(128))).r;
  const v = clamp(env.mul(streak.mul(0.9).add(0.35)), 0, 1).mul(uRubber);
  return select(rw.z.lessThan(-1000).and(rw.w.lessThan(-1000)), float(0), v);
}

// key 'apt-bias-<layer>-<material name>' (depthBias customProgramCacheKey); the name fixes the variant (rubber: runway)
registerPort(/^apt-bias-\d-/, (m, key, convert) => {
  const nm = convert(m);
  const [, layer, name] = /^apt-bias-(\d)-(.*)$/.exec(key);
  nm.depthNode = biasedDepthNode(nodeEnv.depth, +layer);
  const u = m.userData.uniforms;
  if (!u) return nm;   // (a plain biased material, e.g. the flood-light pools)
  // close to the camera a layer sinks to the ground the wheels stand on (sinkVertex)
  nm.positionNode = Fn(() => {
    const p = positionLocal.toVar(), d = modelViewMatrix.mul(vec4(p, 1)).xyz.length();
    const sink = u.uSinkRw ? select(max(attribute('aRw', 'vec4').z, attribute('aRw', 'vec4').w).greaterThan(-1000), UD('uSinkRw', 'float'), UD('uSink', 'float')) : UD('uSink', 'float');
    return p.sub(vec3(0, sink.mul(float(1).sub(smoothstep(SINK.from, SINK.to, d))), 0));
  })();
  const vRw = varying(attribute('aRw', 'vec4'));
  const wxz = varying(positionLocal.xz).add(UD('uBase', 'vec2'));   // (relative to the field, see patternBase)
  const tMacro = u.tMacro.value, tRubber = u.tRubber.value;
  const uRubber = UD('uRubber', 'float');
  if (name === 'apt-paint') {
    // after color_fragment: the vertex colour is applied before the wear (three would multiply it after colorNode)
    nm.vertexColors = false;
    nm.colorNode = Fn(() => {
      const c = materialColor.rgb.mul(vertexColor().rgb).toVar();
      const wear = texture(u.tPaint.value, wxz.div(4)).r, wear2 = texture(tMacro, wxz.div(60)).r;
      const cover = clamp(wear.mul(wear2.mul(0.5).add(0.75)), 0, 1);
      c.assign(mix(vec3(0.075, 0.075, 0.078), c, cover.mul(0.65).add(0.35)));
      c.assign(mix(c, vec3(0.02), rubberAmount(vRw, tRubber, uRubber).mul(0.8)));
      return vec4(c, materialOpacity);
    })();
    return nm;
  }
  const rubber = name === 'apt-runway';
  const uMacroScale = UD('uMacroScale', 'float');
  const rub = rubber ? rubberAmount(vRw, tRubber, uRubber).toVar('aptRub') : float(0);
  nm.colorNode = Fn(() => {
    const c = materialColor.rgb.toVar();   // (colour × map, as map_fragment)
    const mac = texture(tMacro, wxz.mul(uMacroScale)).r.mul(2).sub(1);
    const mac2 = texture(tMacro, wxz.mul(uMacroScale).mul(7.3).add(0.37)).r.mul(2).sub(1);
    c.mulAssign(mac.mul(0.30).add(mac2.mul(0.12)).add(1));
    if (rubber) {   // paving lanes: per-lane tone, thin joints, oily centre band
      const lane = floor(vRw.x.add(60).div(7.62));
      const lh = fract(sin(lane.mul(12.9898).add(floor(vRw.y.div(400)).mul(3.1))).mul(43758.5453));
      c.mulAssign(lh.mul(0.07).add(0.965));
      const lj = abs(fract(vRw.x.add(60).div(7.62)).sub(0.5)).mul(7.62);
      c.mulAssign(float(1).sub(float(1).sub(smoothstep(3.70, 3.79, lj)).mul(0.10)));
      const oil = float(1).sub(smoothstep(0.6, 2.2, abs(vRw.x))).mul(texture(tRubber, vec2(vRw.x.div(5), vRw.y.div(60))).r.mul(0.5).add(0.5));
      c.mulAssign(float(1).sub(oil.mul(0.12)));
    }
    c.assign(mix(c, vec3(0.018, 0.018, 0.02), rub.mul(0.85)));
    return vec4(c, materialOpacity);
  })();
  if (rubber) nm.roughnessNode = mix(materialRoughness, 0.62, rub.mul(0.8));
  return nm;
}, 'airport ground', { refresh: 'observe' });

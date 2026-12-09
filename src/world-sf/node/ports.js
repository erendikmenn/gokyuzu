// The SF game's ported materials for the node path (src/core/node-ports.js; docs/perf/webgpu-port.md): world modules
// and aircraft. Node-only. The GLSL in the named module stays the reference: change both together.
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, vec3, vec4, float, uv, attribute, positionLocal, positionGeometry, normalLocal, modelViewMatrix,
  modelWorldMatrix, cameraViewMatrix, cameraProjectionMatrix, cameraPosition, cameraNear, cameraFar, materialReference,
  reference, varying, varyingProperty, normalize, smoothstep, clamp, max, min, mix, length, exp, dot, fract, step, select,
  degrees, asin, atan, viewZToLogarithmicDepth,
} from 'three/tsl';
import { registerPort, registerObjectPort, withSource, nodeEnv } from '../../core/node-ports.js';
import { pointsSprite, px } from '../../core/node-sprites.js';
import './environment.js';
import './terrain.js';
import './airports.js';
import './city.js';
import './aircraft.js';
import { createNodeShadowEconomy } from './shadows.js';

nodeEnv.shadowEconomy = createNodeShadowEconomy;   // (environment-shadows.js createShadowEconomy on the node path)

const UD = (name, type) => materialReference(`userData.uniforms.${name}.value`, type);

// ---- landmarks.js -----------------------------------------------------------------------------------------------
// aviation / lamp glow (createGlow): additive sprites with a pixel-size floor; the GLSL writes linear colour (no
// colorspace_fragment)
registerObjectPort('sf-landmark-lights', (points) => {
  const { nm, attr, finish } = pointsSprite(points);
  nm.rawOutput = true;
  const u = points.material.uniforms;
  const uScale = reference('value', 'float', u.uScale), uMinPx = reference('value', 'float', u.uMinPx);
  const iPos = attr('position'), iCol = attr('aColor'), iSize = attr('aSize');
  nm.positionNode = iPos;
  const pxSize = iSize.mul(uScale).div(max(modelViewMatrix.mul(vec4(iPos, 1)).z.negate(), 0.1));
  nm.sizeNode = px(clamp(pxSize, uMinPx, 256));
  const vFade = varying(clamp(pxSize.div(uMinPx), 0.35, 1)), vColor = varying(iCol);
  nm.colorNode = Fn(() => {
    const r = length(uv().sub(0.5)).mul(2);
    If(r.greaterThan(1), () => { Discard(); });
    const halo = exp(r.mul(r).mul(-5));
    const core = float(1).sub(smoothstep(0, 0.32, r));   // (GLSL smoothstep(0.32, 0.0, r): reversed edges are undefined in WGSL)
    return vec4(vColor.mul(halo.mul(0.9).add(core.mul(1.6))).mul(vFade), 1);
  })();
  return finish();
}, 'sf landmark lights');

// ropes (widenRopes): match the WebGL pixel expansion and per-material fade distance
registerPort('lm-rope', (m, key, convert) => {
  const nm = convert(m);
  const uLmPixel = UD('uLmPixel', 'float');
  const dist = max(modelViewMatrix.mul(vec4(positionLocal, 1)).z.negate(), 0);
  const fadeDist = dist.mul(UD('uLmFadeScale', 'float'));
  nm.positionNode = positionLocal.add(normalize(normalLocal).mul(dist.mul(uLmPixel).mul(0.5)).mul(float(1).sub(smoothstep(2500, 4000, fadeDist))));
  return nm;
}, 'landmark ropes', { refresh: 'observe' });

// merged far LODs (farMaterial): roughness / metalness / emission per vertex instead of per material
registerPort('lm-far', (m, key, convert) => {
  const nm = convert(m);
  const pbr = attribute('aLmPbr', 'vec2'), emit = attribute('aLmEmit', 'vec4');
  nm.roughnessNode = pbr.x;
  nm.metalnessNode = pbr.y;
  nm.emissiveNode = emit.rgb.mul(mix(1, UD('uLmLamp', 'float'), emit.w));
  return nm;
}, 'landmark far LODs', { refresh: 'observe' });

// ---- airports_lights.js -----------------------------------------------------------------------------------------
// one instanced camera-facing quad per light (VS / FS): beam, PAPI, flashers, beacon, pixel-size floor, extinction
registerPort('apt-lights', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  const U = (name, type) => materialReference(`uniforms.${name}.value`, type);
  const uTime = U('uTime', 'float'), uDay = U('uDay', 'float'), uPxScale = U('uPxScale', 'float'), uMinPx = U('uMinPx', 'float');
  // (uViewport: the drawing-buffer size, set by updateLights)
  const uGain = U('uGain', 'float'), uFogDensity = U('uFogDensity', 'float'), uFarFade = U('uFarFade', 'float'), uViewport = U('uViewport', 'vec2');
  const iPos = attribute('iPos', 'vec3'), iCol = attribute('iCol', 'vec4'), iDir = attribute('iDir', 'vec4'), iPar = attribute('iPar', 'vec4');
  const vCol = varyingProperty('vec3', 'vAptCol'), vQ = varyingProperty('vec2', 'vAptQ'), vViewZ = varyingProperty('float', 'vAptViewZ');
  nm.vertexNode = Fn(() => {
    const wp = modelWorldMatrix.mul(vec4(iPos, 1)).xyz;
    const toCam = normalize(cameraPosition.sub(wp));
    const dist0 = max(length(cameraPosition.sub(wp)), 0.1);
    const rw = max(iCol.w, uMinPx.mul(3).mul(dist0).div(uPxScale));
    const mv = cameraViewMatrix.mul(vec4(wp.add(toCam.mul(min(rw.add(dist0.mul(0.08)), dist0.mul(0.5)))), 1));
    const dist = max(mv.z.negate(), 0.1);
    const I = mix(1, iPar.w.mul(0.55), uDay).toVar();
    const col = iCol.rgb.toVar();
    const kind = iPar.x;
    If(iDir.w.greaterThan(-1), () => {
      const c = dot(normalize(vec3(toCam.x, 0, toCam.z)), iDir.xyz);
      I.mulAssign(smoothstep(iDir.w.sub(0.15), iDir.w.add(0.2), c));
      I.mulAssign(smoothstep(-0.05, 0.02, toCam.y).mul(float(1).sub(smoothstep(0.55, 0.9, toCam.y).mul(0.8))));
    });
    If(kind.greaterThan(0.5).and(kind.lessThan(1.5)), () => {   // sequenced flasher
      const t = fract(uTime.mul(2).sub(iPar.y.mul(0.5)));
      I.mulAssign(select(t.lessThan(0.08), mix(6, 3, uDay), 0));
    }).ElseIf(kind.greaterThan(1.5).and(kind.lessThan(2.5)), () => {   // PAPI
      const el = degrees(asin(clamp(toCam.y, -1, 1)));
      const w = smoothstep(iPar.z.sub(0.06), iPar.z.add(0.06), el);
      col.assign(mix(vec3(1, 0.03, 0.02), vec3(1, 0.95, 0.85), w));
    }).ElseIf(kind.greaterThan(2.5).and(kind.lessThan(3.5)), () => {   // wig-wag
      I.mulAssign(float(0.08).add(step(0.5, fract(uTime.mul(0.8).add(iPar.y))).mul(1.1)));
    }).ElseIf(kind.greaterThan(3.5).and(kind.lessThan(4.5)), () => {   // rotating beacon
      const a = atan(toCam.x, toCam.z).div(6.2831853);
      const ph = fract(uTime.mul(0.2).add(a));
      const b1 = ph.sub(0.25).mul(18), b2 = ph.sub(0.75).mul(18);   // (x·x: pow() of a negative base is undefined)
      const beam = exp(b1.mul(b1).negate()).add(exp(b2.mul(b2).negate()));
      col.assign(select(ph.lessThan(0.5), vec3(0.2, 1, 0.45), vec3(1, 0.95, 0.9)));
      I.mulAssign(float(0.15).add(beam.mul(3)));
    }).ElseIf(kind.greaterThan(4.5), () => {   // obstruction flash
      I.mulAssign(float(0.05).add(step(0.65, fract(uTime.mul(0.667).add(iPar.y))).mul(1.2)));
    });
    const natural = iCol.w.mul(uPxScale).div(dist).mul(mix(1.3, 0.5, uDay));
    const pxs = clamp(natural, uMinPx.mul(mix(2.1, 1.6, uDay)), uMinPx.mul(mix(12, 5, uDay)));
    I.mulAssign(mix(0.35, 1, clamp(natural.div(uMinPx), 0, 1)));
    I.mulAssign(exp(uFogDensity.negate().mul(dist)).mul(float(1).sub(smoothstep(uFarFade.mul(0.7), uFarFade, dist))));
    vCol.assign(col.mul(I).mul(uGain));
    const corner = positionGeometry.xy.toVar();
    vQ.assign(corner);
    If(corner.y.lessThan(0), () => { corner.y.mulAssign(0.35); });
    vViewZ.assign(mv.z);
    const clip = cameraProjectionMatrix.mul(mv).toVar();
    clip.xy.addAssign(corner.mul(pxs).div(uViewport).mul(2).mul(clip.w));
    If(I.lessThan(0.002), () => { clip.assign(vec4(2, 2, 2, 1)); });
    return clip;
  })();
  // log depth is written from positionView (the quad corner here): give it the light's view depth
  if (nodeEnv.depth === 'log') nm.depthNode = viewZToLogarithmicDepth(vViewZ, cameraNear, cameraFar);
  nm.colorNode = Fn(() => {
    const r2 = dot(vQ, vQ);
    If(r2.greaterThan(1), () => { Discard(); });
    const core = exp(r2.mul(-18)), halo = exp(r2.mul(-4.5)).mul(0.16);
    return vec4(vCol.mul(core.mul(2).add(halo)), 1);
  })();
  return nm;
}, 'airport lights');

// The SF game's ported materials for the node path (src/core/node-ports.js; docs/perf/webgpu-port.md): world modules
// and aircraft. Node-only. The GLSL in the named module stays the reference: change both together.
import {
  Fn, If, Discard, vec4, float, uv, attribute, positionLocal, normalLocal, modelViewMatrix, materialReference, reference,
  varying, normalize, smoothstep, clamp, max, mix, length, exp,
} from 'three/tsl';
import { registerPort, registerObjectPort } from '../../core/node-ports.js';
import { pointsSprite, px } from '../../core/node-sprites.js';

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

// ropes (widenRopes): pushed out along the normal so a rope stays about 1 px wide, fading the push out at 4 km
registerPort('lm-rope', (m, key, convert) => {
  const nm = convert(m);
  const uLmPixel = UD('uLmPixel', 'float');
  const dist = max(modelViewMatrix.mul(vec4(positionLocal, 1)).z.negate(), 0);
  nm.positionNode = positionLocal.add(normalize(normalLocal).mul(dist.mul(uLmPixel).mul(0.5)).mul(float(1).sub(smoothstep(2500, 4000, dist))));
  return nm;
}, 'landmark ropes');

// merged far LODs (farMaterial): roughness / metalness / emission per vertex instead of per material
registerPort('lm-far', (m, key, convert) => {
  const nm = convert(m);
  const pbr = attribute('aLmPbr', 'vec2'), emit = attribute('aLmEmit', 'vec4');
  nm.roughnessNode = pbr.x;
  nm.metalnessNode = pbr.y;
  nm.emissiveNode = emit.rgb.mul(mix(1, UD('uLmLamp', 'float'), emit.w));
  return nm;
}, 'landmark far LODs');


// Aircraft materials on the node path (docs/perf/webgpu-port.md). Node-only. GLSL reference: the named model.js.
import {
  Fn, If, Discard, vec3, vec4, float, positionGeometry, positionView, normalViewGeometry, varying, materialReference,
  materialColor, smoothstep, clamp, mix, max, min, abs, pow, length, normalize, dot, atan, floor, select,
} from 'three/tsl';
import { registerPort } from '../../core/node-ports.js';

const UD = (name) => materialReference(`userData.uniforms.${name}.value`, 'float');
const rs = (e0, e1, x) => float(1).sub(smoothstep(e1, e0, x));   // (GLSL smoothstep with e0 > e1)
const HALF_PI = 1.5707963;

// ---- uh60/model.js: motion-blurred rotor disc (rotorGLSL + makeRotorDiscMaterial), key 'uh60rotor-<xz|yz>' ------------
// (the disc's hashed-alpha shadow, customDepthMaterial 'uh60rotor-depth-*', is not ported yet: webgpu-port.md)
registerPort(/^uh60rotor-(xz|yz)$/, (m, key, convert) => {
  const nm = convert(m);
  const xz = key.endsWith('xz');
  const U = Object.fromEntries(['uPsi', 'uDelta', 'uFade', 'uR', 'uRoot', 'uChord', 'uTip', 'uSweep', 'uTaper', 'uCuffR', 'uCuffW',
    'uBase', 'uGhost', 'uRing', 'uFres', 'uMaxA'].map((k) => [k, UD(k)]));
  const p = varying(positionGeometry);
  const chord = (r) => {
    const k = max(r.sub(U.uTip).div(U.uR.sub(U.uTip)), 0);
    const c = select(r.greaterThan(U.uTip), U.uChord.mul(float(1).sub(U.uTaper.mul(pow(k, 1.2)))), U.uChord);
    return select(r.lessThan(U.uRoot), U.uCuffW, c);
  };
  const bladeCov = (rel, r) => {
    const c = chord(r);
    const off = select(r.greaterThan(U.uTip), r.sub(U.uTip).mul(U.uSweep).negate(), select(r.lessThan(U.uRoot), U.uCuffW.mul(0.5).sub(c.mul(0.25)), float(0)));
    const s = rel.mul(r);
    const a = s.sub(off.add(c.mul(0.25))), b = s.sub(off.sub(c.mul(0.75)));
    const d = max(U.uDelta.mul(r), 1e-4);
    return clamp(min(b, 0).sub(max(a, d.negate())).div(d), 0, 1);
  };
  nm.colorNode = Fn(() => {
    const r = xz ? length(p.xz) : length(vec3(p.y, p.z, 0));
    const th = xz ? atan(p.z.negate(), p.x) : atan(p.z, p.y);
    const x = th.sub(U.uPsi);
    const u = x.sub(floor(x.div(HALF_PI)).mul(HALF_PI));   // (GLSL mod: WGSL % truncates)
    const ghost = clamp(bladeCov(u, r).add(bladeCov(u.sub(HALF_PI), r)), 0, 1);
    const solidity = chord(r).mul(4).div(r.mul(6.2831853));
    const edge = rs(U.uR, U.uR.mul(0.88), r).mul(smoothstep(U.uCuffR, U.uCuffR.add(U.uR.mul(0.25)), r));
    const disc = min(solidity, 0.075).mul(r.div(U.uR).mul(0.2).add(0.8)).mul(edge);
    const tip0 = smoothstep(U.uR.mul(0.94), U.uR.mul(0.985), r).mul(float(1).sub(smoothstep(U.uR.mul(0.99), U.uR, r)));
    const outside = r.greaterThan(U.uR).or(r.lessThan(U.uCuffR));
    const dens = select(outside, float(0), U.uBase.mul(disc).add(U.uGhost.mul(ghost)).add(U.uRing.mul(tip0)));
    const tip = select(outside, float(0), tip0);
    // fresnel-like term: a disc seen edge-on shows much more blade per pixel
    const cosv = abs(dot(normalize(normalViewGeometry), normalize(positionView.negate())));
    const fres = U.uFres.mul(pow(float(1).sub(cosv), 4)).add(1);
    const a = clamp(dens.mul(fres), 0, U.uMaxA).mul(U.uFade).toVar();
    If(a.lessThan(0.004), () => { Discard(); });
    return vec4(mix(materialColor.rgb, vec3(0.30), tip.mul(0.55)), a);
  })();
  return nm;
}, 'uh60 rotor disc');

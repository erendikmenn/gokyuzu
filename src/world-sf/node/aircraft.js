// Aircraft materials on the node path (docs/perf/webgpu-port.md). Node-only. GLSL reference: the named model.js.
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, vec2, vec3, vec4, float, positionGeometry, positionView, normalViewGeometry, varying, materialReference,
  materialColor, smoothstep, clamp, mix, max, min, abs, pow, length, normalize, dot, atan, floor, fract, sin, exp, select,
  uv, property, diffuseColor,
} from 'three/tsl';
import { registerPort, withSource } from '../../core/node-ports.js';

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

// ---- f16/model.js: canopy glass (canopyGlassMaterial), key 'f16-canopy-glass' -------------------------------------
// The patch replaces opaque_fragment with (totalDiffuse · alpha + specular + emissive, alpha) and drops
// premultiplied_alpha_fragment; the blending stays the source's premultiplied one. Three's lighting fills the
// totalDiffuse / totalSpecular properties before its outgoing light (LightsNode), so the outgoing light is re-weighted
// from them. The patch's "× 0.22 on back faces" is dead code on WebGL (the transparent double-sided canopy draws its
// back faces in a BackSide pass with the front face flipped: gl_FrontFacing is true there too); kept out for parity.
registerPort('f16-canopy-glass', (m, key, convert) => {
  const nm = convert(m);
  const tD = property('vec3', 'totalDiffuse'), tS = property('vec3', 'totalSpecular');
  const setupLighting = nm.setupLighting;
  nm.setupLighting = function (builder) {
    const out = setupLighting.call(this, builder).toVar();   // tD + tS (+ emissive); (toVar: the lighting first)
    return out.sub(tD).add(tD.mul(diffuseColor.a));
  };
  nm.premultipliedAlpha = false;   // (the colour is written as it is: no premultiply in the shader, as the patch)
  return nm;
}, 'f16 canopy glass');

// GLSL hash / value noise of FLAME_FS (sin-based)
const fHash = (p) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));
const fNoise = (p) => {
  const i = floor(p), f0 = fract(p);
  const f = f0.mul(f0).mul(float(3).sub(f0.mul(2)));
  return mix(mix(fHash(i), fHash(i.add(vec2(1, 0))), f.x), mix(fHash(i.add(vec2(0, 1))), fHash(i.add(vec2(1, 1))), f.x), f.y);
};
const U = (name, type) => materialReference(`uniforms.${name}.value`, type);
/** a ShaderMaterial port that writes gl_FragColor without tonemapping_ / colorspace_fragment (raw output) */
const rawBasic = (m) => { const nm = withSource(new MeshBasicNodeMaterial(), m); nm.rawOutput = true; return nm; };
const vFacing = () => {
  const vN = varying(normalViewGeometry), vV = varying(positionView.negate());
  return abs(dot(normalize(vN), normalize(vV)));
};

// ---- f16/model.js: afterburner flame / nozzle glow (flameMaterial: FLAME_VS / FLAME_FS), key 'f16-flame' ------------
registerPort('f16-flame', (m) => {
  const nm = rawBasic(m);
  const uTime = U('uTime', 'float'), uAB = U('uAB', 'float'), uColA = U('uColA', 'color'), uColB = U('uColB', 'color');
  const uGain = U('uGain', 'float'), uDiamond = U('uDiamond', 'float'), uSeed = U('uSeed', 'float');
  const vPos = varying(positionGeometry), vUv = varying(uv());
  nm.colorNode = Fn(() => {
    const t = clamp(vUv.y, 0, 1);
    const body = pow(vFacing(), 1.3).mul(0.75).add(0.25);
    const ang = atan(vPos.x, vPos.y);
    const n = fNoise(vec2(ang.mul(3).add(uSeed), vPos.z.mul(2.2).sub(uTime.mul(18)))).mul(0.6)
      .add(fNoise(vec2(ang.mul(7), vPos.z.mul(5).sub(uTime.mul(31)))).mul(0.4));
    const fall = pow(float(1).sub(t), 0.85).mul(n.mul(0.7).add(0.65));
    const k = fract(vPos.z.div(max(uDiamond, 1e-6)).add(0.15));
    const d = select(uDiamond.greaterThan(0), pow(float(1).sub(abs(k.mul(2).sub(1))), 6).mul(rs(0.95, 0.2, t)), float(0));
    const col = mix(uColA, uColB, smoothstep(0, 0.8, t));
    const a = body.mul(fall).mul(uGain).mul(uAB).add(d.mul(uAB).mul(1.6));
    return vec4(col.mul(a), a);
  })();
  return nm;
}, 'f16 flame');

// ---- f22/model.js: engine plume (makePlume: PLUME_VS / PLUME_FS), key 'f22-plume' ---------------------------------
registerPort('f22-plume', (m) => {
  const nm = rawBasic(m);
  const uLevel = U('uLevel', 'float'), uTime = U('uTime', 'float'), uCore = U('uCore', 'float'), uSeed = U('uSeed', 'float');
  const uColA = U('uColA', 'color'), uColB = U('uColB', 'color'), uColC = U('uColC', 'color');
  const vUv = varying(uv());
  nm.colorNode = Fn(() => {
    const v = vUv.y;
    const thick = pow(vFacing(), 1.6);
    const fade = float(1).sub(smoothstep(0.35, 1, v)).mul(smoothstep(0, 0.02, v));
    const col = mix(mix(uColA, uColB, smoothstep(0.02, 0.22, v)), uColC, smoothstep(0.22, 0.75, v));
    let d = float(0);
    for (let k = 0; k < 6; k++) {   // (GLSL pow(x, 2.0) of a negative x: x · x, the intended value)
      const x = v.sub(0.075 + k * 0.105).div(0.034);
      d = d.add(exp(x.mul(x).negate()).mul(1 - k * 0.15));
    }
    const n = sin(uTime.mul(53).add(v.mul(37)).add(uSeed)).mul(sin(uTime.mul(31).sub(v.mul(23)).add(uSeed.mul(2))));
    const a = uLevel.mul(fade).mul(thick).mul(uCore.mul(d).mul(1.3).add(0.7)).mul(n.mul(0.14).add(0.86));
    return vec4(col.mul(a), a);
  })();
  return nm;
}, 'f22 plume');

// Aircraft materials on the node path (docs/perf/webgpu-port.md). Node-only. GLSL reference: the named model.js.
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, vec2, vec3, vec4, float, positionGeometry, positionView, normalViewGeometry, varying, materialReference,
  materialColor, smoothstep, clamp, mix, max, min, abs, pow, length, normalize, dot, atan, floor, fract, sin, exp, select,
  uv, property, diffuseColor, reference, positionLocal, dFdx, dFdy, exp2, log2, ceil, fwidth,
  attribute, varyingProperty, cameraPosition, modelPosition, cross, sqrt, step, cos, cameraViewMatrix,
} from 'three/tsl';
import { registerPort, withSource } from '../../core/node-ports.js';

const UD = (name) => materialReference(`userData.uniforms.${name}.value`, 'float');
const rs = (e0, e1, x) => float(1).sub(smoothstep(e1, e0, x));   // (GLSL smoothstep with e0 > e1)
const HALF_PI = 1.5707963;

// ---- uh60/model.js: motion-blurred rotor disc (rotorGLSL + makeRotorDiscMaterial), key 'uh60rotor-<xz|yz>' ------------
const ROTOR_U = ['uPsi', 'uDelta', 'uFade', 'uR', 'uRoot', 'uChord', 'uTip', 'uSweep', 'uTaper', 'uCuffR', 'uCuffW', 'uBase',
  'uFres', 'uMaxA', 'uRim'];
/** rotorDensity of rotorGLSL at the disc-local position p */
function rotorDensity(p, xz, U) {
  const chord = (r) => {
    const k = max(r.sub(U.uTip).div(U.uR.sub(U.uTip)), 0);
    const c = select(r.greaterThan(U.uTip), U.uChord.mul(float(1).sub(U.uTaper.mul(pow(k, 1.2)))), U.uChord);
    return mix(U.uCuffW, c, smoothstep(U.uCuffR.add(U.uRoot.sub(U.uCuffR).mul(0.4)), U.uRoot.mul(1.12), r));
  };
  const bladeCov = (rel, r) => {
    const c = chord(r);
    const off = select(r.greaterThan(U.uTip), r.sub(U.uTip).mul(U.uSweep).negate(), float(0))
      .add(U.uCuffW.mul(0.5).sub(c.mul(0.25)).mul(float(1).sub(smoothstep(U.uCuffR, U.uRoot.mul(1.12), r))));
    const s = rel.mul(r);
    const a = s.sub(off.add(c.mul(0.25))), b = s.sub(off.sub(c.mul(0.75)));
    const d = max(U.uDelta.mul(r), 1e-4);
    return clamp(min(b, 0).sub(max(a, d.negate())).div(d), 0, 1);
  };
  const r = xz ? length(p.xz) : length(vec3(p.y, p.z, 0));
  const th = xz ? atan(p.z.negate(), p.x) : atan(p.z, p.y);
  const x = th.sub(U.uPsi);
  const u = x.sub(floor(x.div(HALF_PI)).mul(HALF_PI));   // (GLSL mod: WGSL % truncates)
  const fan = clamp(bladeCov(u, r).add(bladeCov(u.sub(HALF_PI), r)).add(bladeCov(u.sub(2 * HALF_PI), r)), 0, 1)
    .mul(float(1).sub(U.uRim.mul(smoothstep(U.uR.mul(0.93), U.uR, r))));
  const solidity = chord(r).mul(4).div(r.mul(6.2831853));
  const edge = rs(U.uR, U.uR.mul(0.88), r).mul(smoothstep(U.uCuffR, U.uCuffR.add(U.uR.mul(0.25)), r));
  const outside = r.greaterThan(U.uR).or(r.lessThan(U.uCuffR));
  return select(outside, float(0), fan.add(U.uBase.mul(min(solidity, 0.075)).mul(edge)));
}

// three's alpha-hash threshold (r187 NodeMaterial alphaHash / GLSL alphahash_fragment; not exported by three/tsl)
const hash2D = (v) => fract(sin(v.x.mul(17).add(v.y.mul(0.1))).mul(1e4).mul(abs(sin(v.y.mul(13).add(v.x))).add(0.1)));
const hash3D = (v) => hash2D(vec2(hash2D(v.xy), v.z));
const alphaHashThreshold = (pos) => {
  const maxDeriv = max(length(dFdx(pos)), length(dFdy(pos)));
  const pixScale = float(1).div(float(0.05).mul(maxDeriv)).toVar();
  const ps = vec2(exp2(floor(log2(pixScale))), exp2(ceil(log2(pixScale))));
  const al = vec2(hash3D(floor(ps.x.mul(pos))), hash3D(floor(ps.y.mul(pos))));
  const lf = fract(log2(pixScale));
  const x = lf.oneMinus().mul(al.x).add(lf.mul(al.y));
  const a = min(lf, lf.oneMinus());
  const cases = vec3(x.mul(x).div(a.mul(2).mul(a.oneMinus())), x.sub(a.mul(0.5)).div(a.oneMinus()),
    float(1).sub(float(1).sub(x).mul(float(1).sub(x)).div(a.mul(2).mul(a.oneMinus()))));
  return clamp(select(x.lessThan(a.oneMinus()), select(x.lessThan(a), cases.x, cases.y), cases.z), 1e-6, 1);
};

registerPort(/^uh60rotor-(xz|yz)$/, (m, key, convert) => {
  const nm = convert(m);
  const xz = key.endsWith('xz');
  const U = Object.fromEntries(ROTOR_U.map((k) => [k, UD(k)]));
  const p = varying(positionGeometry);
  nm.colorNode = Fn(() => {
    const dens = rotorDensity(p, xz, U);
    // fresnel-like term: a disc seen edge-on shows much more blade per pixel
    const cosv = abs(dot(normalize(normalViewGeometry), normalize(positionView.negate())));
    const fres = U.uFres.mul(pow(float(1).sub(cosv), 4)).add(1);
    const a = clamp(dens.mul(fres), 0, U.uMaxA).mul(U.uFade).toVar();
    If(a.lessThan(0.004), () => { Discard(); });
    return vec4(materialColor.rgb, a);
  })();
  // the disc's faint shadow with blade streaks (WebGL: customDepthMaterial 'uh60rotor-depth-*', hashed alpha from the
  // same density without the view term). three's shadow pass draws every caster with one shadow material and takes a
  // mask from the SOURCE material (Renderer._getShadowNodes: maskShadowNode): set once on it, with the uniforms bound
  // to this material's own objects (in the shadow pass the rendered material is the shadow material, so a
  // materialReference would not find them). The version bump drops a shadow-node cache entry made before this port ran
  // (and rebuilds the disc's main-pass pipeline once). Until the disc has been built in a main pass its shadow is a
  // solid disc (normally one frame).
  if (!m.maskShadowNode) {
    const u = m.userData.uniforms;
    const S = Object.fromEntries(ROTOR_U.map((k) => [k, reference('value', 'float', u[k])]));
    m.maskShadowNode = Fn(() => {
      const pos = positionLocal;
      const dens = rotorDensity(pos, xz, S);
      const a = clamp(dens.mul(0.7), 0, S.uMaxA).mul(S.uFade);
      return a.greaterThanEqual(alphaHashThreshold(pos));
    })();
    m.needsUpdate = true;
  }
  return nm;
}, 'uh60 rotor disc');

// ---- uh60/wash.js: rotor downwash (VS / FS), key 'uh60-wash' ------------------------------------------------------------
// instanced puffs moving from their own phase, relative to the mesh
registerPort('uh60-wash', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  const S = (name, type) => materialReference(`uniforms.${name}.value`, type);
  const uTime = S('uTime', 'float'), uLife = S('uLife', 'float'), uK = S('uK', 'float'), uR = S('uR', 'float'), uNear = S('uNear', 'float'), uRing = S('uRing', 'float'), uHaze = S('uHaze', 'float'), uBig = S('uBig', 'float'), uShade = S('uShade', 'float');
  const uVel = S('uVel', 'vec3'), uSlope = S('uSlope', 'vec2');
  const uCol = S('uCol', 'vec3'), uSun = S('uSun', 'vec3'), uAmb = S('uAmb', 'vec3');
  const aSeed = attribute('aSeed', 'vec4');
  const vA = varyingProperty('float', 'vWashA'), vUv = varyingProperty('vec2', 'vWashUv');
  const vSeed = varyingProperty('float', 'vWashSeed'), vUp = varyingProperty('float', 'vWashUp'), vFlat = varyingProperty('float', 'vWashFlat');
  const REACH = Number(m.defines.REACH);
  nm.positionNode = Fn(() => {
    vFlat.assign(step(0.001, uRing.add(uHaze)).mul(step(aSeed.x.add(aSeed.y), 0)));
    const rate = aSeed.z.mul(0.4).add(0.8);
    const t = fract(uTime.mul(rate).div(uLife).add(aSeed.y)), age = t.mul(uLife).div(rate);
    const r = uR.mul(pow(t, 0.7).mul(1.75).mul(aSeed.w.mul(0.7).add(0.65)).add(0.55).add(uRing.mul(0.4))), a = aSeed.x.add(t.mul(0.35));
    const o = vec2(cos(a), sin(a)).mul(r).sub(uVel.xz.mul(age).mul(0.85));
    const size = mix(0.9, 4.4, t).mul(aSeed.z.mul(0.6).add(0.7)).mul(uBig);
    const up = size.mul(0.32).add(t.mul(t).mul(2.6).mul(aSeed.w.add(0.25)).mul(uBig));
    const p = vec3(o.x, dot(uSlope, o).add(up), o.y);
    const dCam = length(cameraPosition.sub(modelPosition).sub(p));
    vA.assign(uK.mul(smoothstep(0, 0.14, t)).mul(pow(float(1).sub(t), 1.4)).mul(smoothstep(uNear, uNear.mul(3.5), dCam)));
    const right = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x);
    const upV = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y);
    vUv.assign(positionGeometry.xy);
    vSeed.assign(aSeed.y.mul(40).add(t.mul(1.6)));
    const on = step(0.004, vA).toVar();
    vUp.assign(up.add(upV.y.mul(positionGeometry.y).mul(size)));
    const q = positionGeometry.xy.mul(mix(2.8, REACH, uRing)).toVar();
    vA.assign(mix(vA, min(uK, 1), vFlat)); vUv.assign(mix(vUv, q, vFlat)); vSeed.assign(mix(vSeed, uTime, vFlat));
    return mix(p.add(right.mul(positionGeometry.x).add(upV.mul(positionGeometry.y)).mul(size).mul(on)), vec3(q.x.mul(uR), dot(uSlope, q.mul(uR)).add(mix(0.5, 0.16, uRing)), q.y.mul(uR)), vFlat);
  })();
  const cell = (a, r) => fract(sin(a.mul(127.1).add(r.mod(97).mul(311.7))).mul(43758.5453));
  const polar = (a, r, n) => {
    const x = a.mul(n), i = floor(x), j = floor(r), u = x.sub(i), v = r.sub(j), i1 = i.add(1).mod(n), su = u.mul(u).mul(float(3).sub(u.mul(2))), sv = v.mul(v).mul(float(3).sub(v.mul(2)));
    return mix(mix(cell(i, j), cell(i1, j), su), mix(cell(i, j.add(1)), cell(i1, j.add(1)), su), sv);
  };
  nm.colorNode = Fn(() => {
    const rr = length(vUv).toVar(), fine = clamp(float(1.3).sub(fwidth(rr).mul(9)), 0, 1).toVar(), out = vec4(0).toVar();
    If(vFlat.greaterThan(0.5), () => {
      const turn = atan(vUv.y, vUv.x), ang = fract(turn.div(6.2831853).add(1)).toVar(), T = vSeed, sea = step(0.5, uRing), by = (land, water) => mix(land, water, sea);
      const wide = sin(turn.mul(5).add(rr.mul(2.3)).sub(T.mul(1.7))).mul(0.28).add(sin(turn.mul(8).sub(rr.mul(3.1)).add(T.mul(2.3))).mul(0.22)).add(0.5).toVar();
      const bent = fract(sin(rr.mul(5).sub(T.mul(2)).add(sin(turn.mul(7)).mul(2))).mul(0.006).mul(sea).add(ang).add(1)).toVar();
      const thin = polar(bent, rr.mul(by(1.9, 6)).sub(T.mul(by(1.5, 5))), by(17, 90)).toVar(), dust = mix(0.5, polar(bent, rr.mul(by(4.6, 12)).sub(T.mul(by(3.4, 6.5))), by(58, 210)), fine);
      const torn = thin.mul(0.42).add(dust.mul(0.38)).add(wide.mul(0.2)).toVar(), lace = clamp(float(1.25).sub(fwidth(rr).mul(55)), 0, 1).mul(sea).toVar();
      If(lace.greaterThan(0.01), () => { torn.addAssign(lace.mul(polar(bent, rr.mul(27).sub(T.mul(9)), float(430)).mul(0.34).add(polar(ang, rr.mul(61).sub(T.mul(13)), float(970)).mul(0.2)).sub(0.27))); });
      const ring = smoothstep(0.62, 1.12, rr.add(wide.mul(0.12))).mul(float(1).sub(smoothstep(1.15, 2.7, rr.sub(wide.mul(0.3))))).toVar();
      const far = float(1).sub(ring).mul(smoothstep(1.2, 1.9, rr)).mul(float(1).sub(smoothstep(REACH * 0.52, REACH * 0.976, rr))).mul(0.34).mul(smoothstep(0.52, 0.8, torn));
      const eye = float(1).sub(smoothstep(0.5, 1.15, rr)).toVar();
      const swell = sin(turn.mul(3).add(rr.mul(4)).sub(T.mul(0.9))).add(sin(turn.mul(2).sub(rr.mul(7)).add(T.mul(1.3)))).mul(min(rr.mul(3), 1)).toVar();
      const foam = max(ring.mul(smoothstep(0.34, 0.7, torn).mul(0.64).add(0.24)).add(far),
        eye.mul(fine).mul(0.02).mul(smoothstep(-0.5, 1.3, swell)).mul(smoothstep(-0.2, 1, sin(rr.mul(rr.mul(16).add(23)).sub(T.mul(8)).add(sin(vUv.x.mul(5.3).add(T)).mul(2.3)).add(sin(vUv.y.mul(4.7).sub(T.mul(0.8))).mul(2.3)).add(swell))))).mul(uRing).toVar();
      const dark = eye.mul(0.42).mul(float(1).sub(foam)).mul(uRing).toVar();
      const veil = uHaze.mul(smoothstep(0.3, 1, rr.add(wide.mul(0.12)))).mul(float(1).sub(smoothstep(1, 2.7, rr.sub(wide.mul(0.25))))).mul(smoothstep(0.28, 0.72, torn).mul(0.55).add(0.45)).toVar();
      const al = foam.add(dark).add(veil).toVar();
      Discard(al.mul(vA).lessThan(0.004));
      const deep = vec3(0.012, 0.035, 0.055).mul(uSun.mul(0.3).add(uAmb)), white = uCol.mul(uSun.mul(0.36).add(uAmb.mul(1.1)));
      const dry = uCol.mul(uSun.mul(mix(float(0.3).sub(uShade.mul(0.5)), uShade.mul(0.6).add(0.36), smoothstep(0.3, 0.7, torn))).add(uAmb.mul(1.1)));
      out.assign(vec4(deep.mul(dark).add(white.mul(foam)).add(dry.mul(veil)).div(al), al.mul(vA)));
    }).Else(() => {
    const n = sin(vUv.x.mul(4.3).add(vSeed)).mul(sin(vUv.y.mul(5.1).sub(vSeed.mul(1.3))))
      .add(sin(vUv.x.mul(9).sub(vUv.y.mul(7)).add(vSeed.mul(2.1))).mul(0.5));
    const e = float(1).sub(smoothstep(0, 1, length(vUv).mul(n.mul(0.16).add(1)))).toVar(), px = vUv.x.mul(0.5).add(0.5);
    If(uRing.greaterThan(0.5), () => { e.mulAssign(smoothstep(0.16, 0.92, polar(px, vUv.y.mul(1.6).add(vSeed.mul(1.7)), float(4)).mul(0.55).add(polar(px, vUv.y.mul(4).add(vSeed.mul(3.1)), float(9)).mul(0.45)).add(e.mul(0.35)))); });
    const a = min(vA.mul(e).mul(n.mul(0.18).add(0.82)), 0.9).mul(clamp(vUp.mul(1.6), 0, 1));
    Discard(a.lessThan(0.004));
    out.assign(vec4(uCol.mul(uSun.mul(vUv.y.mul(uShade).add(0.3)).add(uAmb.mul(1.1))), a));
    });
    return out;
  })();
  return nm;
}, 'uh60 rotor wash');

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
}, 'f16 canopy glass', { refresh: 'observe' });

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
    const ang = abs(atan(vPos.x, vPos.y));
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

// ---- airshow-rig.js: flame and nozzle glow of the KAAN and F-35A in one draw (FLAME_VS / FLAME_FS), key 'airshow-flame' -
registerPort('airshow-flame', (m) => {
  const nm = rawBasic(m);
  const uTime = U('uTime', 'float'), uAB = U('uAB', 'float'), uGlow = U('uGlow', 'float');
  const aFlame = attribute('aFlame', 'vec4'), P = positionGeometry;
  const s = sin(uTime.mul(53).add(aFlame.w.mul(1.7))).mul(0.25).add(0.8).mul(uAB.mul(0.4).add(0.6)).mul(step(aFlame.w.mul(0.12).add(0.15), uAB));
  const diamond = vec3(P.xy.mul(s), aFlame.y.mul(uAB.mul(0.22).add(0.78)).add(P.z.mul(step(0.001, s))));
  const len = aFlame.y.mul(uAB.mul(0.65).add(0.35)).mul(sin(uTime.mul(37).add(aFlame.y)).mul(0.08).add(0.94));
  const cone = vec3(P.xy, P.z.mul(len).sub(0.12)).mul(step(0.004, uAB));
  nm.positionNode = select(aFlame.x.greaterThan(1.5), diamond, select(aFlame.x.greaterThan(0.5), cone, P));
  const vPos = varying(P), vUv = varying(uv()), vFlame = varying(aFlame.xzw);
  const vHot = varying(attribute('aHot', 'vec3')), vCool = varying(attribute('aCool', 'vec3'));
  nm.colorNode = Fn(() => {
    const t = clamp(vUv.y, 0, 1);
    const ang = abs(atan(vPos.x, vPos.y));
    const n = fNoise(vec2(ang.mul(3).add(vFlame.z), vPos.z.mul(2.2).sub(uTime.mul(18)))).mul(0.6)
      .add(fNoise(vec2(ang.mul(7), vPos.z.mul(5).sub(uTime.mul(31)))).mul(0.4));
    const lit = pow(vFacing(), 1.3).mul(0.75).add(0.25).mul(pow(float(1).sub(t), 0.85)).mul(n.mul(0.7).add(0.65)).mul(vFlame.y).mul(sqrt(uAB));
    const heat = pow(float(1).sub(t), 1.5).mul(n.mul(0.3).add(0.82)).mul(vFlame.y).mul(uGlow);
    const flame = vFlame.x.greaterThan(0.5);
    const a = select(flame, lit, heat);
    const dry = select(flame, vec3(1), vec3(1, uAB.mul(0.5).add(0.5), uAB.mul(0.65).add(0.35)));
    return vec4(mix(vHot, vCool, smoothstep(0, 0.8, t)).mul(dry).mul(a), a);
  })();
  return nm;
}, 'airshow flame');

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

// ---- app/smoke.js: display-smoke trails (VS / FS), key 'smoke-trail' --------------------------------------------------
// one instanced camera-facing strip per segment, relative to the mesh
registerPort('smoke-trail', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  const S = (name, type) => materialReference(`uniforms.${name}.value`, type);
  const uTime = S('uTime', 'float'), uLife = S('uLife', 'float'), uW0 = S('uW0', 'float'), uGrow = S('uGrow', 'float');
  const uSink = S('uSink', 'float'), uDrift = S('uDrift', 'vec3'), uNear = S('uNear', 'float'), uOpacity = S('uOpacity', 'float');
  const uSun = S('uSun', 'vec3'), uSunDir = S('uSunDir', 'vec3'), uAmb = S('uAmb', 'vec3');
  const aP0 = attribute('aP0', 'vec3'), aP1 = attribute('aP1', 'vec3'), aT = attribute('aT', 'vec2'), aCol = attribute('aCol', 'vec4');
  const vA = varyingProperty('float', 'vSmokeA'), vCol = varyingProperty('vec3', 'vSmokeCol');
  const vUv = varyingProperty('vec2', 'vSmokeUv'), vWDir = varyingProperty('vec3', 'vSmokeWDir'), vBorn = varyingProperty('float', 'vSmokeBorn');
  nm.positionNode = Fn(() => {
    const x = positionGeometry.x;
    const born = mix(aT.x, aT.y, x);
    const age = max(uTime.sub(born), 0);
    const live = step(age, uLife).mul(step(0, aT.y.sub(aT.x).add(1e-6))).mul(aCol.w);
    const p = mix(aP0, aP1, x).add(uDrift.mul(age)).toVar();
    p.y.subAssign(uSink.mul(age));
    const w = min(uW0.add(uGrow.mul(sqrt(age))), 4).mul(sin(born.mul(5.1).add(1.3)).mul(0.12).add(1)).mul(live);
    const seg = aP1.sub(aP0), L = length(seg);
    const dir = select(L.greaterThan(1e-4), seg.div(max(L, 1e-4)), vec3(0, 0, 1));
    const cam = cameraPosition.sub(modelPosition), toCam = cam.sub(p), dCam = length(toCam);
    const side0 = cross(dir, toCam.div(max(dCam, 1e-3))), sl = length(side0);
    const side = select(sl.greaterThan(1e-3), side0.div(max(sl, 1e-3)), vec3(0, 1, 0));
    p.addAssign(side.mul(positionGeometry.y).mul(w));
    const k = age.div(uLife), fk = float(1).sub(k);
    vA.assign(smoothstep(0.012, 0.045, age).mul(fk).mul(fk).mul(smoothstep(uNear, uNear.mul(3), dCam)).mul(live)
      .mul(clamp(float(0.6).div(max(w, 1e-3)), 0.25, 1)));
    vBorn.assign(born);
    vUv.assign(vec2(x, positionGeometry.y));
    vCol.assign(aCol.xyz);
    vWDir.assign(normalize(p.sub(cam)));
    return p;
  })();
  nm.colorNode = Fn(() => {
    const n = sin(vBorn.mul(7.3).add(vUv.y.mul(2.1))).mul(sin(vBorn.mul(3.1).sub(vUv.y.mul(4.7))));
    const y = vUv.y.mul(n.mul(0.22).add(1));
    const e = float(1).sub(min(y.mul(y), 1));
    const a = vA.mul(e).mul(e).mul(uOpacity).mul(n.mul(0.2).add(0.8));
    Discard(a.lessThan(0.004));
    const fwd = pow(max(dot(vWDir, uSunDir), 0), 4).mul(0.45).add(0.55);
    return vec4(vCol.mul(uSun.mul(fwd).mul(0.55).add(uAmb.mul(1.2))), a);
  })();
  return nm;
}, 'smoke trail');

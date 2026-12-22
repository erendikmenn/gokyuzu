// TSL twins of the SF atmosphere GLSL (src/world-sf/environment-atmosphere.js, environment-fogbank.js NOISE_GLSL) for the
// node path (docs/perf/webgpu-port.md). Node-only. The GLSL stays the reference: change both together.
import {
  Fn, Loop, If, vec2, vec3, float, int, exp, max, min, abs, clamp, sqrt, dot, length, normalize, acos, asin, cos, sin,
  select, mix, fract, floor, texture, uniform, renderGroup, cameraPosition, cameraViewMatrix, positionView, mat3, varying,
  reference, output, vec4, workingToColorSpace, smoothstep,
} from 'three/tsl';
import { Vector3 } from 'three';
import { ATMO, DAY_GRADE, aerialParams } from '../environment-atmosphere.js';

const A = ATMO;
export const RG = float(A.Rg), RT = float(A.Rt), PI = 3.14159265;
export const BR = vec3(...A.betaR), BO = vec3(...A.betaO);
export const HR = A.HR, HM = A.HM, HH = A.HH;
export const BMS = A.betaMs, BME = A.betaMe, BHS = A.betaHs, BHE = A.betaHe;

/** atmPhaseR(mu) */
export const phaseR = Fn(([mu]) => float(3 / (16 * PI)).mul(mu.mul(mu).add(1)), { mu: 'float', return: 'float' });
/** atmPhaseM(mu): Cornette-Shanks, x^1.5 without pow */
export const phaseM = Fn(([mu]) => {
  const g = A.g, g2 = g * g;
  const x = max(float(1 + g2).sub(mu.mul(2 * g)), 1e-4);
  return float(3 / (8 * PI) * (1 - g2)).mul(mu.mul(mu).add(1)).div(float(2 + g2).mul(x).mul(sqrt(x)));
}, { mu: 'float', return: 'float' });

/** Elevation of the geometric horizon seen from height h (m): -acos(Rg / (Rg + max(h, 1))). */
export const horizonEl = (h) => acos(clamp(RG.div(RG.add(max(h, 1))), -1, 1)).negate();

/** SKY_LUT_SAMPLE: the sky-view LUT for a world direction (sampled at level 0: no derivatives needed). */
export function sampleSkyLUT(lut, dir, sunDir, camH) {
  const hz = horizonEl(camH);
  const el = asin(clamp(dir.y, -1, 1));
  const half = float(1.5707963);
  const vUp = float(0.5).add(sqrt(clamp(el.sub(hz).div(half.sub(hz)), 0, 1)).mul(0.5));
  const vDn = float(0.5).sub(sqrt(clamp(hz.sub(el).div(hz.add(half)), 0, 1)).mul(0.5));
  const v = select(el.greaterThanEqual(hz), vUp, vDn);
  const a = normalize(dir.xz.add(vec2(1e-6, 0))), b = normalize(sunDir.xz.add(vec2(1e-6, 0)));
  const u = acos(clamp(dot(a, b), -1, 1)).div(PI);
  return texture(lut, vec2(u, v)).level(0).rgb;
}

// ---- sky-view LUT pass (createSkyLUT) --------------------------------------------------------------------------
const extinction = Fn(([h, haze]) => {
  const dr = exp(h.negate().div(HR)), dm = exp(h.negate().div(HM)), dh = exp(h.negate().div(HH)).mul(haze);
  const dox = max(float(1).sub(abs(h.sub(25000)).div(15000)), 0);
  return BR.mul(dr).add(vec3(dm.mul(BME).add(dh.mul(BHE)))).add(BO.mul(dox));
}, { h: 'float', haze: 'float', return: 'vec3' });

/** Ray (o, d) against the sphere of radius R about the origin: (t0, t1, hit). */
function sphere(o, d, R) {
  const b = dot(o, d), c = dot(o, o).sub(R.mul(R)), disc = b.mul(b).sub(c);
  const s = sqrt(max(disc, 0));
  return { t0: b.negate().sub(s), t1: b.negate().add(s), hit: disc.greaterThanEqual(0) };
}

const sunT = Fn(([p, s, haze]) => {
  const out = vec3(0).toVar();
  const g = sphere(p, s, RG);
  If(g.hit.and(g.t0.greaterThan(0)).not(), () => {
    const dt = sphere(p, s, RT).t1.div(12);
    const od = vec3(0).toVar();
    Loop({ start: int(0), end: int(12) }, ({ i }) => {
      const q = p.add(s.mul(float(i).add(0.5).mul(dt)));
      od.addAssign(extinction(length(q).sub(RG), haze).mul(dt));
    });
    out.assign(exp(od.negate()));
  });
  return out;
}, { p: 'vec3', s: 'vec3', haze: 'float', return: 'vec3' });

/** The LUT texel for vUv (0..1); uniforms as nodes: sunDir vec3, camH, sunE, haze float. */
export function skyLutColor(vUv, { sunDir, camH, sunE, haze }) {
  return Fn(() => {
    const h = max(camH, 1);
    const r = RG.add(h);
    const hz = horizonEl(h);
    const cU = vUv.y.sub(0.5).mul(2), cD = float(0.5).sub(vUv.y).mul(2);
    const el = select(vUv.y.greaterThanEqual(0.5), hz.add(cU.mul(cU).mul(float(1.5707963).sub(hz))), hz.sub(cD.mul(cD).mul(hz.add(1.5707963))));
    const az = vUv.x.mul(PI);
    const sunEl = asin(clamp(sunDir.y, -1, 1));
    const sun = vec3(cos(sunEl), sin(sunEl), 0);
    const dir = vec3(cos(el).mul(cos(az)), sin(el), cos(el).mul(sin(az)));
    const o = vec3(0, r, 0);
    const gnd = sphere(o, dir, RG);
    const ground = gnd.hit.and(gnd.t0.greaterThan(0));
    const tMax = min(select(ground, gnd.t0, sphere(o, dir, RT).t1), 400000).toVar();
    const mu = dot(dir, sun);
    const pr = phaseR(mu), pm = phaseM(mu);
    const L = vec3(0).toVar(), T = vec3(1).toVar(), prevT = float(0).toVar();
    Loop({ start: int(0), end: int(40) }, ({ i }) => {
      const f = float(i).add(1).div(40);
      const tt = tMax.mul(f).mul(f);
      // (materialised before prevT moves on: a TSL expression is emitted where it is used)
      const dt = tt.sub(prevT).toVar(), tm = tt.add(prevT).mul(0.5).toVar();
      prevT.assign(tt);
      const p = o.add(dir.mul(tm));
      const hs = length(p).sub(RG);
      const dr = exp(hs.negate().div(HR)), dm = exp(hs.negate().div(HM)), dh = exp(hs.negate().div(HH)).mul(haze);
      const sR = BR.mul(dr), sM = dm.mul(BMS).add(dh.mul(BHS));
      const ext = extinction(hs, haze);
      const up = normalize(p);
      const S = sunT(p, sun, haze).mul(sunE);
      const scat = sR.mul(pr).add(pm.mul(sM)).mul(S)
        .add(sR.add(sM).mul(S.mul(A.ms * 0.25 / PI).add(sunE.mul(0.012).mul(max(dot(up, sun).add(0.2), 0)))));
      const Tstep = exp(ext.negate().mul(dt));
      L.addAssign(T.mul(scat).mul(float(1).sub(Tstep)).div(max(ext, vec3(1e-9))));
      T.mulAssign(Tstep);
    });
    If(ground, () => {
      const p = o.add(dir.mul(tMax));
      const n = normalize(p);
      const Ts = sunT(p.add(n.mul(2)), sun, haze);
      L.addAssign(T.mul(vec3(0.075, 0.085, 0.08)).div(PI).mul(sunE.mul(Ts).mul(max(dot(n, sun), 0)).add(sunE.mul(0.18))));
    });
    return L;
  })();
}

// ---- NOISE_GLSL (environment-fogbank.js) -------------------------------------------------------------------------
export const hash2 = Fn(([p]) => {
  const q = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
}, { p: 'vec2', return: 'float' });

export const vnoise = Fn(([p]) => {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(float(3).sub(f.mul(2)));
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
}, { p: 'vec2', return: 'float' });

export const fbm3 = Fn(([p]) => vnoise(p).mul(0.5).add(vnoise(p.mul(2.07).add(5.3)).mul(0.25)).add(vnoise(p.mul(4.13).add(9.1)).mul(0.125)),
  { p: 'vec2', return: 'float' });

/** value noise with analytic gradient: (value, d/dx, d/dy) */
export const vnoiseD = Fn(([p]) => {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(float(3).sub(f.mul(2))), du = f.mul(6).mul(float(1).sub(f));
  const a = hash2(i), b = hash2(i.add(vec2(1, 0))), c = hash2(i.add(vec2(0, 1))), d = hash2(i.add(vec2(1, 1)));
  const k1 = b.sub(a), k2 = c.sub(a), k4 = a.sub(b).sub(c).add(d);
  return vec3(a.add(k1.mul(u.x)).add(k2.mul(u.y)).add(k4.mul(u.x).mul(u.y)), du.mul(vec2(k1.add(k4.mul(u.y)), k2.add(k4.mul(u.x)))));
}, { p: 'vec2', return: 'vec3' });

// ---- aerial perspective (patchAerialPerspective: fog_* / tonemapping_fragment chunks) ---------------------------
// A fog node in three's own fog slot (NodeMaterial.setupFog): applied to every material with fog: true in linear HDR,
// before premultiplied alpha and the per-material output transform (node-backend.js; flag beforeOutput), as the
// replaced tonemapping_fragment does on WebGL. scene.fog stays the parameter block: near = haze, color.r / .g = fog
// bank amount / fog top above the camera in km. WebGL uploads fog.color in the output colour space
// (getUnlitUniformColorSpace: sRGB on canvas renders), so the bank terms are encoded here too, for parity.
const sunDirU = uniform(new Vector3(0, 1, 0)).setGroup(renderGroup).onRenderUpdate(() => aerialParams.sunDir || sunDirU.value);
const sunEU = uniform(new Vector3()).setGroup(renderGroup).onRenderUpdate(() => (aerialParams.sunColor ? sunEU.value.fromArray(aerialParams.sunColor) : sunEU.value));
const ambU = uniform(new Vector3()).setGroup(renderGroup).onRenderUpdate(() => (aerialParams.ambient ? ambU.value.fromArray(aerialParams.ambient) : ambU.value));
/** exp(-max(h0, -5) / H) of the camera height for H = HR, HM, HH (per camera; per vertex in the GLSL) */
const camOD = uniform(new Vector3()).setGroup(renderGroup).onRenderUpdate(({ camera }) => {
  const h = Math.max(camera.matrixWorld.elements[13], -5);
  return camOD.value.set(Math.exp(-h / HR), Math.exp(-h / HM), Math.exp(-h / HH));
});
export const aerialSun = { dir: sunDirU, sunE: sunEU, amb: ambU };
// (the scene's fog node is made before the environment decides the look: switches, not constants)
const dayU = uniform(0).setGroup(renderGroup).onRenderUpdate(() => (aerialParams.grade ? 1 : 0));
const curveU = uniform(0).setGroup(renderGroup).onRenderUpdate(() => (aerialParams.curve ? 1 : 0));

const od = (h0, h1, D, dy, H, e0) => {
  const small = abs(D.mul(dy)).lessThan(1e-3 * H);
  return select(small, D.mul(exp(h0.add(h1).mul(-0.5 / H))), e0.sub(exp(h1.negate().div(H))).mul(H).div(select(small, 1, dy)));
};

/** AIR_GLSL sfAir(): in-scattered light of a ray / (1 - transmittance), and its optical depth. */
export function sfAir({ h0, h1, D, dy, haze, e0, sunE, amb, pr, pm }) {
  const odR = od(h0, h1, D, dy, HR, e0.x), odM = od(h0, h1, D, dy, HM, e0.y), odH = od(h0, h1, D, dy, HH, e0.z).mul(haze);
  const tau = BR.mul(odR).add(vec3(odM.mul(BME).add(odH.mul(BHE)))).toVar();
  const sR = BR.mul(odR), sM = odM.mul(BMS).add(odH.mul(BHS));
  return { tau, air: sR.mul(pr).add(sM.mul(pm)).mul(sunE).add(sR.add(sM).mul(amb)).div(max(tau, vec3(1e-9))) };
}
// the grade's numbers: read per render, for the same reason as the switches above (dayGrade depends on the sun)
const G = Object.fromEntries(Object.keys(DAY_GRADE).map((k) => {
  const now = () => (aerialParams.grade || DAY_GRADE)[k], v = DAY_GRADE[k];
  return [k, Array.isArray(v) ? uniform(new Vector3(...v)).setGroup(renderGroup).onRenderUpdate((f, self) => self.value.set(...now())) : uniform(v).setGroup(renderGroup).onRenderUpdate(now)];
})), g3 = (u) => u;
const towardSun = (pm) => { const x = min(pm.mul(0.8), 1); return x.mul(float(2).sub(x)); };   // TOWARD_SUN (environment-atmosphere.js)

/** dayAirGLSL dayAir(): the graded sky, running into the haze's limit over the last three degrees above the horizon. */
export function dayAir(col, { dir, el, horizon, h, sunDir, sunE, amb, haze }) {
  const c = vec3(col).toVar(), up = el.sub(horizon);
  If(up.lessThan(0.05), () => {
    const s = max(sin(horizon).negate(), 1e-4), az = normalize(dir.xz.add(vec2(1e-6, 0))).mul(cos(horizon));
    const mu = dot(vec3(az.x, s.negate(), az.y), sunDir);
    const { air } = sfAir({ h0: h, h1: float(0), D: h.div(s), dy: s.negate(), haze: float(haze), e0: exp(h.negate().div(vec3(HR, HM, HH))), sunE, amb, pr: phaseR(mu), pm: phaseM(mu) });
    c.assign(mix(air, c, smoothstep(0, 0.05, up)));
  });
  const k = smoothstep(0, G.top, dir.y), pm = phaseM(dot(dir, sunDir));
  return c.mul(mix(mix(g3(G.low), g3(G.high), k), g3(G.sun), towardSun(pm))).add(g3(G.add).mul(float(1).sub(k))).add(g3(G.glow).mul(pm));
}

/**
 * sfAerial(col): col (linear HDR rgb) seen through the atmosphere along ray (camera → fragment, world space);
 * haze = marine haze multiplier, bank = (amount, fog top above the camera in km).
 */
export function sfAerial(col, ray, haze, bank) {
  return Fn(() => {
    const D = length(ray);
    const dir = ray.div(max(D, 1e-6));
    const h0 = max(cameraPosition.y, -5);
    const h1 = max(h0.add(ray.y), -5);
    const mu = dot(dir, sunDirU), pm = phaseM(mu).toVar();
    const { tau, air } = sfAir({ h0, h1, D, dy: dir.y, haze, e0: camOD, sunE: sunEU, amb: ambU, pr: phaseR(mu), pm });
    // flat ground under a round horizon (the GLSL has the reasoning)
    const s = sqrt(max(h0, 0).add(30)).add(sqrt(max(h1, 0).add(30)));
    const u = D.mul(D).mul(2 / A.Rg).div(s.mul(s)).toVar();
    const longer = float(2).div(sqrt(max(float(1).sub(u), 0)).add(1)).mul(max(u.sub(1), 0).mul(4).add(1));
    const T = exp(tau.mul(mix(1, longer, curveU)).negate()).toVar();
    const c = vec3(col).toVar();
    If(bank.x.greaterThan(0.001), () => {
      const tExit = select(dir.y.greaterThan(1e-3), bank.y.mul(1000).div(max(dir.y, 1e-3)), 1e9);
      c.assign(mix(c, sunEU.mul(0.06).add(ambU.mul(1.5)), float(1).sub(exp(min(D, tExit).mul(-0.022))).mul(bank.x)));
    });
    const w = float(1).sub(T.g);
    const graded = air.mul(mix(g3(G.near), mix(g3(G.low), g3(G.sun), towardSun(pm)), w)).add(g3(G.add).add(g3(G.glow).mul(pm)).mul(w));
    const out = c.mul(T).add(float(1).sub(T).mul(mix(air, graded, dayU)));
    return select(D.lessThan(0.5), vec3(col), out);
  })();
}

/** scene.fogNode for the SF game (nodeEnv.sceneFog): the aerial perspective above, on the fog slot's `output`. */
export function aerialFogNode(scene, outputColorSpace) {
  const ray = varying(positionView.mul(mat3(cameraViewMatrix)), 'v_sfFogRay');
  const haze = reference('fog.near', 'float', scene).setGroup(renderGroup);
  const bank = workingToColorSpace(vec4(reference('fog.color', 'color', scene).setGroup(renderGroup), 1), outputColorSpace).xy;
  const node = vec4(sfAerial(output.rgb, ray, haze, bank), output.a);
  node.beforeOutput = true;
  return node;
}

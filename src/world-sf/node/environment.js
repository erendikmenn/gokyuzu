// SF environment on the node path (docs/perf/webgpu-port.md): the sky-view LUT pass, the sky dome and its environment-
// map copy. Node-only. GLSL reference: src/world-sf/environment.js, environment-atmosphere.js.
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, vec2, vec3, vec4, float, max, clamp, sqrt, dot, normalize, acos, asin, exp, mix, select, smoothstep,
  positionGeometry, positionWorld, varying, materialReference, texture, length, abs, pow, cos, sin, attribute, frontFacing,
  cameraProjectionMatrix, cameraViewMatrix,
} from 'three/tsl';
import { SRGBColorSpace } from 'three';
import { registerPort, withSource, nodeEnv } from '../../core/node-ports.js';
import { skyLutColor, sampleSkyLUT, horizonEl, aerialFogNode, dayAir, vnoise, fbm3, vnoiseD } from './atmo.js';
import { aerialParams } from '../environment-atmosphere.js';

const U = (name, type) => materialReference(`uniforms.${name}.value`, type);

// sky-view LUT (createSkyLUT): a full-screen quad into a 192×128 half-float target, linear output
registerPort('sf-sky-lut', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  nm.fog = false;
  nm.vertexNode = vec4(positionGeometry.xy, 0, 1);
  // three's render-target convention on both node backends: the texel sampled at v lies at clip y = 1 − 2v (WebGPU
  // texture rows run top-down; the WebGL2 backend flips v when sampling a render target), so v runs top-down here
  const vUv = varying(vec2(positionGeometry.x.mul(0.5).add(0.5), float(0.5).sub(positionGeometry.y.mul(0.5))));
  nm.colorNode = vec4(skyLutColor(vUv, { sunDir: U('uSunDir', 'vec3'), camH: U('uCamH', 'float'), sunE: U('uSunE', 'float'), haze: U('uHaze', 'float') }), 1);
  return nm;
}, 'sf sky LUT');

// sky dome and the environment-map dome (same GLSL, own uniforms: the env copy has a dimmer sun disk, fixed height).
// The LUT texture is one object for both, read at build time.
registerPort('sf-sky', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  const lut = m.uniforms.uLut.value;
  const uSunDir = U('uSunDir', 'vec3'), uCamH = U('uCamH', 'float'), uSunDisk = U('uSunDisk', 'vec3');
  const uSunE = U('uSunE', 'vec3'), uAmb = U('uAmb', 'vec3'), uBank = U('uBank', 'vec2');
  const vDir = varying(positionGeometry);
  nm.colorNode = Fn(() => {
    const dir = normalize(vDir);
    const col = sampleSkyLUT(texture(lut), dir, uSunDir, uCamH).toVar();
    const hz = horizonEl(uCamH);
    const el = asin(clamp(dir.y, -1, 1));
    const sunR = 0.00475;
    const d = acos(clamp(dot(dir, uSunDir), -1, 1));
    const x = clamp(d.div(sunR), 0, 1);
    const limb = float(1).sub(float(1).sub(sqrt(max(float(1).sub(x.mul(x)), 0))).mul(0.6));
    const disk = uSunDisk.mul(limb).mul(float(1).sub(smoothstep(0.85, 1.3, d.div(sunR))));
    col.addAssign(select(d.lessThan(sunR * 1.3).and(el.greaterThan(hz)), disk, vec3(0)));
    if (m.userData.dayAir) col.assign(dayAir(col, { dir, el, horizon: hz, h: max(uCamH, 1), sunDir: uSunDir, sunE: uSunE, amb: uAmb, haze: aerialParams.haze }));
    // inside the Golden Gate fog bank (uBank.x = amount, .y = fog top above the camera in m); amount 0 → no change
    const tExit = select(dir.y.greaterThan(1e-3), uBank.y.div(max(dir.y, 1e-3)), 1e9);
    const a = float(1).sub(exp(tExit.mul(-0.022))).mul(select(uBank.x.greaterThan(0.001), uBank.x, 0));
    return vec4(mix(col, uSunE.mul(0.06).add(uAmb.mul(1.5)), a), 1);
  })();
  return nm;
}, 'sf sky dome');

/** smoothstep with reversed edges (GLSL e0 > e1: undefined in WGSL; identical maths) */
const rs = (e0, e1, x) => float(1).sub(smoothstep(e1, e0, x));

// Golden Gate fog bank (environment-fogbank.js BANK_GLSL, createFogBank), key 'sf-fogbank-d<detail>-m<margin>'
const bankFoot = (p) => {
  const edge = select(p.y.greaterThan(-22800), float(-12300), p.y.add(22800).mul(1.55).sub(12300))
    .add(vnoise(vec2(p.y.div(6500), p.x.div(9000)).add(21.7)).sub(0.5).mul(2600));
  const off = rs(edge.add(900), edge.sub(2600), p.x);
  const a = vec2(-14500, -22750), ab = vec2(7600, 850);
  const t = clamp(dot(p.sub(a), ab).div(dot(ab, ab)), 0, 1);
  const d = length(p.sub(a.add(ab.mul(t))));
  const w = mix(1350, 520, t);
  const tongue = rs(w.add(700), w.mul(0.3), d).mul(float(1).sub(smoothstep(0.35, 1, t)));
  return max(off, tongue).mul(smoothstep(-62000, -46000, p.x)).mul(smoothstep(-54000, -40000, p.y)).mul(rs(18000, 5000, p.y));
};
const bankMask = (p, f) => {
  const n = fbm3(p.div(3900).add(3)).add(vnoise(p.div(700)).mul(0.3));
  return select(f.lessThanEqual(0.001), float(0), select(f.greaterThanEqual(0.97), float(1), smoothstep(0.3, 0.75, f.add(n.sub(0.6).mul(0.9)))));
};
/** (height, d/dx, d/dz) of the fog top; detail: a JS constant (0 in the vertex stage) */
const bankTopD = (p, f, t, detail) => {
  const qq = p.sub(vec2(2.2, 0.4).mul(t));
  const oct = (s, o) => { const n = vnoiseD(qq.div(s).add(o)); return vec3(n.x, n.yz.div(s)); };
  const n1 = oct(2100, 11), n2 = oct(980, 16.3), b1 = oct(260, 0);
  const b2 = detail > 0.5 ? oct(95, 3.1) : vec3(0.5, 0, 0);
  const big = n1.mul(0.62).add(n2.mul(0.38)), bil = b1.mul(0.6).add(b2.mul(0.4));
  const thick = smoothstep(0, 0.85, f);
  const k = thick.mul(0.75).add(0.25);
  const h = big.x.sub(0.2).mul(230).add(bil.x.mul(bil.x).mul(55)).add(40).mul(k).sub(float(1).sub(thick).mul(30));
  const g = big.yz.mul(230).add(bil.yz.mul(bil.x).mul(110)).mul(k);
  return vec3(h, g);
};
registerPort(/^sf-fogbank-/, (m, key) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  const [, detail, mgK] = /^sf-fogbank-d([\d.]+)-m([\d.]+)$/.exec(key).map(Number);
  const uCamPos = U('uCamPos', 'vec3'), uTime = U('uTime', 'float'), uSunDir = U('uSunDir', 'vec3'), uSunE = U('uSunE', 'vec3');
  const uAmb = U('uAmb', 'vec3'), uGroundXf = U('uGroundXf', 'vec4');
  const polar = attribute('polar', 'vec2');
  const xz = uCamPos.xz.add(vec2(cos(polar.y), sin(polar.y)).mul(polar.x));
  const mg = polar.x.mul(mgK).add(20);
  const ta = vec2(-14500, -22750), tab = vec2(7600, 850);
  const tt = clamp(dot(xz.sub(ta), tab).div(dot(tab, tab)), 0, 1);
  const maybe = xz.x.lessThan(mg.sub(10100)).or(length(xz.sub(ta).sub(tab.mul(tt))).lessThan(mg.add(2050)))
    .and(xz.x.greaterThan(mg.negate().sub(62000))).and(xz.y.greaterThan(mg.negate().sub(54000))).and(xz.y.lessThan(mg.add(18000)));
  const f0 = bankFoot(xz);
  const h0 = select(f0.greaterThan(0.001), bankTopD(xz, f0, uTime, 0).x, float(-80));
  const wpos = vec3(xz.x, select(maybe, h0, float(-80)), xz.y);
  nm.positionNode = wpos;   // (the mesh sits at the origin: local = world, and the fog node's ray follows it)
  nm.vertexNode = select(maybe, cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wpos, 1)), vec4(0, 0, 2, 1));
  const vWorld = varying(wpos), vEdge = varying(float(1).sub(smoothstep(55000, 80000, polar.x))), vCull = varying(select(maybe, float(0), float(1)));
  // (the ground height map replaces a neutral 1×1 map when it loads: the texture is read per drawn object)
  const groundTex = (uv) => { const n = texture(m.uniforms.uGround.value, uv); n.levelNode = float(0); return n.onObjectUpdate(({ material }) => material.uniforms.uGround.value); };
  nm.colorNode = Fn(() => {
    If(vCull.greaterThan(0), () => { Discard(); });
    const p = vWorld.xz;
    const f = bankFoot(p).toVar();
    If(f.lessThan(0.002).or(vWorld.y.lessThan(-1)), () => { Discard(); });
    const mk = bankMask(p, f).toVar();
    If(mk.lessThan(0.01), () => { Discard(); });
    const tg = bankTopD(p, f, uTime, detail);
    const n = normalize(vec3(tg.y.mul(-1.7), 1, tg.z.mul(-1.7)));
    const sunL = clamp(dot(n, uSunDir).mul(0.75).add(0.3), 0.05, 1);   // wrapped: light scatters through the fog top
    const trough = clamp(tg.x.sub(40).div(240), 0, 1);
    const top = uSunE.mul(sunL.mul(0.27).mul(trough.mul(0.4).add(0.6))).add(uAmb.mul(trough.mul(0.4).add(1.6)));
    const col = select(frontFacing, top, uSunE.mul(0.05).add(uAmb.mul(1.3)));   // seen from inside / below: grey ceiling
    const gh = groundTex(p.mul(uGroundXf.xy).add(uGroundXf.zw)).r;   // (after discards: explicit level)
    const alpha = smoothstep(0.01, 0.45, mk).mul(smoothstep(-1, 10, vWorld.y)).mul(vEdge).mul(smoothstep(0, 40, vWorld.y.sub(gh)));
    return vec4(col, alpha);
  })();
  return nm;
}, 'sf fog bank');

// aerial perspective of every fog: true material (patchAerialPerspective), as scene.fogNode (node-backend.js prepareScene)
nodeEnv.sceneFog = (scene) => aerialFogNode(scene, SRGBColorSpace);

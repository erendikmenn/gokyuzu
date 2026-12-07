// Ada's ported materials for the node path (src/core/node-ports.js; docs/perf/webgpu-port.md): TSL twins of the GLSL in
// src/ada/world/{sky,water,clouds,runway,terrainMesh}.js, registered by the key each module sets in
// material.userData.nodeKey. Node-only (loaded by src/core/node-entry.js for ada-gpu.html). The GLSL stays the reference:
// every block below names the lines it follows; change both together.
//
// Uniforms are read from the source material per object (materialReference('uniforms.<name>.value')), so the two water
// materials (ocean, lake) share one graph but keep their own level / colours / foam. Textures that one module shares
// between its materials (water normal / height maps, cloud atlas, terrain detail / farm masks) are bound once.
import { MeshBasicNodeMaterial, PointsNodeMaterial, Sprite } from 'three/webgpu';
import {
  Fn, If, Discard, vec2, vec3, vec4, float, texture, uv, attribute, varying, positionLocal, positionWorld, positionView,
  cameraPosition, cameraViewMatrix, cameraProjectionMatrix, materialReference, normalize, mix, smoothstep, pow,
  clamp, abs, max, min, dot, reflect, sin, cos, fract, floor, mod, step, length, exp, fwidth, dFdx, dFdy, cross, sign,
  normalView, faceDirection, materialColor, vertexColor, instancedBufferAttribute, modelViewMatrix, screenDPR, reference,
  viewZToLogarithmicDepth, cameraNear, cameraFar,
} from 'three/tsl';
import { registerPort, registerObjectPort, withSource, nodeEnv } from '../../core/node-ports.js';

const U = (name, type) => materialReference(`uniforms.${name}.value`, type);
const UD = (name, type) => materialReference(`userData.uniforms.${name}.value`, type);

// ---- sky (sky.js skyGLSL / makeSkyMaterial) -------------------------------------------------------------------------
/** skyColor(d, sunDisc) of sky.js, with the sky uniforms of the material being drawn. */
const skyColorFn = (disc) => Fn(([d]) => {
  const uHorizon = U('uHorizon', 'color'), uZenith = U('uZenith', 'color'), uSunDir = U('uSunDir', 'vec3'), uSunColor = U('uSunColor', 'color');
  const y = d.y;
  const t = pow(clamp(y, 0, 1), 0.42);
  const col = mix(uHorizon, uZenith, t).toVar();
  col.assign(mix(col, uHorizon.mul(1.06), float(1).sub(smoothstep(0, 0.08, abs(y))).mul(0.6)));
  If(y.lessThan(0), () => { col.assign(uHorizon); });
  const sd = max(dot(d, uSunDir), 0);
  col.addAssign(uSunColor.mul(pow(sd, 6).mul(0.18).add(pow(sd, 48).mul(0.35)).add(pow(sd, 600).mul(1.2))));
  if (disc) col.addAssign(uSunColor.mul(smoothstep(0.99955, 0.99975, sd).mul(30)));
  return col;
});
const SKY = [skyColorFn(false), skyColorFn(true)];
const skyColor = (d, disc) => SKY[disc ? 1 : 0](d);
registerPort('ada-sky', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  // (sky.js writes gl_Position.xyww; here the dome keeps its real depth: 10 km radius inside the 30 km far plane,
  // drawn first (renderOrder −1000), no depth write: the same picture in every depth mode)
  nm.colorNode = skyColor(normalize(positionLocal), !!m.userData.sunDisc);
  return nm;
}, 'ada sky');

// ---- water (water.js) -----------------------------------------------------------------------------------------------
registerPort('ada-water', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  const uTime = U('uTime', 'float'), uLevel = U('uLevel', 'float'), uHeightRect = U('uHeightRect', 'vec4');
  const uDeep = U('uDeep', 'color'), uShallow = U('uShallow', 'color'), uFoam = U('uFoam', 'float');
  const uSunDir = U('uSunDir', 'vec3'), uSunColor = U('uSunColor', 'color');
  const tN = m.uniforms.uNormalMap.value, tH = m.uniforms.uHeight.value;   // (one pair for every water material)
  const nrm = (p) => texture(tN, p).xy.mul(2).sub(1);
  nm.colorNode = Fn(() => {
    const W = positionWorld;
    const p = W.xz;
    const toCam = cameraPosition.sub(W);
    const dist = length(toCam);
    const V = toCam.div(dist);
    const huv0 = p.sub(uHeightRect.xy).mul(uHeightRect.z);
    const huv = huv0.mul(float(1).sub(uHeightRect.w.mul(2))).add(uHeightRect.w);
    const ground = texture(tH, huv).r.toVar();
    const outside = huv.x.lessThan(0).or(huv.y.lessThan(0)).or(huv.x.greaterThan(1)).or(huv.y.greaterThan(1));
    If(outside, () => { ground.assign(-80); });
    const depth = uLevel.sub(ground);
    If(depth.lessThan(-0.05), () => { Discard(); });
    // p1 = mat2(0.8,-0.6,0.6,0.8) * p, p2 = mat2(0.28,0.96,-0.96,0.28) * p (GLSL column-major)
    const p1 = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.x.mul(-0.6).add(p.y.mul(0.8)));
    const p2 = vec2(p.x.mul(0.28).sub(p.y.mul(0.96)), p.x.mul(0.96).add(p.y.mul(0.28)));
    const n = nrm(p1.div(241).add(uTime.mul(vec2(0.005, 0.003)))).mul(0.8)
      .add(nrm(p.div(83).add(uTime.mul(vec2(-0.009, 0.008)))).mul(0.7))
      .add(nrm(p2.div(29).add(uTime.mul(vec2(0.017, -0.021)))).mul(float(0.5).mul(float(1).sub(smoothstep(200, 1400, dist)))))
      .add(nrm(p1.div(7.7).add(uTime.mul(vec2(-0.045, 0.035)))).mul(float(0.35).mul(float(1).sub(smoothstep(40, 260, dist)))));
    const calm = mix(0.55, 0.12, smoothstep(300, 6000, dist));
    const N = normalize(vec3(n.x.mul(calm), 1, n.y.mul(calm)));
    const ndv = max(dot(N, V), 0);
    const fres = float(0.02).add(pow(float(1).sub(ndv), 5).mul(0.98));
    const R = reflect(V.negate(), N).toVar();
    R.y.assign(abs(R.y));
    const refl = skyColor(normalize(R), false);
    const dShade = smoothstep(0.3, 14, depth);
    const sunUp = max(uSunDir.y, 0);
    const body = mix(uShallow, uDeep, dShade).mul(sunUp.mul(0.6).add(0.55));
    const col = mix(body, refl, fres.mul(0.9)).toVar();
    const H = normalize(uSunDir.add(V));
    const nh = max(dot(N, H), 0);
    col.addAssign(uSunColor.mul(pow(nh, 900).mul(8).add(pow(nh, 120).mul(0.35))).mul(float(1).sub(smoothstep(4000, 9000, dist).mul(0.7))));
    const foamBand = float(1).sub(smoothstep(0, 1.4, depth));
    const wav = sin(depth.mul(5).sub(uTime.mul(1.6)).add(texture(tN, p.div(23)).x.mul(6))).mul(0.5).add(0.5);
    const foamTex = texture(tN, p.div(9).add(uTime.mul(0.01))).y;
    const foam = foamBand.mul(smoothstep(0.35, 0.75, wav.mul(foamTex).add(foamBand.mul(0.4)))).mul(uFoam);
    col.assign(mix(col, vec3(0.92, 0.95, 0.96), clamp(foam, 0, 1).mul(0.85)));
    const alpha = max(mix(0.25, 1, smoothstep(0, 3.5, depth)), foam.mul(0.9)).toVar();
    alpha.assign(mix(alpha, 1, smoothstep(1500, 4000, dist)));
    return vec4(col, alpha);
  })();
  return nm;
}, 'ada water');

// ---- clouds (clouds.js) ---------------------------------------------------------------------------------------------
registerPort('ada-clouds', (m) => {
  const nm = withSource(new MeshBasicNodeMaterial(), m);
  nm.fog = false;   // (its own fog: afterOutput below)
  const uSunDir = U('uSunDir', 'vec3'), uLight = U('uLight', 'color'), uShadow = U('uShadow', 'color');
  const tMap = m.uniforms.uMap.value;
  const aOffset = attribute('aOffset', 'vec3'), aData = attribute('aData', 'vec4');
  // camera-facing quad: right / up = the view matrix's first two rows
  const right = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x);
  const up = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y);
  const c = cos(aData.w), s = sin(aData.w);
  const q = vec2(positionLocal.x.mul(c).sub(positionLocal.y.mul(s)), positionLocal.x.mul(s).add(positionLocal.y.mul(c)));
  const wp = aOffset.add(right.mul(q.x).add(up.mul(q.y)).mul(aData.x));
  nm.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(wp, 1)));
  const tile = aData.y;
  const vUv = varying(uv().add(vec2(mod(tile, 2), floor(tile.div(2)))).mul(0.5));
  const vRel = varying(aData.z);
  const d = length(aOffset.sub(cameraPosition));
  const vAlpha = varying(smoothstep(aData.x.mul(0.35), aData.x.mul(1.4), d));
  const vSunSide = varying(dot(normalize(aOffset.sub(cameraPosition)), uSunDir));
  const vFogDepth = varying(cameraViewMatrix.mul(vec4(wp, 1)).z.negate());
  // log depth (WebGL2 without EXT_clip_control) is written from positionView, which here is the quad corner, not the
  // billboard: give it the billboard's view depth
  if (nodeEnv.depth === 'log') nm.depthNode = viewZToLogarithmicDepth(vFogDepth.negate(), cameraNear, cameraFar);
  nm.colorNode = Fn(() => {
    const t = texture(tMap, vUv);
    const a = t.a.mul(vAlpha).toVar();
    If(a.lessThan(0.01), () => { Discard(); });
    const lit = smoothstep(0, 0.85, vRel);
    const col = mix(uShadow, uLight, lit.mul(0.65).add(0.35)).toVar();
    col.addAssign(vec3(1, 0.95, 0.85).mul(pow(max(vSunSide, 0), 6)).mul(float(1).sub(t.a)).mul(0.6));
    return vec4(col, a.mul(0.92));
  })();
  // clouds.js: fog after colorspace_fragment (0.55 × the view depth), then the fade beyond the fog's far end
  nm.afterOutput = (out, builder, fog) => {
    if (!fog || !fog.near) return out;
    const f = smoothstep(fog.near, fog.far, vFogDepth.mul(0.55));
    return vec4(mix(out.rgb, fog.color, f), out.a.mul(float(1).sub(smoothstep(fog.far.mul(0.9), fog.far.mul(1.6), vFogDepth))));
  };
  return nm;
}, 'ada clouds');

// ---- runway surface (runway.js onBeforeCompile) ---------------------------------------------------------------------
const band = (v, a, b, fw) => smoothstep(float(a).sub(fw), float(a).add(fw), v).mul(float(1).sub(smoothstep(float(b).sub(fw), float(b).add(fw), v)));
registerPort('ada-runway', (m, key, convert) => {
  const nm = convert(m);
  const uRw = UD('uRw', 'vec2');
  const tNum = m.userData.uniforms.uNumbers.value, tMap = m.map;
  nm.colorNode = Fn(() => {
    const vRw = uv();
    const x = vRw.x.sub(0.5).mul(uRw.x).toVar();
    const s = vRw.y.mul(uRw.y).toVar();
    const north = step(uRw.y.mul(0.5), s);
    If(north.greaterThan(0.5), () => { s.assign(uRw.y.sub(s)); x.assign(x.negate()); });
    const ax = abs(x);
    const fx = max(fwidth(x), 0.002).mul(0.8), fs = max(fwidth(s), 0.002).mul(0.8);
    const halfW = uRw.x.mul(0.5);
    const paint = float(0).toVar();
    paint.assign(max(paint, band(ax, halfW.sub(1.5), halfW.sub(0.6), fx)));
    const ph = mod(s.sub(80), 50);
    paint.assign(max(paint, band(ax, -1, 0.45, fx).mul(band(ph, 0, 30, fs)).mul(step(80, s))));
    If(s.greaterThan(6).and(s.lessThan(36)), () => {
      const k = ax.sub(2);
      const mm = mod(k, 3.6);
      const keyB = band(mm, 0, 1.8, fx).mul(step(0, k)).mul(step(k, 21 - 1.8 + 0.01));
      paint.assign(max(paint, keyB.mul(band(s, 6, 36, fs))));
    });
    // (sampled outside the branch and masked: implicit-LOD sampling needs uniform control flow on WebGPU / GLSL ES)
    const nuv = vec2(x.add(10).div(20).mul(0.5).add(north.mul(0.5)), s.sub(45).div(24));
    const inNum = step(44, s).mul(step(s, 70)).mul(step(ax, 10));
    paint.assign(max(paint, texture(tNum, nuv).a.mul(inNum)));
    const b1 = band(ax, 6, 7.8, fx), b2 = band(ax, 9.3, 11.1, fx), b3 = band(ax, 12.6, 14.4, fx);
    const tdz = float(0).toVar();
    tdz.assign(max(tdz, band(s, 150, 172.5, fs).mul(b1.add(b2).add(b3))));
    tdz.assign(max(tdz, band(s, 450, 472.5, fs).mul(b1.add(b2))));
    tdz.assign(max(tdz, band(s, 600, 622.5, fs).mul(b1)));
    tdz.assign(max(tdz, band(s, 300, 345, fs).mul(band(ax, 6.5, 14, fx))));
    paint.assign(max(paint, tdz));
    // the map's own UV with its repeat (vMapUv), as three's map_fragment samples it
    const mapUv = uv().mul(vec2(tMap.repeat.x, tMap.repeat.y)).add(vec2(tMap.offset.x, tMap.offset.y));
    const wear = texture(tMap, mapUv.mul(3.1)).r.mul(2).mul(0.18).add(0.82);
    const paintCol = vec3(0.86, 0.86, 0.83).mul(wear);
    const rub = band(s, 110, 560, 40).mul(band(ax, 0.8, 8, 2)).toVar();
    const streak = texture(tMap, vec2(x.mul(0.09), s.mul(0.0045))).r;
    rub.mulAssign(smoothstep(0.1, 0.35, streak).mul(0.55));
    const dc = vec4(materialColor.rgb, 1).toVar();   // map × colour (map_fragment)
    dc.rgb.mulAssign(float(1).sub(rub.mul(0.6)));
    dc.rgb.mulAssign(smoothstep(6, halfW, ax).mul(0.12).add(1));
    dc.rgb.assign(mix(dc.rgb, paintCol, clamp(paint, 0, 1).mul(0.95)));
    return dc;
  })();
  return nm;
}, 'ada runway');

// ---- terrain (terrainMesh.js onBeforeCompile) -----------------------------------------------------------------------
const fhash = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const lin = (c) => pow(c, vec3(2.2));
registerPort('ada-terrain', (m, key, convert) => {
  const nm = convert(m);
  const uGridRect = UD('uGridRect', 'vec3');
  const tDetail = m.userData.uniforms.uDetail.value, tFarm = m.userData.uniforms.uFarm.value;
  const vSurf = varying(attribute('surf', 'vec4'));
  const farmAt = (p) => {
    const fuv = p.sub(uGridRect.x).mul(uGridRect.y);
    return texture(tFarm, fuv.mul(float(1).sub(uGridRect.z.mul(2))).add(uGridRect.z)).r;
  };
  const fieldColor = Fn(([p]) => {
    // q = mat2(0.94,-0.342,0.342,0.94) * p
    const q = vec2(p.x.mul(0.94).add(p.y.mul(0.342)), p.x.mul(-0.342).add(p.y.mul(0.94)));
    const colW = float(150);
    const cx = floor(q.x.div(colW));
    const rowH = fhash(vec2(cx, 3.1)).mul(90).add(90);
    const cz = floor(q.y.div(rowH));
    const id = vec2(cx, cz).toVar();
    const f = vec2(fract(q.x.div(colW)), fract(q.y.div(rowH))).toVar();
    const centerQ = vec2(cx.add(0.5).mul(colW), cz.add(0.5).mul(rowH));
    // centerP = centerQ * mat2(...) (row vector): (0.94 x − 0.342 y, 0.342 x + 0.94 y)
    const centerP = vec2(centerQ.x.mul(0.94).sub(centerQ.y.mul(0.342)), centerQ.x.mul(0.342).add(centerQ.y.mul(0.94)));
    const on = step(0.45, farmAt(centerP));
    const fwM = colW.toVar();
    If(fhash(id.add(7.7)).greaterThan(0.55), () => {
      id.x.addAssign(step(0.5, f.x).mul(0.5));
      f.x.assign(fract(f.x.mul(2)));
      fwM.mulAssign(0.5);
    });
    const h = fhash(id.mul(1.37).add(0.5));
    const c = vec3(0.86, 0.78, 0.30).toVar();
    If(h.lessThan(0.22), () => { c.assign(vec3(0.80, 0.70, 0.40)); })
      .ElseIf(h.lessThan(0.42), () => { c.assign(vec3(0.40, 0.56, 0.22)); })
      .ElseIf(h.lessThan(0.56), () => { c.assign(vec3(0.55, 0.64, 0.30)); })
      .ElseIf(h.lessThan(0.72), () => { c.assign(vec3(0.50, 0.40, 0.29)); })
      .ElseIf(h.lessThan(0.84), () => { c.assign(vec3(0.70, 0.64, 0.42)); })
      .ElseIf(h.lessThan(0.93), () => { c.assign(vec3(0.34, 0.47, 0.19)); });
    c.assign(lin(c));
    const fw = max(fwidth(q.x), 0.001);
    const rowFade = float(1).sub(smoothstep(0.3, 1.2, fw));
    const dirSel = step(0.5, fhash(id.add(3.3)));
    const rc = mix(q.x, q.y, dirSel);
    c.mulAssign(sin(rc.mul(6.2832 / 2.4)).mul(0.10).mul(rowFade).add(1));
    const e = min(f, float(1).sub(f)).mul(vec2(fwM, rowH));
    const bw = max(fwidth(q.x), fwidth(q.y));
    const border = float(1).sub(smoothstep(1.2, bw.mul(2).add(1.2 + 1), min(e.x, e.y)));
    c.assign(mix(c, lin(vec3(0.33, 0.42, 0.2)), border.mul(0.85)));
    return vec4(c, on);
  });
  const W = positionWorld;
  const dist = length(W.sub(cameraPosition));
  const dA = texture(tDetail, W.xz.div(29)), dB = texture(tDetail, W.xz.div(233)), dC = texture(tDetail, W.xz.div(4.3));
  nm.colorNode = Fn(() => {
    const dc = vec4(materialColor.rgb.mul(vertexColor().rgb), 1).toVar();   // color_fragment: colour × vertex colour
    const nearF = float(1).sub(smoothstep(60, 260, dist));
    const midF = float(1).sub(smoothstep(900, 3500, dist));
    const rockW = vSurf.z;
    const det = mix(1, dA.r.mul(0.4).add(0.8), midF).mul(dB.g.mul(0.4).add(0.8)).mul(mix(1, dC.b.mul(0.4).add(0.8), nearF));
    If(vSurf.x.greaterThan(0.004), () => {
      const fc = fieldColor(W.xz);
      dc.rgb.assign(mix(dc.rgb, fc.rgb, fc.a.mul(smoothstep(0.05, 0.7, vSurf.x))));
    });
    const canopy = texture(tDetail, W.xz.div(41)).b;
    dc.rgb.mulAssign(float(1).sub(vSurf.y.mul(dB.r.mul(0.18).add(0.12)).mul(canopy.mul(0.8).add(0.6))));
    If(rockW.greaterThan(0.01), () => {
      const strata = texture(tDetail, vec2(W.y.div(23).add(dA.g.mul(0.35)), W.x.div(1700).add(W.z.div(2300)))).a;
      const rt = mix(vec3(0.78, 0.76, 0.73), vec3(1.14, 1.1, 1.04), strata).mul(dA.a.mul(0.44).add(0.78));
      dc.rgb.mulAssign(mix(vec3(1), rt, rockW));
    });
    dc.rgb.mulAssign(float(1).sub(vSurf.w.mul(0.08).mul(dC.b)));
    dc.rgb.mulAssign(det);
    return dc;
  })();
  // normal_fragment_maps: perturbNormalTerrain with the bump height tBump (view space, as three's bump mapping)
  nm.normalNode = Fn(() => {
    const rockW = vSurf.z;
    const bumpK = mix(0.18, 2.2, rockW).mul(float(1).sub(smoothstep(120, 600, dist)));
    const tBump = dA.r.mul(0.55).add(dC.b.mul(0.25)).add(dA.a.mul(0.2)).mul(bumpK);
    const surfPos = positionView;
    const N = normalView;
    const sx = normalize(dFdx(surfPos)), sy = normalize(dFdy(surfPos));
    const R1 = cross(sy, N), R2 = cross(N, sx);
    const fDet = dot(sx, R1).mul(faceDirection);
    const grad = sign(fDet).mul(R1.mul(dFdx(tBump)).add(R2.mul(dFdy(tBump))));
    return normalize(abs(fDet).mul(N).sub(grad));
  })();
  nm.vertexColors = false;   // (the vertex colour is folded into colorNode above)
  return nm;
}, 'ada terrain');

// ---- runway light glow (runway.js glowMat: THREE.Points with gl_PointSize) -------------------------------------------
// An instanced sprite (one quad per light) reading the Points geometry's own attributes, so the PAPI colour updates
// (glowGeo.attributes.color.needsUpdate) carry over.
registerObjectPort('ada-runway-glow', (points) => {
  const src = points.material, geo = points.geometry;
  const nm = withSource(new PointsNodeMaterial(), src);
  nm.sizeAttenuation = false;
  nm.rawOutput = true;   // (glowMat's GLSL has no colorspace_fragment: linear values written as they are)
  // (the attributes themselves are marked per-instance: three's WebGPU vertex layout reads the attribute's flag, not
  // the node's; the Points object that owned them no longer draws)
  for (const k of ['position', 'color', 'size']) Object.assign(geo.attributes[k], { isInstancedBufferAttribute: true, meshPerAttribute: 1 });
  const iPos = instancedBufferAttribute(geo.attributes.position);
  const iCol = instancedBufferAttribute(geo.attributes.color);
  const iSize = instancedBufferAttribute(geo.attributes.size);
  const uScale = reference('value', 'float', src.uniforms.uScale);
  nm.positionNode = iPos;
  const d = modelViewMatrix.mul(vec4(iPos, 1)).z.negate();
  // gl_PointSize is in device pixels; the sprite's size is multiplied by the pixel ratio
  nm.sizeNode = clamp(iSize.mul(uScale).div(d), 2.5, 48).div(screenDPR);
  const vColor = varying(iCol), vFade = varying(float(1).sub(smoothstep(3000, 7000, d)));
  nm.colorNode = Fn(() => {
    const c = uv().sub(0.5);
    const r = length(c).mul(2);
    const a = exp(r.mul(r).mul(-5)).mul(vFade);
    If(a.lessThan(0.01), () => { Discard(); });
    return vec4(vColor.mul(0.5).mul(a), a);
  })();
  const sprite = new Sprite(nm);
  sprite.count = geo.attributes.position.count;
  sprite.frustumCulled = false;
  sprite.renderOrder = points.renderOrder;
  sprite.name = `${points.name || 'points'}:node`;
  return sprite;
}, 'ada runway glow');

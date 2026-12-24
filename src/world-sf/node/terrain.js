// SF / İstanbul terrain and horizon ring on the node path (docs/perf/webgpu-port.md). Node-only. GLSL reference:
// src/world-sf/terrain-material.js (FRAG_MAP, FRAG_ROUGH, FRAG_NORMAL, FRAG_SPEC, LIGHTS_BEGIN_SUNVIS, morph) and
// terrain-horizon.js. The ocean variants ('…o' keys) are İstanbul's (src/maps/ist.js oceanGLSL / horizonGLSL); a new
// map with its own ocean GLSL needs its TSL twin here.
import {
  Fn, If, vec2, vec3, vec4, float, attribute, positionLocal, positionGeometry, positionWorld, normalWorldGeometry,
  normalViewGeometry, cameraPosition, cameraViewMatrix, materialReference, varying, texture, smoothstep, clamp, mix,
  max, min, abs, length, normalize, dot, reflect, sin, fwidth, dFdx, dFdy, specularColor, specularColorBlended, specularF90,
  renderGroup,
} from 'three/tsl';
import { registerPort } from '../../core/node-ports.js';
import { terrainMaterialState, SNOW_GAIN, SNOW_LIT, ROCK } from '../terrain-material.js';
import { GLINT_FAR } from '../sea.js';

const UD = (name, type) => materialReference(`userData.uniforms.${name}.value`, type);
// the uniforms every tile material holds as the same object (terrain-material.js createTerrainShared) and that change
// while tiles stand still: render-group, i.e. read once per render (three's SHARED refresh), not per drawn tile. The
// tiles' own values (morph, imagery transform, photo, the shared textures) are watched per material ('observe').
const SHARED = ['uTime', 'uSunVisOn', 'uWaterDeep', 'uWaterShallow', 'uWaterOcean'];   // (the water's colours follow the camera from sea to sea)
const US = (name, type) => UD(name, type).setGroup(renderGroup);
/** smoothstep with reversed edges (GLSL smoothstep(e0, e1, x), e0 > e1: undefined in WGSL; identical maths) */
const rs = (e0, e1, x) => float(1).sub(smoothstep(e1, e0, x));
/**
 * A texture of the source material's userData.uniforms read per drawn object (each terrain tile has its own photo;
 * the shared wave texture is replaced after the start), optionally with explicit gradients.
 */
function objTex(m, name, uv, gx = null, gy = null) {
  const n = texture(m.userData.uniforms[name].value, uv);
  if (gx) n.gradNode = [gx, gy];
  return n.onObjectUpdate(({ material }) => material.userData.uniforms[name].value);
}
// GLSL mat2 constants (column-major): M * v
const R1 = (v) => vec2(v.x.mul(0.8776).sub(v.y.mul(0.4794)), v.x.mul(0.4794).add(v.y.mul(0.8776)));
const R2 = (v) => vec2(v.x.mul(0.4536).add(v.y.mul(0.8912)), v.x.mul(-0.8912).add(v.y.mul(0.4536)));
const R3 = (v) => vec2(v.x.mul(-0.6663).sub(v.y.mul(0.7457)), v.x.mul(0.7457).sub(v.y.mul(0.6663)));

const farGlint = (d) => float(1).div(d.div(GLINT_FAR).pow(4).add(1));   // glintGLSL (sea.js)
/** Baked sun visibility on the sun / directional lights only (LIGHTS_BEGIN_SUNVIS); sky, glint: gains of the mirrored sky and sun (FRAG_SEA_SKY). */
function sunVisLighting(nm, vis, sky = null, glint = null) {
  const base = nm.setupLightingModel.bind(nm);
  nm.setupLightingModel = (builder) => {
    const lm = base(builder);
    const direct = lm.direct.bind(lm);
    lm.direct = (p, b) => {
      const l = p.lightNode && p.lightNode.light;
      return direct(l && (l.isSunLight || l.isDirectionalLight) ? { ...p, lightColor: p.lightColor.mul(vis) } : p, b);
    };
    if (sky) {
      const indirect = lm.indirect.bind(lm);
      lm.indirect = (b) => { b.context.radiance.mulAssign(sky); b.context.reflectedLight.directSpecular.mulAssign(glint); return indirect(b); };
    }
    return lm;
  };
}

// key: 'sf-terrain-5[o]-w<SF_WATER>' (terrain-material.js customProgramCacheKey)
registerPort(/^sf-terrain-5/, (m, key, convert) => {
  const nm = convert(m);
  const water = +(/-w(\d)/.exec(key) || [0, 2])[1], ist = /^sf-terrain-5o/.test(key), variant = (/-w\d(\w*)/.exec(key) || [0, ''])[1];
  const uMorph = UD('uMorph', 'float'), uImgXform = UD('uImgXform', 'vec4'), uTile = UD('uTile', 'vec4');
  const uDepthXform = UD('uDepthXform', 'vec4'), uLand = UD('uLand', 'vec4'), uTime = US('uTime', 'float');
  const uWaterDeep = US('uWaterDeep', 'color'), uWaterShallow = US('uWaterShallow', 'color'), uWaterOcean = US('uWaterOcean', 'color');
  const sea = m.defines && m.defines.SF_SEA_ROUGH ? terrainMaterialState.sea : null, wind = float(0.5).toVar('sfWind');
  const uWaveScale = UD('uWaveScale', 'float'), uLandSpec = UD('uLandSpec', 'float'), uSunVisOn = US('uSunVisOn', 'float');
  // vertex: morph toward the parent's height, imagery uv from the unmorphed position
  nm.positionNode = vec3(positionLocal.x, mix(attribute('parentY', 'float'), positionLocal.y, uMorph), positionLocal.z);
  const vSunVis = varying(attribute('sunVis', 'float'));
  const vSfUv = varying(positionGeometry.xz.mul(uImgXform.xy).add(uImgXform.zw));
  const world = positionWorld;
  const landA = float(1).toVar('sfLandA'), dist = float(0).toVar('sfDist'), waterN = vec3(0, 1, 0).toVar('sfWaterN'), white = float(0).toVar('sfSnow');

  const waveSlope = (p, d, gx, gy) => {
    const W = (uv, sx, sy) => objTex(m, 'uWaveTex', uv, sx, sy);
    const t = uTime;
    const region = water >= 1 ? W(p.div(2900), gx.div(2900), gy.div(2900)).b.toVar() : float(0.5);
    const region2 = water >= 1 ? W(R2(p).div(1100).add(0.37), R2(gx).div(1100), R2(gy).div(1100)).b.toVar() : float(0.5);
    if (sea && water >= 1) wind.assign(region.add(region2).mul(0.5));
    const s = R1(W(R1(p).div(67).add(t.mul(vec2(0.012, 0.007))), R1(gx).div(67), R1(gy).div(67)).xy.sub(0.5)).mul(region.mul(0.8).add(0.6)).toVar();
    // (the short waves have no weight past 3.5 km and 350 m: not read there)
    If(d.lessThan(3500), () => { s.addAssign(R2(W(R2(p).div(23.3).add(t.mul(vec2(-0.021, 0.029))), R2(gx).div(23.3), R2(gy).div(23.3)).xy.sub(0.5))
      .mul(region2.mul(0.6).add(0.4)).mul(float(1).sub(smoothstep(900, 3500, d)))); });
    if (water >= 1) s.addAssign(R3(W(R3(p).div(241).add(t.mul(vec2(0.0041, -0.0019))), R3(gx).div(241), R3(gy).div(241)).xy.sub(0.5)).mul(0.7));
    if (water >= 2) If(d.lessThan(350), () => { s.addAssign(W(p.div(7.9).add(t.mul(vec2(0.06, 0.04))), gx.div(7.9), gy.div(7.9)).xy.sub(0.5).mul(0.35).mul(float(1).sub(smoothstep(60, 350, d)))); });
    return s.mul(0.6).mul(uWaveScale);
  };

  nm.colorNode = Fn(() => {
    const img = objTex(m, 'uImg', vSfUv);
    const texels = length(fwidth(vSfUv.mul(512)));
    const a = img.a.toVar();
    a.assign(mix(a, smoothstep(0.25, 0.75, a), clamp(float(1).sub(texels), 0, 1)));
    // water only on (near) flat faces; the allowed slope grows with the tile's vertex spacing
    const fn = normalize(normalWorldGeometry);
    const faceSlope = length(fn.xz).div(max(abs(fn.y), 1e-3));
    const maxSlope = uTile.x.mul(0.035).add(0.2);
    a.assign(max(a, smoothstep(maxSlope, maxSlope.mul(1.8), faceSlope)));
    landA.assign(a);
    const land = img.rgb.mul(uLand.rgb).toVar();
    const l = dot(land, vec3(0.2126, 0.7152, 0.0722));
    land.assign(max(mix(vec3(l), land, uLand.a), 0));
    dist.assign(length(world.sub(cameraPosition)));
    if (water >= 1) {   // close-range ground detail (sampled unconditionally: implicit derivatives; dfade 0 = no change)
      const dfade = float(1).sub(smoothstep(80, 600, dist));
      const g1 = objTex(m, 'uDetailTex', world.xz.div(23)).r, g2 = objTex(m, 'uDetailTex', world.xz.div(97).add(0.31)).g;
      land.mulAssign(g1.sub(0.5).mul(0.45).add(g2.sub(0.5).mul(0.35)).mul(dfade).add(1));
    }
    const wcol = vec3(0).toVar();
    // (materialised here, in uniform control flow: a TSL expression is emitted where it is first used; the branches below
    // take these explicit gradients)
    const gx = dFdx(world.xz).toVar(), gy = dFdy(world.xz).toVar();
    const { ground, snow } = terrainMaterialState, lum = l.toVar();
    if (/g/.test(variant) && ground && water >= 1) {   // crowns on woods, patches on open land (SF_GROUND_FAR)
      const mfade = smoothstep(120, 500, dist).mul(float(1).sub(smoothstep(4000, 7000, dist))).toVar();
      If(mfade.greaterThan(0), () => {
        const at = (o) => objTex(m, 'uDetailTex', R1(world.xz).div(430).add(o), R1(gx).div(430), R1(gy).div(430)).rgb.sub(0.5);
        const m1 = at(vec2(0)).toVar(), m2 = float(0).toVar();
        const woods = smoothstep(0.10, 0.45, land.g.mul(2).sub(land.r).sub(land.b).div(max(lum.mul(2), 1e-3))).mul(float(1).sub(smoothstep(0.10, 0.22, lum))).toVar();
        If(woods.greaterThan(0), () => { m2.assign(at(R1(vec2(...ground)).mul(7 / 430)).g); });   // (the second sample only where there are trees)
        land.mulAssign(mix(m1.g.mul(0.32).add(m1.b.mul(0.20)), m1.g.sub(m2).mul(1.3).add(m1.g.mul(0.5)).add(m1.b.mul(0.25)), woods).mul(mfade).add(1));
        land.mulAssign(vec3(0.05, 0, -0.06).mul(m1.b).mul(float(1).sub(woods)).mul(mfade).add(1));
      });
    }
    if (/k/.test(variant) && snow) {   // SF_SNOW
      If(world.y.greaterThan(snow - 770), () => {
        // (snowRise)
        const inland = smoothstep(60000, 200000, length(world.xz.sub(vec2(24000, 106000)))), dry = smoothstep(-70000, 10000, world.z).mul(0.5).add(0.5);
        const rise = inland.mul(dry).mul(700).add(smoothstep(700000, 1250000, world.x).mul(250));
        const above = world.y.sub(rise.add(snow)).add(min(lum.sub(0.12), 0.1).mul(900)).toVar();
        If(above.greaterThan(-680), () => {
          const sn = objTex(m, 'uDetailTex', world.xz.div(2300), gx.div(2300), gy.div(2300)).sub(0.5);
          const k = smoothstep(-90, 170, above.add(sn.b.mul(800)).add(sn.g.mul(380))).toVar();
          If(k.greaterThan(0), () => {
            const o = vec2(0.021, 0.055), rip = objTex(m, 'uDetailTex', world.xz.mul(o), gx.mul(o), gy.mul(o)).g.sub(0.5);
            land.assign(mix(land, vec3(0.87, 0.92, 0.98).mul(rip.mul(0.16).add(1)), k.mul(0.94))); white.assign(k);
            const up = normalize(normalWorldGeometry).toVar();                                                                       // (the rock of steep ground)
            If(up.y.lessThan(0.88), () => {
              const d = vec2(0.00066, 0.00050), at = (g) => vec2(dot(g, d), dot(up.xz, g).negate().div(up.y).mul(0.0046)), st = objTex(m, 'uDetailTex', vec2(dot(world.xz, d), world.y.mul(0.0046)), at(gx), at(gy)).rgb.sub(0.5).toVar();
              const bare = smoothstep(ROCK[0], ROCK[1], float(1).sub(up.y).add(sn.g.mul(0.22)).add(st.g.mul(0.14)).add(rip.mul(0.16))).mul(smoothstep(0.12, 0.17, float(1).sub(up.y))).mul(k).toVar();
              land.assign(mix(land, vec3(0.105, 0.103, 0.108).mul(st.b.mul(0.8).add(st.g.mul(0.7)).add(rip.mul(1.3)).add(1)), bare)); white.assign(k.mul(float(1).sub(bare)));
            });
          });
        });
      });
    }
    waterN.assign(vec3(0, 1, 0));   // (initialised outside the branch: read on land too)
    if (sea) wind.assign(0.5);
    If(landA.lessThan(1), () => {
      let tx = uDepthXform, coastal, sand;
      if (m.userData.uniforms.uShoreBox) {
        const box = UD('uShoreBox', 'vec4');
        const delta = abs(world.xz.sub(box.xy));
        coastal = delta.x.lessThan(box.z).and(delta.y.lessThan(box.w));
        tx = coastal.select(UD('uShoreXform', 'vec4'), uDepthXform);
        sand = UD('uShoreSand', 'float');
      }
      const dUv = world.xz.mul(tx.xy).add(tx.zw);
      const dEnc = objTex(m, 'uDepthTex', dUv, gx.mul(tx.xy), gy.mul(tx.xy));
      const depth = dEnc.r.mul(dEnc.r).mul(60), shoreDist = dEnc.g.mul(dEnc.g).mul(2000);
      const shore = rs(160, 0, shoreDist).mul(float(1).sub(a));
      let ocean;
      if (coastal) ocean = coastal.select(dEnc.b.mul(mix(1, .064, sand)), dEnc.b);
      else if (ist) ocean = dEnc.b;
      else {
        const coastX = world.z.greaterThan(-21200).select(float(-11100), float(-9700));
        ocean = rs(coastX.add(500), coastX.sub(900), world.x);
      }
      const deep = mix(uWaterDeep, uWaterOcean, ocean);
      wcol.assign(mix(uWaterShallow, deep, smoothstep(0.5, 14, depth)));
      wcol.assign(mix(wcol, uWaterShallow.mul(1.35), shore.mul(0.6)));
      if (coastal) wcol.assign(mix(wcol, vec3(.022, .31, .32), coastal.select(dEnc.b.mul(sand), float(0))));
      const fade = float(1).sub(smoothstep(800, 12000, dist).mul(0.6));
      const slope = waveSlope(world.xz, dist, gx, gy)
        .mul(fade.mul(mix(0.55, 1, smoothstep(0.5, 6, depth))).mul(mix(0.35, 1, float(1).sub(smoothstep(0.4, 1.2, abs(world.y))))));
      const n0 = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
      const Vw = normalize(cameraPosition.sub(world));
      const ry = reflect(Vw.negate(), n0).y;
      waterN.assign(normalize(mix(n0, vec3(0, 1, 0), clamp(float(0.06).sub(ry).mul(6), 0, 1))));
      const seaLvl = float(1).sub(smoothstep(0.4, 1.2, abs(world.y)));
      const t = uTime;
      const swash = rs(0.45, 0.02, float(1).sub(img.a)).mul(float(1).sub(a)).toVar();
      const surfZone = ocean.mul(rs(280, 40, shoreDist)).mul(rs(11, 1.5, depth)).mul(float(1).sub(a)).toVar();
      If(swash.add(surfZone).greaterThan(0), () => {   // (off the shore there is no foam: its two textures are not read)
      const foamN = objTex(m, 'uWaveTex', world.xz.div(31).add(t.mul(vec2(0.013, 0.021))), gx.div(31), gy.div(31)).b;
      let surf;
      if (water >= 1) {
        const sets = objTex(m, 'uWaveTex', world.xz.div(610).add(vec2(0.37, t.mul(0.0015))), gx.div(610), gy.div(610)).b;
        const crest = smoothstep(0.74, 0.97, sin(shoreDist.mul(0.075).add(t.mul(0.55)).add(foamN.mul(1.6)).add(sets.mul(4))).mul(0.5).add(0.5)).mul(smoothstep(0.3, 0.62, sets));
        surf = surfZone.mul(crest.mul(0.85).add(rs(100, 15, shoreDist).mul(0.5))).mul(smoothstep(0.25, 0.7, foamN.add(0.15)));
      } else surf = surfZone.mul(0.35).mul(rs(100, 15, shoreDist));
      const foam = swash.mul(0.6).mul(smoothstep(0.3, 0.7, foamN)).add(surf).mul(seaLvl);
      wcol.assign(mix(wcol, vec3(0.62), clamp(foam, 0, 1).mul(0.85)));
      });
    });
    return vec4(mix(wcol, land, landA), 1);
  })();
  // FRAG_ROUGH: glassy water near, rougher far
  const far = sea ? mix(0.05, wind.sub(0.5).mul(0.30).add(sea.rough), smoothstep(150, 4500, dist)) : mix(0.05, 0.24, smoothstep(200, 7000, dist));
  nm.roughnessNode = mix(far, m.roughness, landA);
  // FRAG_NORMAL: water normal (world → view) mixed with the surface normal
  nm.normalNode = normalize(mix(cameraViewMatrix.mul(vec4(waterN, 0)).xyz, normalize(normalViewGeometry), landA));
  // FRAG_SPEC: land weak non-fresnel-boosted specular, water F0 0.02
  nm.setupSpecular = () => {
    const sc = mix(vec3(0.02), vec3(uLandSpec.mul(0.04)), landA);
    specularColor.assign(sc);
    specularColorBlended.assign(sc);
    specularF90.assign(mix(1, uLandSpec, landA));
  };
  if (/k/.test(variant) && terrainMaterialState.snow) {                                       // FRAG_SNOW
    const lighting = nm.setupLighting.bind(nm);
    nm.setupLighting = (builder) => { const o = vec3(lighting(builder)).toVar(); return o.mul(mix(vec3(1), vec3(...SNOW_GAIN), white.mul(smoothstep(SNOW_LIT[0], SNOW_LIT[1], dot(o, vec3(0.3, 0.6, 0.1)))))); };
  }
  sunVisLighting(nm, mix(1, vSunVis, uSunVisOn), sea ? mix(vec3(...sea.sky), vec3(1), landA) : null, sea ? mix(farGlint(dist), 1, landA) : null);
  return nm;
}, 'sf terrain', { refresh: 'observe', shared: SHARED });

// horizon ring (terrain-horizon.js): Pacific / generic hazy land beyond the terrain root; 'sf-horizon-1o' = İstanbul
registerPort(/^sf-horizon-1/, (m, key, convert) => {
  const nm = convert(m);
  const p = positionWorld.xz;
  let ocean;
  if (/^sf-horizon-1o/.test(key)) {
    ocean = max(rs(-40000, -46000, p.y), smoothstep(8000, 14000, p.y).mul(rs(70000, 62000, p.y)).mul(smoothstep(-126000, -116000, p.x)).mul(rs(60000, 50000, p.x)));
  } else {
    const coastX = p.y.greaterThan(0).select(
      mix(-12000, 10000, clamp(p.y.sub(55000).div(60000), 0, 1)),
      mix(-58000, -95000, clamp(p.y.negate().sub(75000).div(80000), 0, 1)));
    ocean = rs(coastX.add(3000), coastX.sub(3000), p.x);
  }
  const hz = ocean.toVar('hzOcean');
  const land = vec3(0.20, 0.17, 0.12).mul(objTex(m, 'uWaveTex', p.div(23000)).b.mul(0.3).add(0.85));
  const sea = m.userData.uniforms.uWaterOcean ? terrainMaterialState.sea : null;
  nm.colorNode = vec4(mix(land, sea ? US('uWaterOcean', 'color') : vec3(0.006, 0.022, 0.040), hz), 1);
  nm.roughnessNode = mix(0.95, sea ? sea.rough : 0.22, hz);
  if (sea) sunVisLighting(nm, float(1), mix(vec3(1), vec3(...sea.sky), hz), mix(1, farGlint(length(positionWorld.sub(cameraPosition))), hz));
  nm.setupSpecular = () => {
    const sc = mix(vec3(0.01), vec3(0.02), hz);
    specularColor.assign(sc);
    specularColorBlended.assign(sc);
    specularF90.assign(mix(0.3, 1, hz));
  };
  return nm;
}, 'sf horizon ring', { refresh: 'observe' });

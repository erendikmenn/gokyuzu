// SF / İstanbul terrain and horizon ring on the node path (docs/perf/webgpu-port.md). Node-only. GLSL reference:
// src/world-sf/terrain-material.js (FRAG_MAP, FRAG_ROUGH, FRAG_NORMAL, FRAG_SPEC, LIGHTS_BEGIN_SUNVIS, morph) and
// terrain-horizon.js. The ocean variants ('…o' keys) are İstanbul's (src/maps/ist.js oceanGLSL / horizonGLSL); a new
// map with its own ocean GLSL needs its TSL twin here.
import {
  Fn, If, vec2, vec3, vec4, float, attribute, positionLocal, positionGeometry, positionWorld, normalWorldGeometry,
  normalViewGeometry, cameraPosition, cameraViewMatrix, materialReference, varying, texture, smoothstep, clamp, mix,
  max, min, abs, length, normalize, dot, reflect, sin, fwidth, dFdx, dFdy, specularColor, specularColorBlended, specularF90,
  renderGroup, modelWorldMatrix, cross, sign, inverseSqrt, fract, property,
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

function snowRise(world) {
  const inland = smoothstep(60000, 200000, length(world.xz.sub(vec2(24000, 106000)))), dry = smoothstep(-70000, 10000, world.z).mul(0.5).add(0.5);
  return inland.mul(dry).mul(700).add(smoothstep(700000, 1250000, world.x).mul(250));
}

// ?terrainExp=alpine (terrain-alpine.js). The node path always draws tile meshes. Shelter, like sun visibility,
// is a normalized byte per vertex. The texture and all gradients are shared by the inclined projections.
function alpineLand(m, region, water, snow, p, dist, img, land, lum, white, relief, photo) {
  const world = positionWorld, h = world.y, alpha = img.a;
  const gx = dFdx(p).toVar(), gy = dFdy(p).toVar(), hx = dFdx(h).toVar(), hy = dFdy(h).toVar();
  const bump = float(0).toVar(), strength = float(0).toVar(), up = vec3(0, 1, 0).toVar();
  const band = (uv, dx, dy) => objTex(m, 'uDetailTex', uv, dx, dy).rgb.sub(0.5);
  const rotate = (a, b, period) => (v) => vec2(v.x.mul(a).sub(v.y.mul(b)), v.x.mul(b).add(v.y.mul(a))).div(period);
  const driftUV = rotate(0.5, -0.75, 2048), bedUV = rotate(0.9375, 0.3125, 512), jointUV = rotate(-0.625, 0.78125, 128);
  const shelter = varying(attribute('shelter', 'float'));
  If(alpha.greaterThan(0.8).and(h.greaterThan(snow ? Math.min(650, snow - 700) : 650)), () => {
    up.assign(normalize(normalWorldGeometry));
    const slope = float(1).sub(up.y).toVar(), dry = smoothstep(0.8, 1, alpha), high = smoothstep(2050, 2850, h);
    const green = smoothstep(0.08, 0.42, land.g.mul(2).sub(land.r).sub(land.b).div(max(lum.mul(2), 0.001))).mul(float(1).sub(high)).toVar();
    const cliff = smoothstep(650, 1650, h).mul(float(1).sub(green))
      .mul(mix(smoothstep(0.075, 0.24, slope), smoothstep(0.035, 0.125, slope), high)).toVar();
    const above = snow ? h.sub(region === 1 ? snowRise(world).add(snow) : snow).toVar() : float(-1000);
    If(cliff.greaterThan(0).or(above.greaterThan(-700)), () => {
      const drift = band(driftUV(p), driftUV(gx), driftUV(gy)).toVar();
      const bed = vec3(0).toVar(), joint = vec3(0).toVar(), chip = float(0).toVar();
      If(dist.lessThan(8500), () => {
        const dip = vec2(0.28, 2.35).div(512), uv = bedUV(p).add(dip.mul(h)).add(drift.bg.mul(vec2(0.12, 0.045)));
        bed.assign(band(uv, bedUV(gx).add(dip.mul(hx)), bedUV(gy).add(dip.mul(hy))).mul(rs(8500, 3600, dist)));
        if (water >= 1) If(dist.lessThan(2400), () => {
          const tilt = vec2(-1.45, 0.32).div(128), q = jointUV(p).add(tilt.mul(h)).add(bed.bg.mul(vec2(0.19, 0.045)));
          joint.assign(band(q, jointUV(gx).add(tilt.mul(hx)), jointUV(gy).add(tilt.mul(hy))).mul(rs(2400, 850, dist)));
          If(dist.lessThan(500), () => { chip.assign(band(p.div(32).add(joint.bg.mul(0.08)), gx.div(32), gy.div(32)).g.mul(rs(500, 100, dist))); });
        });
      });
      const hollow = shelter.mul(255).sub(128).div(127), exposure = dot(up.xz, vec2(85, -165 * (m.userData.atlas?.pole ?? 1))).add(hollow.mul(74));
      const scatter = drift.b.mul(350).add(drift.g.mul(150)).mul(mix(0.38, 1, smoothstep(0.005, 0.07, slope)));
      const cracks = bed.g.mul(0.62).add(joint.b.mul(0.38)).toVar();
      const cold = above.add(exposure).add(scatter).add(cracks.mul(90)).add(clamp(lum.sub(0.12), -0.12, 0.10).mul(650)).sub(green.mul(120));
      const ledge = slope.sub(hollow.mul(0.055)).add(dot(drift.gr, vec2(0.09))).add(bed.b.mul(0.10)).add(cracks.mul(0.19)).add(joint.g.mul(0.085)).add(chip.mul(0.05));
      const shed = smoothstep(0.035, 0.075, slope).mul(smoothstep(0.112, 0.166, ledge));
      const face = dry.mul(cliff).toVar(), cleft = abs(cracks.add(drift.r.mul(0.35))).toVar(), seam = rs(0.055, 0.008, cleft);
      const tone = clamp(drift.b.mul(0.55).add(0.78).add(bed.b.mul(0.63)).add(cleft.mul(1.9)).add(bed.r.mul(0.38)).add(joint.g.mul(0.65)).add(chip).sub(seam.mul(0.27)), 0.30, 1.85);
      const rock = vec3(0.089, 0.093, 0.106).mul(tone).add(vec3(0.023, 0.008, -0.012).mul(drift.g.add(joint.b)));
      land.assign(mix(land, rock, face.mul(0.96)));
      white.assign(dry.mul(smoothstep(-65, 100, cold)).mul(float(1).sub(shed)));
      const dust = drift.g.mul(0.10).add(0.985).add(bed.b.mul(0.12)).add(joint.g.mul(0.12)).add(chip.mul(0.15));
      land.assign(mix(land, vec3(0.83, 0.90, 0.98).mul(dust), white.mul(0.95)));
      bump.assign(drift.r.mul(1.5).add(bed.b.mul(2.4)).add(cleft.mul(1.65)).add(bed.r.mul(0.12)).add(joint.g.mul(0.28)).add(chip.mul(0.06)));
      strength.assign(mix(face, 0.19, white).mul(rs(8500, 3500, dist)));
    });
  });
  if (m.userData.atlas) atlasLand(m.userData.atlas, water, dist, img, land, lum, white,
    { p, gx, gy, hx, hy, band, rotate, shelter, bump, strength, up }, photo);
  const dh = vec2(dFdx(bump), dFdy(bump)).toVar();
  If(strength.greaterThan(0), () => {
    const dx = vec3(gx.x, hx, gx.y), dy = vec3(gy.x, hy, gy.y);
    const tx = cross(dy, up), ty = cross(up, dx), det = dot(dx, tx);
    const grad = tx.mul(dh.x).add(ty.mul(dh.y)).mul(sign(det).div(max(abs(det), 1e-6))).toVar();
    relief.assign(grad.mul(strength.mul(inverseSqrt(dot(grad, grad).mul(3).add(1)))));
  });
}

// terrain-atlas.js lowland. Use the raw orthophoto for cover, before the day grade and detail.
function atlasLand({ pole, wet, cap, top }, water, dist, img, land, lum, white,
  { p, gx, gy, hx, hy, band, rotate, shelter, bump, strength, up }, { m, uv, texels, size }) {
  const h = positionWorld.y;
  If(img.a.greaterThan(0.9).and(dist.lessThan(18000)).and(h.lessThan(top)), () => {
    up.assign(normalize(normalWorldGeometry));
    const grade = float(1).sub(up.y);
    const invL = float(1).div(max(0.025, lum));
    const leaf = smoothstep(0.12, 0.56, img.g.mul(2).sub(img.r).sub(img.b).mul(invL)).toVar();
    const straw = smoothstep(0.12, 0.53, img.r.sub(img.b).mul(invL));
    const bank = smoothstep(0.007, 0.105, grade).toVar(), rural = max(max(leaf, straw), bank);
    const weight = rural.mul(smoothstep(0.9, 1, img.a)).mul(float(1).sub(white)).mul(rs(top, top - 650, h)).mul(rs(18000, 7500, dist)).toVar();
    const bowl = shelter.mul(255).sub(128).div(127);
    const moisture = clamp(float(wet).sub(up.z.mul(pole).mul(0.42)).add(bowl.mul(0.32)), 0, 1);
    const canopy = leaf.mul(rs(0.14, 0.045, lum));
    const soil = vec3(1.13, 1.015, 0.84).sub(vec3(0.16, 0.10, 0.025).mul(moisture));
    const grass = vec3(1.05, 1.10, 0.87).add(vec3(-0.31, -0.15, 0.13).mul(moisture));
    const gain = mix(soil, grass, leaf).mul(float(1).sub(bowl.mul(0.24)).sub(bank.mul(0.17).mul(float(1).sub(leaf))));
    const albedo = land.mul(gain).add(vec3(0.008, 0.013, 0.009).mul(canopy)).toVar();
    if (cap > 0 && water >= 1) {
      const span = max(dot(gx, gx).add(hx.mul(hx)), dot(gy, gy).add(hy.mul(hy))).sqrt().toVar();
      const broadUV = rotate(0.875, -0.5, 1024), tuftUV = rotate(0.46875, 0.875, 256), fineUV = rotate(-0.78125, 0.625, 64);
      If(weight.greaterThan(0).and(dist.lessThan(9600)).and(span.lessThan(28)), () => {
        const reach = rs(9600, 4000, dist).mul(rs(28, 9, span)).toVar();
        const broad = band(broadUV(p), broadUV(gx), broadUV(gy)).toVar();
        const tuft = vec3(0).toVar(), grain = float(0).toVar(), contrast = float(0).toVar();
        if (cap >= 2) If(texels.lessThan(3).and(size.greaterThan(1)), () => {
          const edge = min(uv, float(1).sub(uv)).mul(512);
          const mip = objTex(m, 'uImg', uv);
          mip.levelNode = float(2);
          const avg = mip.toVar(), y = vec3(0.2126, 0.7152, 0.0722);
          const delta = dot(img.rgb.sub(avg.rgb), y).div(max(0.055, dot(img.rgb.add(avg.rgb), y)));
          contrast.assign(clamp(delta, -0.28, 0.28).mul(smoothstep(0.95, 1, avg.a)).mul(smoothstep(2, 5, min(edge.x, edge.y)))
            .mul(rs(3, 0.8, texels)).mul(smoothstep(1, 4, size)));
        });
        if (cap >= 2) If(dist.lessThan(3200).and(span.lessThan(7)), () => {
          const dip = vec2(0.19, 1.67).div(256), uv = tuftUV(p).add(dip.mul(h)).add(broad.bg.mul(vec2(0.095, 0.026)));
          tuft.assign(band(uv, tuftUV(gx).add(dip.mul(hx)), tuftUV(gy).add(dip.mul(hy))).mul(rs(3200, 1150, dist)).mul(rs(7, 2.5, span)));
          if (cap >= 3 && water >= 2) If(dist.lessThan(800).and(span.lessThan(2)), () => {
            const fine = fineUV(p).add(tuft.bg.mul(vec2(0.12, 0.031)));
            grain.assign(band(fine, fineUV(gx), fineUV(gy)).g.mul(rs(800, 200, dist)).mul(rs(2, 0.5, span)));
          });
        });
        const stone = smoothstep(0.005, 0.065, grade).mul(float(1).sub(leaf.mul(0.86))).toVar();
        const seam = tuft.g.mul(0.65).add(broad.g.mul(0.57)).add(tuft.b.mul(0.85)).toVar();
        const cleft = smoothstep(0.02, 0.32, seam.negate()).toVar();
        const cover = broad.g.mul(0.38).add(tuft.b.mul(0.34)).add(moisture.sub(0.5).mul(0.25));
        const crown = smoothstep(-0.35, 0.29, tuft.g.mul(0.85).add(broad.r.mul(0.65)).add(cover)).sub(0.5).toVar();
        const field = broad.b.mul(0.21).add(cover).add(broad.r.mul(0.28)).add(tuft.g.mul(0.34)).add(tuft.r.mul(0.35)).add(grain.mul(0.4));
        const coverColour = mix(field, crown.mul(0.68).add(tuft.r.mul(0.52)).add(broad.b.mul(0.26)).add(grain.mul(0.6)), canopy);
        const colour = mix(coverColour, abs(seam).mul(0.77).sub(0.14).sub(cleft.mul(0.42)).add(broad.r.mul(0.57)).add(tuft.r.mul(0.64)).add(grain), stone);
        const tint = vec3(0.24, 0, -0.27).mul(broad.b).add(vec3(-0.12, -0.055, 0.16).mul(stone));
        albedo.mulAssign(clamp(tint.add(colour).mul(float(1).sub(abs(contrast).mul(2))).add(contrast).mul(reach).add(1), 0.42, 1.65));
        const mound = mix(broad.g.mul(0.67).add(tuft.g.mul(0.24)), crown.mul(0.68).add(tuft.g.mul(0.23)), canopy);
        const surface = mix(mound, broad.g.mul(1.8).add(abs(seam).mul(0.94)).sub(cleft.mul(0.23)).add(tuft.r.mul(0.13)), stone);
        const amount = reach.mul(weight).mul(rs(0.6, 0, strength)).toVar();
        bump.assign(mix(bump, surface.add(broad.r.mul(0.21)).add(tuft.r.mul(0.075)).add(grain.mul(0.06)), amount));
        strength.assign(max(strength, amount.mul(0.78).mul(rs(5, 0.5, span))));
      });
    }
    land.assign(mix(land, albedo, weight));
  });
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
  const alpine = m.defines?.SF_ALPINE, atlas = m.userData.atlas;
  // The atlas writes inside conditional colour blocks, then reads in separate normal and lighting
  // stacks. A toVar initializer first used inside an If is emitted again outside it by r187.
  const relief = atlas ? property('vec3', 'sfRelief') : alpine ? vec3(0).toVar('sfRelief') : null;
  const white = atlas ? property('float', 'sfSnow') : float(0).toVar('sfSnow');
  // The anchor is on an 8192 m raster. Every rotated alpine pattern repeats a whole number of times across it.
  const anchor = alpine && m.userData.uniforms.uSfAnchor ? UD('uSfAnchor', 'vec2') : null;
  const metres = anchor ? varying(positionGeometry.xz.add(modelWorldMatrix.element(3).xz.sub(anchor))) : world.xz;
  const landA = float(1).toVar('sfLandA'), dist = float(0).toVar('sfDist'), waterN = vec3(0, 1, 0).toVar('sfWaterN');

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
    if (!atlas && water >= 1) {   // close-range ground detail (sampled unconditionally: implicit derivatives; dfade 0 = no change)
      const dfade = float(1).sub(smoothstep(80, 600, dist));
      const at = (period) => anchor ? metres.div(period).add(fract(anchor.div(period))) : world.xz.div(period);
      const g1 = objTex(m, 'uDetailTex', at(23)).r, g2 = objTex(m, 'uDetailTex', at(97).add(0.31)).g;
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
    if (alpine) {
      if (atlas) { relief.assign(vec3(0)); white.assign(0); }
      const photo = atlas ? { m, uv: vSfUv, size: uTile.y, texels: texels.toVar() } : null;
      alpineLand(m, alpine, water, +m.defines.SF_SNOW || 0, metres, dist, img, land, lum, white, relief, photo);
    } else if (/k/.test(variant) && snow) {   // SF_SNOW
      If(world.y.greaterThan(snow - 770), () => {
        // (snowRise)
        const rise = snowRise(world);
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
  const landN = normalize(normalViewGeometry);
  nm.normalNode = normalize(mix(cameraViewMatrix.mul(vec4(waterN, 0)).xyz,
    alpine ? normalize(landN.sub(cameraViewMatrix.mul(vec4(relief, 0)).xyz)) : landN, landA));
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

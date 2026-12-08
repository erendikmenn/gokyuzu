// City atlas PBR on the node path (docs/perf/webgpu-port.md). Node-only. GLSL reference: src/world-sf/city_material.js
// (map / roughness / metalness / normal / emissive patches). Key 'city_atlas_v1' (near: atlas normal map) or
// 'city_atlas_far_v1' (far LODs: no normal map).
import {
  Fn, vec2, vec3, vec4, float, attribute, varying, texture, materialReference, materialColor, positionView, normalViewGeometry,
  clamp, mix, max, sqrt, dot, length, normalize, cross, inverseSqrt, floor, fract, sin, step, select, dFdx, dFdy,
} from 'three/tsl';
import { registerPort } from '../../core/node-ports.js';

registerPort(/^city_atlas(_far)?_v1$/, (m, key, convert) => {
  const nm = convert(m);
  const far = key === 'city_atlas_far_v1';
  const u = m.userData.uniforms;
  const uNight = materialReference('userData.uniforms.uCityNight.value', 'float');
  const uNormalScale = materialReference('userData.uniforms.uCityNormalScale.value', 'float');
  const vFacade = varying(attribute('aFacade', 'vec2')), aLayer = attribute('aLayer', 'vec2');
  const vLayer = varying(aLayer.x), vSeed = varying(aLayer.y), vTint = varying(attribute('aTint', 'vec4').rgb);
  const uv = vec2(vFacade.x, vFacade.y.negate()), layer = floor(vLayer.add(0.5));
  const alb = texture(u.tCityAlbedo.value, uv).depth(layer).toVar('cityAlb');
  const mat = texture(u.tCityMat.value, uv).depth(layer).toVar('cityMat');
  const nrm = texture(u.tCityNrm.value, uv).depth(layer).toVar('cityNrm');
  nm.colorNode = vec4(materialColor.rgb.mul(alb.rgb).mul(mix(vec3(1), vTint, mat.r)), 1);
  nm.roughnessNode = clamp(mat.g, 0.04, 1);
  nm.metalnessNode = nrm.b;
  if (!far) {
    // tangent frame from screen-space derivatives (normal_fragment_maps replacement), faded out by 900 m
    nm.normalNode = Fn(() => {
      const nxy = nrm.rg.mul(2).sub(1).toVar();
      const fade = uNormalScale.mul(clamp(float(1).sub(length(positionView).div(900)), 0, 1));
      nxy.mulAssign(fade);
      const mapN = vec3(nxy, sqrt(max(0, float(1).sub(dot(nxy, nxy)))));
      const q0 = dFdx(positionView), q1 = dFdy(positionView);
      const st0 = dFdx(vFacade), st1 = dFdy(vFacade);
      const N = normalize(normalViewGeometry);
      const q1perp = cross(q1, N), q0perp = cross(N, q0);
      const T = q1perp.mul(st0.x).add(q0perp.mul(st1.x));
      const B = q1perp.mul(st0.y).add(q0perp.mul(st1.y));
      const det = max(dot(T, T), dot(B, B));
      const scale = select(det.equal(0), float(0), inverseSqrt(det));
      const mapped = normalize(T.mul(scale).mul(mapN.x).add(B.mul(scale).mul(mapN.y)).add(N.mul(mapN.z)));
      return select(fade.greaterThan(0.001).and(scale.greaterThan(0)), mapped, N);
    })();
  }
  // window lights at night: a per-cell hash against the window mask
  const cell = fract(sin(dot(floor(vFacade.mul(vec2(2, 4))).add(vSeed.mul(91.7)), vec2(12.9898, 78.233))).mul(43758.5453));
  const on = step(cell, mat.b.mul(0.7)).mul(uNight);
  nm.emissiveNode = select(uNight.greaterThan(0).and(mat.b.greaterThan(0.05)), vec3(1, 0.78, 0.5).mul(on).mul(1.6 * 4).mul(alb.rgb), vec3(0));
  return nm;
}, 'city atlas', { refresh: 'observe' });

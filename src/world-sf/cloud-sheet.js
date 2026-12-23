// ?hava=levha: a flat, even sheet of fog (&levha=<base m>,<top m>,<1/m>) instead of clouds. It proves the stage (cloud-stage.js) on a
// browser or a graphics card: mountains and wings must cut it cleanly, the HUD must stay in front, lights under it must fade.
import * as THREE from 'three';
import { LOG_DEPTH_GLSL } from './cloud-stage.js';
import { cloudAirGLSL, TO_SCREEN_GLSL } from './cloud-air.js';

export function sheetMaterial(params) {
  const [base = 2000, top = 2300, thick = 0.02] = (params.get('levha') || '').split(',').filter(Boolean).map(Number).filter(Number.isFinite);
  return new THREE.ShaderMaterial({
    name: 'cloud-sheet', transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uFar: { value: 1 }, uOwn: { value: 50 }, uInvProj: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() },
      uSheet: { value: new THREE.Vector3(base, top, thick) }, uLight: { value: new THREE.Vector3(1, 1, 1) },
    }]),
    vertexShader: /* glsl */`
      uniform mat4 uInvProj; uniform mat3 uCamRot; varying vec3 vRay;
      void main() { vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0); vRay = uCamRot * (v.xyz / -v.z); gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uOwn; uniform vec3 uSheet, uLight; varying vec3 vRay;
      ${LOG_DEPTH_GLSL}
      ${cloudAirGLSL()}
      ${TO_SCREEN_GLSL}
      void main() {
        // (t: metres along the view axis; one of them is length(vRay) metres of the ray)
        float y = cameraPosition.y;
        float dy = abs(vRay.y) < 1e-5 ? 1e-5 : vRay.y, a = (uSheet.x - y) / dy, b = (uSheet.y - y) / dy;
        float t0 = max(min(a, b), 0.0), t1 = max(a, b);
        if (t1 <= t0) discard;
        float alpha = 1.0 - exp(-uSheet.z * (t1 - t0) * length(vRay));
        gl_FragDepth = metresToDepth(max(t0, uOwn));
        gl_FragColor = vec4(toScreen(cloudAir(uLight, vRay * t0)) * alpha, alpha);
      }`,
  });
}

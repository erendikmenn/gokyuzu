// The sky's reflections under a closed sheet of cloud. The game's environment map holds a clear blue sky; below a sheet that would light the
// cockpit, the hangars and the trees blue. This is the same map without its colour and without its bright side; it takes the clear one's
// place while the eye is under the sheet, and changes back inside it, where nothing but grey is to be seen.
import * as THREE from 'three';

/** @param {{renderer, scene, at: number}} o  at: the altitude (m) of the change. Returns { step(y), rest(), dispose() }. */
export function createGreySky({ renderer, scene, at }) {
  let clear = null, grey = null;
  function make() {
    const source = scene.environment; if (!source || !source.isCubeTexture) return null;   // (three r187: the filtered map is a cube with mips)
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { tSky: { value: source } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`uniform samplerCube tSky; varying vec3 vDir;
        float lum(vec3 c) { return dot(min(c, vec3(4.0)), vec3(0.25, 0.5, 0.25)); }
        void main() {
          vec3 d = normalize(vDir); float all = 0.0;   // the mean of the sky round about: a sheet of cloud has no bright side
          for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; all += lum(textureLod(tSky, normalize(vec3(cos(a), 0.55, sin(a))), 5.0).rgb) / 8.0; }
          float below = lum(textureLod(tSky, vec3(0.0, -1.0, 0.0), 5.0).rgb);
          gl_FragColor = vec4(mix(vec3(below) * vec3(1.0, 0.99, 0.95), all * vec3(0.95, 1.0, 1.06) * (0.82 + 0.25 * max(d.y, 0.0)), smoothstep(-0.06, 0.04, d.y)), 1.0);
        }`,
    });
    const dome = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), material), pmrem = new THREE.PMREMGenerator(renderer);
    dome.add(ball); const target = pmrem.fromScene(dome, 0, 1, 1000); pmrem.dispose(); ball.geometry.dispose(); material.dispose();
    return target;
  }
  const api = {
    get on() { return !!grey && scene.environment === grey.texture; },
    step(y) {
      const under = y < at;
      if (under && !api.on) { grey ||= make(); if (grey) { clear = scene.environment; scene.environment = grey.texture; } } else if (!under) api.rest();
    },
    rest() { if (api.on) scene.environment = clear; },
    dispose() { api.rest(); if (grey) grey.dispose(); grey = null; },
  };
  return api;
}

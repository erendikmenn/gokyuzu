// Rain and snow close to the eye: one draw of thin streaks in a box of air that goes along with the camera. A drop keeps its place in the
// world (the box wraps around), so flying through them looks like flying: each streak is as long and points as the drop moves past the eye
// while a picture is taken. Up where it freezes the same drops are snow: paler, thicker, slower to fall.
import * as THREE from 'three';
import { TO_SCREEN_GLSL } from './cloud-air.js';
import { STORM_GLSL } from './cloud-storm.js';

const COUNT = 2600, BOX = 46, EXPOSURE = 1 / 70;

/** @param {{scene, sky: THREE.Texture, storm: object, wind: {x: number, z: number}}} o */
export function createNearRain({ scene, sky, storm, wind }) {
  const g = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(COUNT * 4);
  // (evenly spread and the same every time: the fractions of multiples of three irrational numbers)
  for (let i = 0; i < COUNT; i++) seeds.set([(i * 0.8191725134) % 1, (i * 0.6710436067) % 1, (i * 0.5497004779) % 1, (i * 0.7548776662) % 1], i * 4);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4)); g.instanceCount = 0;
  const u = { ...storm, tSky: { value: sky }, uAt: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uStreak: { value: new THREE.Vector3(0, -0.1, 0) }, uView: { value: new THREE.Vector2(1, 1) }, uNear: { value: 1 }, uSnow: { value: 0 }, uAlpha: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    name: 'rain-near', transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: u,
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform vec3 uAt, uStreak, uEye; uniform vec2 uView; uniform float uNear, uSnow, uAlpha; uniform sampler2D tSky;
      varying vec2 vUv; varying vec4 vCol;
      ${STORM_GLSL}
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec3 p = (fract(aSeed.xyz - uAt / ${BOX.toFixed(1)}) - 0.5) * ${BOX.toFixed(1)}; float far = length(p);
        mat3 turn = mat3(viewMatrix); vec3 a = turn * (p - uStreak * 0.5), b = turn * (p + uStreak * 0.5);
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vUv = vec2(position.x, position.y * 2.0 - 1.0);
        if (max(a.z, b.z) < -uNear) {
          vec4 q = projectionMatrix * vec4(a, 1.0), r = projectionMatrix * vec4(b, 1.0); vec2 d = (r.xy / r.w - q.xy / q.w) * uView; float l = length(d); d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
          float size = mix(0.0022, 0.0075, uSnow) * (0.6 + 0.8 * aSeed.w), px = size * projectionMatrix[1][1] * uView.y * 0.5 / max(-0.5 * (a.z + b.z), 0.1), w = max(px, mix(1.1, 1.9, uSnow));
          gl_Position = position.y < 0.5 ? q : r;
          gl_Position.xy += (vec2(-d.y, d.x) * position.x + d * (position.y * 2.0 - 1.0)) * w / uView * gl_Position.w;
          // a drop shows the bright sky behind it, turned over; a flake is lit by all of it
          vec3 light = mix(texelFetch(tSky, ivec2(0, 0), 0).rgb, texelFetch(tSky, ivec2(1, 0), 0).rgb, 0.35) * mix(1.6, 1.7, uSnow) + stormLight(uEye, 3.0e6) * 0.5;
          vCol = vec4(light, uAlpha * mix(0.42, 0.70, uSnow) * min(1.0, px / w * 2.2) * (1.0 - smoothstep(${(BOX * 0.26).toFixed(1)}, ${(BOX * 0.5).toFixed(1)}, far)));
        }
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying vec4 vCol;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      ${TO_SCREEN_GLSL}
      void main() {
        #include <logdepthbuf_fragment>
        float a = vCol.a * (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y * vUv.y * vUv.y * vUv.y); if (a < 0.002) discard;
        gl_FragColor = vec4(toScreen(vCol.rgb) * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.name = 'rain-near'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 1; mesh.visible = false; mesh.castShadow = mesh.receiveShadow = false; scene.add(mesh);
  const drift = new THREE.Vector3(), fall = new THREE.Vector3(), wrap = (v) => ((v % BOX) + BOX) % BOX;
  return {
    mesh, count: COUNT,
    /** rate 0 .. 1, snow 0 .. 1; v: the camera's own speed (m/s); inside: the eye is in a cockpit (nothing falls within it). */
    update({ rate, snow, cam, v, dt, inside, width, height }) {
      if (rate < 0.02) { mesh.visible = false; return; }
      fall.set(wind.x * 6, -(8.5 - 6.8 * snow), wind.z * 6); drift.addScaledVector(fall, dt);
      drift.set(wrap(drift.x), wrap(drift.y), wrap(drift.z));
      u.uAt.value.set(wrap(cam.x - drift.x), wrap(cam.y - drift.y), wrap(cam.z - drift.z)); u.uEye.value.copy(cam);
      u.uStreak.value.copy(fall).sub(v).multiplyScalar(EXPOSURE); const l = u.uStreak.value.length(); if (l > 5) u.uStreak.value.multiplyScalar(5 / l); else if (l < 0.02) u.uStreak.value.set(0, -0.02, 0);
      u.uView.value.set(width, height); u.uNear.value = inside ? 3.4 : 0.6; u.uSnow.value = snow; u.uAlpha.value = Math.min(1, 0.35 + rate);
      g.instanceCount = Math.round(COUNT * Math.min(1, 0.25 + rate * 0.9)); mesh.visible = true;
    },
    dispose() { scene.remove(mesh); g.dispose(); material.dispose(); },
  };
}

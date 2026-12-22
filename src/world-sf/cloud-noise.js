// The clouds' two noise volumes, made on the GPU when the clouds start (no download). Both repeat without a seam and hold one octave per
// channel, so the march can drop an octave that is finer than a pixel:
//   lobes:  r, g, b = the distance to the nearest of scattered points (Worley) at 4, 8 and 16 points across, a = soft Perlin noise
//   The rounded, sharply creased lobes of a cumulus are exactly that distance: a ball around every point, a crease where two meet.
import * as THREE from 'three';

const SIZE = 128;

const HASH = /* glsl */`
uvec3 pcg3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 rnd3(ivec3 c, int n, uint s) { return vec3(pcg3(uvec3((c % n + n) % n) + uvec3(s, s * 7u, s * 13u))) / 4294967295.0; }
`;

const FRAGMENT = /* glsl */`
precision highp float; precision highp int;
uniform float uSlice; uniform int uSeed; out vec4 outColor;
${HASH}
float worley(vec3 p, int n, uint s) {
  p *= float(n); ivec3 c = ivec3(floor(p)); vec3 f = p - vec3(c); float best = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 o = ivec3(x, y, z); vec3 d = vec3(o) + rnd3(c + o, n, s) - f; best = min(best, dot(d, d));
  }
  return min(sqrt(best), 1.0);
}
float perlin(vec3 p, int n, uint s) {
  p *= float(n); ivec3 c = ivec3(floor(p)); vec3 f = p - vec3(c), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float v[8];
  for (int i = 0; i < 8; i++) { ivec3 o = ivec3(i & 1, (i >> 1) & 1, (i >> 2) & 1); v[i] = dot(normalize(rnd3(c + o, n, s) * 2.0 - 1.0), f - vec3(o)); }
  return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y), mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z);
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uSlice + 0.5) / ${SIZE.toFixed(1)}; uint s = uint(uSeed);
  float soft = 0.0, a = 0.55; int n = 4;
  for (int i = 0; i < 4; i++) { soft += a * perlin(p, n, s + 40u + uint(i)); a *= 0.5; n *= 2; }
  outColor = vec4(worley(p, 4, s + 1u), worley(p, 8, s + 2u), worley(p, 16, s + 3u), clamp(soft * 0.9 + 0.5, 0.0, 1.0));
}`;

/** @returns {{lobes: THREE.Texture, fine: THREE.Texture, step: (n: number) => boolean}} step(n): make n more slices, false when all are there */
export function createCloudNoise(stage) {
  const make = () => {
    const t = new THREE.WebGL3DRenderTarget(SIZE, SIZE, SIZE, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.RepeatWrapping;
    return t;
  };
  const targets = [make(), make()];
  const material = new THREE.RawShaderMaterial({
    name: 'cloud-noise', glslVersion: THREE.GLSL3, uniforms: { uSlice: { value: 0 }, uSeed: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAGMENT,
  });
  let done = 0, used = false;
  /** The coarser copies: far away the march reads those, which is faster by half (neighbouring rays find their values side by side) and calmer. */
  const smaller = (texture) => {
    const { renderer } = stage, gl = renderer.getContext();
    renderer.setRenderTarget(null); renderer.state.bindTexture(gl.TEXTURE_3D, renderer.properties.get(texture).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_3D); renderer.state.unbindTexture();
  };
  return {
    lobes: targets[0].texture, fine: targets[1].texture,
    step(n) {
      for (; n > 0 && done < SIZE * 2; n--, done++) {
        used = true;
        material.uniforms.uSlice.value = done % SIZE;
        material.uniforms.uSeed.value = done < SIZE ? 11 : 977;
        stage.pass(material, targets[done < SIZE ? 0 : 1], done % SIZE);
        if ((done + 1) % SIZE === 0) smaller(targets[done < SIZE ? 0 : 1].texture);
      }
      if (done >= SIZE * 2 && used) { material.dispose(); used = false; }
      return done < SIZE * 2;
    },
    /** Gives the memory back; step() starts again. */
    release() { for (const t of targets) t.dispose(); done = 0; },
  };
}

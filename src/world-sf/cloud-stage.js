// The stage the clouds are drawn on (?hava=, src/world-sf/clouds.js; docs/visual/hava.md). The canvas has no readable depth and its glass,
// HUD, flames and smoke write none, so clouds laid over the finished picture would paint them over. One full-screen triangle (`mesh`) blends
// the clouds in between the solid things and the aircraft's see-through ones, tested against the real depth at every MSAA sample.
//
// Two ways, chosen per frame:
//   - usually `prepare` works the clouds out before the frame and the triangle is drawn on the canvas like everything else. The depth test
//     alone is exact as long as no ground reaches up to a cloud: behind the point where a ray meets the ground there is no cloud any more.
//   - with a mountain standing in a cloud (`needsDepth`) the clouds have to know where the ground ends them. The frame is then drawn into a
//     target with a depth texture; in the middle of it the depth is resolved and the clouds are worked out. That costs about 4 ms more on
//     an M4 at 1080p (a multisampled frame stored and loaded again, a target, a copy), hence only then.
// The target carries isXRRenderTarget (three r187 internal, see src/core/float-depth-target.js): every material keeps the canvas's program
// (tone mapping and sRGB in the shader, RGBA8, display-space blending) and the copy to the canvas is raw.
import * as THREE from 'three';

/** Layers of the world whose see-through parts (lights, wakes, glass) stand on the ground: under the clouds, or in front of them from below. */
const GROUND_LAYERS = new Set(['airports', 'landmarks', 'city', 'sf-terrain', 'sf-ships']);
const SKY_LAYERS = new Set(['sf-sky-dome', 'sf-fogbank']);

/** One triangle over the screen, for the passes and the composite. */
export function screenTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}

/** GLSL: the canvas's logarithmic depth (WebGLRenderer, logarithmicDepthBuffer) <-> metres along the view axis. */
export const LOG_DEPTH_GLSL = /* glsl */`
uniform float uFar;
float depthToMetres(float d) { return exp2(d * log2(uFar + 1.0)) - 1.0; }
float metresToDepth(float w) { return log2(1.0 + w) / log2(uFar + 1.0); }
`;

/**
 * @param {{renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, samples: number, enabled: () => boolean,
 *   needsDepth: () => boolean, prepare: (camera, stage) => void, mesh: THREE.Mesh, below: () => boolean}} o
 *   prepare: work the clouds out (stage.depth: the scene's depth, or null); mesh: the composite;
 *   below: the camera is under every cloud (the ground's lights are then in front of them);
 *   rain: a second triangle, blended after the clouds when the camera is under them and before them when it is not (its `userData.on` says whether it is drawn)
 */
export function installCloudStage({ renderer, scene, camera, samples, enabled, needsDepth, prepare, mesh, below, rain = null }) {
  const gl = renderer.getContext(), size = new THREE.Vector2();
  const inner = renderer.render;
  let target = null, inside = false, split = false, under = false, begun = false;
  const stage = { renderer, get depth() { return split && target ? target.depthTexture : null; }, width: 0, height: 0, frames: 0, reallocations: 0, active: false, split: false };

  const make = (w, h) => {
    const depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType);
    const t = new THREE.WebGLRenderTarget(w, h, { samples, depthTexture, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    t.texture.colorSpace = THREE.SRGBColorSpace;
    t.texture.internalFormat = 'RGBA8';
    t.isXRRenderTarget = true;
    t.resolveDepthBuffer = false;   // (resolved here, in the middle of the frame, not at its end)
    return t;
  };
  const copyMat = new THREE.RawShaderMaterial({
    name: 'cloud-stage-copy', glslVersion: THREE.GLSL3, uniforms: { tSrc: { value: null } },
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'precision highp float; uniform sampler2D tSrc; out vec4 outColor; void main() { outColor = texelFetch(tSrc, ivec2(gl_FragCoord.xy), 0); }',
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  });
  const copyScene = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), copyMesh = new THREE.Mesh(screenTriangle(), copyMat);
  copyMesh.frustumCulled = false; copyScene.matrixWorldAutoUpdate = false; copyScene.add(copyMesh);

  /** Draw one full-screen pass (material) into `rt` from inside or outside the frame. */
  const passScene = new THREE.Scene(), passMesh = new THREE.Mesh(copyMesh.geometry, copyMat);
  passMesh.frustumCulled = false; passScene.matrixWorldAutoUpdate = false; passScene.add(passMesh);
  stage.pass = (material, rt, layer = 0) => {
    passMesh.material = material;
    renderer.setRenderTarget(rt, layer);
    inner.call(renderer, passScene, flat);
  };

  /** Any other scene of the clouds' own into the target that is set. */
  stage.draw = (s, cam) => inner.call(renderer, s, cam);

  /** The frame's depth so far, one sample per pixel, into the target's depth texture. */
  function resolveDepth() {
    const p = renderer.properties.get(target), st = renderer.state;
    if (samples > 0) {
      st.bindFramebuffer(gl.READ_FRAMEBUFFER, p.__webglMultisampledFramebuffer);
      st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, p.__webglFramebuffer);
      gl.blitFramebuffer(0, 0, target.width, target.height, 0, 0, target.width, target.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    }
  }
  const begin = () => {   // (the first of the two triangles, in the middle of the frame)
    if (!inside || !split || begun) return;
    begun = true;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    resolveDepth();
    prepare(camera, stage);
    renderer.setRenderTarget(target);
    renderer.shadowMap.autoUpdate = shadowAuto;
  };
  for (const m of rain ? [mesh, rain] : [mesh]) { m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; m.onBeforeRender = begin; scene.add(m); }

  // ---- order of the see-through things: the sky's and the ground's, the clouds, the aircraft's ----
  const roots = new WeakMap();
  const place = (object) => {
    if (object === mesh) return 1;
    if (object === rain) return under ? 1.6 : 0.9;
    let k = roots.get(object);
    if (k === undefined) {
      let r = object;
      while (r.parent && r.parent !== scene) r = r.parent;
      k = SKY_LAYERS.has(r.name) ? 0 : GROUND_LAYERS.has(r.name) ? -1 : 2;
      roots.set(object, k);
    }
    return k < 0 ? (under ? 1.5 : 0.5) : k;
  };
  const byPlace = (a, b) => {
    const d = place(a.object) - place(b.object);
    if (d) return d;
    if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;   // (from here on: three's own order)
    if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder;
    if (a.z !== b.z) return b.z - a.z;
    return a.id - b.id;
  };

  renderer.render = function (s, cam) {
    if (s !== scene || cam !== camera || inside || renderer.getRenderTarget() !== null || !enabled()) { if (s === scene) stage.active = false; return inner.call(renderer, s, cam); }
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x), h = Math.max(1, size.y);
    stage.width = w; stage.height = h;
    split = needsDepth();
    if (split && (!target || target.width !== w || target.height !== h)) {
      if (target) { target.depthTexture.dispose(); target.dispose(); }   // (a step of the dynamic resolution)
      target = make(w, h);
      renderer.properties.get(target).__useRenderToTexture = false;
      stage.reallocations++;
    }
    const info = renderer.info, autoReset = info.autoReset, shadowAuto = renderer.shadowMap.autoUpdate;
    if (autoReset) info.reset();
    info.autoReset = false;   // (the frame's counters: the scene and the clouds' own draws)
    try {
      if (!split) {
        renderer.shadowMap.autoUpdate = false;
        prepare(camera, stage);
        renderer.setRenderTarget(null);
        renderer.shadowMap.autoUpdate = shadowAuto;
      }
      inside = true; begun = false; under = below(); mesh.visible = true; if (rain) rain.visible = split || rain.userData.on === true; stage.active = true; stage.split = split;
      renderer.setTransparentSort(byPlace);
      if (split) renderer.setRenderTarget(target);
      inner.call(renderer, s, cam);
      if (split) {
        renderer.setRenderTarget(null);
        copyMat.uniforms.tSrc.value = target.texture;
        renderer.shadowMap.autoUpdate = false;
        inner.call(renderer, copyScene, flat);
      }
      stage.frames++;
    } finally {
      inside = false; mesh.visible = false; if (rain) rain.visible = false;
      renderer.setTransparentSort(null);
      renderer.shadowMap.autoUpdate = shadowAuto;
      info.autoReset = autoReset;
      if (renderer.getRenderTarget() !== null) renderer.setRenderTarget(null);
    }
  };
  stage.release = () => { if (target) { target.depthTexture.dispose(); target.dispose(); target = null; } };
  return stage;
}

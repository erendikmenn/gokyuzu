// ?depth=rz (opt-in, measurement switch): reversed z on the default WebGL path. The canvas depth buffer is 24-bit fixed
// point, where reversed z gains nothing (about 20 m of depth resolution at 10 km with a 0.3 m near plane), so the
// frame renders into a target with a 32-bit float depth attachment and is copied to the canvas. Log depth (the
// default) writes gl_FragDepth and switches early z off; reversed z on a float buffer keeps both precision and early z.
//
// The target carries isXRRenderTarget (three r187 internal; its sites: WebGLPrograms tone mapping + output colour
// space, WebGLRenderer, WebGLTextures, renderers/shaders/UniformsUtils (fog / clear / unlit colours)): materials keep the canvas program variants (tone mapping and sRGB output in the
// shader, display-space blending), the colour attachment is RGBA8 holding the encoded values, and the copy is raw.
// Re-check on three upgrades. Without EXT_clip_control (Firefox) main.js keeps log depth and this is not installed.
import * as THREE from 'three';

/** WebGL2 context with EXT_clip_control? (a throwaway canvas: decides the renderer's options before it exists) */
export function clipControlSupported() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    const ok = !!(gl && gl.getExtension('EXT_clip_control'));
    if (gl) { const l = gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); }
    return ok;
  } catch { return false; }
}

/** Render to the canvas through a float-depth target (renderer created with reversedDepthBuffer: true, antialias: false). */
export function installFloatDepthTarget(renderer, { samples = 4 } = {}) {
  const render = renderer.render.bind(renderer);
  // renderer.resetState() / state.reset() (e.g. src/world-sf/city_material.js after raw GL calls) also switches reversed
  // depth off (three r187 WebGLState.reset: setReversed(false)) and forgets the depth clear value, which setReversed then
  // writes as 1 - null = 1, the near plane in reversed z (every fragment would fail the depth test): restore both
  const state = renderer.state, reset = state.reset;
  state.reset = function () { reset.apply(this, arguments); state.buffers.depth.setReversed(true); state.buffers.depth.setClear(1); };
  const size = new THREE.Vector2();
  let target = null;
  const make = (w, h) => {
    const depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType);   // DEPTH_COMPONENT32F (also the MSAA renderbuffer)
    const t = new THREE.WebGLRenderTarget(w, h, { samples, depthTexture, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    t.texture.colorSpace = THREE.SRGBColorSpace;
    t.texture.internalFormat = 'RGBA8';   // (= three's forced-linear MSAA renderbuffer of an XR target: the resolve blit needs equal formats)
    t.isXRRenderTarget = true;
    t.resolveDepthBuffer = false;   // (depth is never read: no per-frame depth resolve)
    return t;
  };
  // the copy: one triangle over the screen, raw texels (no tone mapping, no colour space conversion)
  const copyMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { tSrc: { value: null } },
    vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'precision highp float; uniform sampler2D tSrc; in vec2 vUv; out vec4 outColor; void main() { outColor = texelFetch(tSrc, ivec2(gl_FragCoord.xy), 0); }',
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  });
  copyMat.name = 'rz-copy';
  const copyGeo = new THREE.BufferGeometry();
  copyGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const copyMesh = new THREE.Mesh(copyGeo, copyMat);
  copyMesh.frustumCulled = false;
  const copyScene = new THREE.Scene();
  copyScene.add(copyMesh);
  const copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);   // (unused by the shader; three reverses its projection)
  const stats = { width: 0, height: 0, reallocations: 0 };

  renderer.render = function (scene, camera) {
    if (renderer.getRenderTarget() !== null || renderer.xr.isPresenting) return render(scene, camera);
    renderer.getDrawingBufferSize(size);
    size.set(Math.max(1, size.x), Math.max(1, size.y));
    if (!target || target.width !== size.x || target.height !== size.y) {
      if (target) { target.depthTexture.dispose(); target.dispose(); }   // (dynamic resolution steps)
      target = make(size.x, size.y);
      // no WEBGL_multisampled_render_to_texture path (e.g. Quest): it would attach a multisampled 32F depth texture
      renderer.properties.get(target).__useRenderToTexture = false;
      stats.width = size.x; stats.height = size.y; stats.reallocations++;
    }
    const info = renderer.info, autoReset = info.autoReset, shadowAuto = renderer.shadowMap.autoUpdate;
    if (autoReset) info.reset();
    info.autoReset = false;   // (the frame's counters: the scene + 1 draw for the copy, not the copy alone)
    try {
      renderer.setRenderTarget(target);
      render(scene, camera);
      renderer.setRenderTarget(null);
      copyMat.uniforms.tSrc.value = target.texture;
      renderer.shadowMap.autoUpdate = false;
      render(copyScene, copyCam);
    } finally {
      renderer.shadowMap.autoUpdate = shadowAuto;
      info.autoReset = autoReset;
      if (renderer.getRenderTarget() === target) renderer.setRenderTarget(null);
    }
  };
  return { stats, get target() { return target; } };
}

// The stage the clouds are drawn on (?hava=, src/world-sf/clouds.js; docs/visual/hava.md). The canvas has no readable depth and its glass,
// HUD, flames and smoke write none, so clouds laid over the finished picture would paint them over. One full-screen triangle (`mesh`) blends
// the clouds in between the solid things and the aircraft's see-through ones, tested against the real depth at every MSAA sample.
//
// `prepare` works the clouds out before the frame, and the triangle is drawn on the canvas like everything else. The depth test alone is
// exact as long as no ground reaches up to a cloud: behind the point where a ray meets the ground there is no cloud any more. With a mountain
// in a cloud the rays have to know where the ground ends them: cloud-land.js draws them a small picture of the ground's distance first.
import * as THREE from 'three';

/** Layers of the world whose see-through parts (lights, wakes, glass) stand on the ground: under the clouds, or in front of them from below. */
export const GROUND_LAYERS = new Set(['airports', 'landmarks', 'city', 'sf-terrain', 'world-terrain', 'sf-ships']);
export const SKY_LAYERS = new Set(['sf-sky-dome', 'sf-fogbank']);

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
 * @param {{renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, enabled: () => boolean,
 *   prepare: (camera, stage) => void, after?: () => void, mesh: THREE.Mesh, below: () => boolean}} o
 *   prepare: work the clouds out; after: the frame is drawn, whatever prepare changed for it goes back; mesh: the composite;
 *   below: the camera is under every cloud (the ground's lights are then in front of them);
 *   rain: a second triangle, blended after the clouds when the camera is under them and before them when it is not (its `userData.on` says whether it is drawn)
 */
export function installCloudStage({ renderer, scene, camera, enabled, prepare, after = null, mesh, below, rain = null }) {
  const size = new THREE.Vector2();
  const inner = renderer.render;
  let inside = false, under = false;
  const stage = { renderer, width: 0, height: 0, frames: 0, active: false };

  /** Draw one full-screen pass (material) into `rt` from inside or outside the frame. */
  const passScene = new THREE.Scene(), passMesh = new THREE.Mesh(screenTriangle()), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  passMesh.frustumCulled = false; passScene.matrixWorldAutoUpdate = false; passScene.add(passMesh);
  stage.pass = (material, rt, layer = 0) => {
    passMesh.material = material;
    renderer.setRenderTarget(rt, layer);
    inner.call(renderer, passScene, flat);
  };

  /** Any other scene of the clouds' own into the target that is set. */
  stage.draw = (s, cam) => inner.call(renderer, s, cam);

  for (const m of rain ? [mesh, rain] : [mesh]) { m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; scene.add(m); }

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
    const info = renderer.info, autoReset = info.autoReset, shadowAuto = renderer.shadowMap.autoUpdate;
    if (autoReset) info.reset();
    info.autoReset = false;   // (the frame's counters: the scene and the clouds' own draws)
    try {
      renderer.shadowMap.autoUpdate = false;
      prepare(camera, stage);
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = shadowAuto;
      inside = true; under = below(); mesh.visible = true; if (rain) rain.visible = rain.userData.on === true; stage.active = true;
      renderer.setTransparentSort(byPlace);
      inner.call(renderer, s, cam);
      stage.frames++;
    } finally {
      if (after) after();
      inside = false; mesh.visible = false; if (rain) rain.visible = false;
      renderer.setTransparentSort(null);
      renderer.shadowMap.autoUpdate = shadowAuto;
      info.autoReset = autoReset;
      if (renderer.getRenderTarget() !== null) renderer.setRenderTarget(null);
    }
  };
  return stage;
}

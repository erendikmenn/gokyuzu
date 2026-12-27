import { loadCode } from '../../core/load-code.js';
// route-view: create once with pilotSeat(scene, renderer). Every frame, after
// camera.updateMatrixWorld() and before clouds, call update(rig, camera, point,
// dt, perspective === 'pilot', trip, night). Call dispose() before disposing the renderer.
// Packed builds can supply globalThis.irtifaCockpit() -> Promise<ArrayBuffer>
// for a350_cockpit.glb. Use runway-view's Draco path or optionally set
// irtifaCockpit.draco = { js, wasm } to the two packaged decoder URLs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { model } from '../../aircraft/a350/model.js';

async function loadDeck(signal) {
  let bytes;
  if (globalThis.irtifaCockpit) bytes = await globalThis.irtifaCockpit();
  else {
    const response = await fetch(model.cockpitUrl, { signal });
    if (!response.ok) throw new Error('A350 kokpit ' + response.status);
    bytes = await response.arrayBuffer();
  }
  signal.throwIfAborted();
  const { instruments } = await loadCode(() => import('./world-seat-displays.js'));
  signal.throwIfAborted();
  // This deck has vertex colours and no images. It needs only Draco.
  const path = globalThis.irtifaCockpit?.draco ?? '/node_modules/three/examples/jsm/libs/draco/gltf/';
  const draco = new DRACOLoader().setDecoderPath(path).setWorkerLimit(1);
  try {
    const { scene } = await new GLTFLoader().setDRACOLoader(draco).parseAsync(bytes, '');
    return { root: scene, instruments };
  } finally {
    draco.dispose();
  }
}

function release(deck) {
  deck.removeFromParent();
  const resources = new Set();
  deck.traverse(o => {
    if (o.geometry) resources.add(o.geometry);
    if (o.material) resources.add(o.material);
    if (o.material?.map) resources.add(o.material.map);
  });
  for (const resource of resources) resource.dispose();
}

// The GLB batches all satin parts. Its unshaded MARK strokes (deck_kit.py)
// retain a distinct linear vertex colour even after Draco quantisation.
// Use that paint as the backlight mask without illuminating the surrounds,
// adding a light to the exterior or recompiling on day/night transitions.
function panelLight(deck) {
  const material = deck.getObjectByName('instrument_panel')?.material;
  if (!material?.vertexColors || !material.emissive) return null;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec3 ink = abs(vColor.rgb - vec3(.761, .799, .738));
      totalEmissiveRadiance *= 1. - smoothstep(.015, .05, max(ink.r, max(ink.g, ink.b)));
    `);
  };
  material.emissive.setRGB(.48, .36, .21);
  material.emissiveIntensity = 0;
  return material;
}

export function pilotSeat(scene, renderer) {
  const controller = new AbortController();
  // Raise the adjustable seat 8 cm along the aircraft's up axis to clear
  // the glare shield at cruise pitch. The full captain's EFIS stays in frame.
  const seatLift = new THREE.Vector3(0, .08, 0);
  const glance = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -.225);
  let active, deck, draw, backlight, loading = false, refresh = false;

  async function prepare() {
    loading = true;
    try {
      const { root, instruments } = await loadDeck(controller.signal);
      if (controller.signal.aborted) return release(root);
      deck = root;
      draw = instruments(deck, renderer);
      backlight = panelLight(deck);
      deck.visible = false;
      scene.add(deck);
      refresh = true;
    } catch (error) {
      if (deck) release(deck);
      deck = null;
      // Keep the unobstructed forward view. Retry on the next entry.
      if (!controller.signal.aborted) console.warn('A350 kokpit yüklenemedi', error);
    } finally {
      loading = false;
    }
  }

  function leave() {
    if (!active) return;
    const { object, visible, camera, near, far, fov } = active;
    object.visible = visible;
    if (deck) deck.visible = false;
    Object.assign(camera, { near, far, fov });
    camera.updateProjectionMatrix();
    active = null;
  }

  function update(rig, camera, point, dt, enabled, trip, night = false) {
    if (!enabled || controller.signal.aborted) return leave();
    const { object, eye } = rig;
    if (!active || active.object !== object || active.camera !== camera) {
      leave();
      active = { object, visible: object.visible, camera, near: camera.near, far: camera.far, fov: camera.fov };
      camera.near = .035;
      camera.fov = 72;
      camera.updateProjectionMatrix();
      refresh = true;
      if (!deck && !loading) prepare();
    }
    object.visible = false;
    camera.position.copy(eye.pilot).add(seatLift).applyQuaternion(object.quaternion).add(object.position);
    camera.quaternion.multiplyQuaternions(object.quaternion, glance);
    camera.updateMatrixWorld();
    if (!deck) return;
    deck.position.copy(object.position);
    deck.quaternion.copy(object.quaternion);
    deck.visible = true;
    if (backlight) backlight.emissiveIntensity = night ? 1 : 0;
    draw(point, object.quaternion, dt, refresh, trip);
    refresh = false;
    return deck;
  }

  function dispose() {
    leave();
    controller.abort();
    if (deck) release(deck);
    deck = draw = backlight = null;
  }
  return { update, dispose, async preload() {
    if (!deck && !loading && !controller.signal.aborted) await prepare();
    return !!deck;
  } };
}

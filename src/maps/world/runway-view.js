import { uploadContext } from '../../core/canvas-upload.js';
// Dedicated WebGL context, no regional world, cockpit, aircraft registry or asset cache.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { loadCode } from '../../core/load-code.js';
import { detectDevice } from '../../core/gpu-device.js';
import { runwaySurface } from './runway-surface.js';

export async function exterior(renderer, signal, model) {
  const libs = globalThis.irtifaStage?.libs || '/node_modules/three/examples/jsm/libs/';
  const response = await fetch(model.url, { signal });
  if (!response.ok) throw new Error('Uçak ' + response.status);
  const bytes = await response.arrayBuffer();
  const draco = new DRACOLoader().setDecoderPath(libs + 'draco/gltf/').setWorkerLimit(1);
  const ktx = new KTX2Loader().setTranscoderPath(libs + 'basis/').setWorkerLimit(1).detectSupport(renderer);
  try {
    const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx);
    return (await loader.parseAsync(bytes, '')).scene;
  } finally {
    draco.dispose();
    ktx.dispose();
  }
}

export function sky() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = uploadContext(c), gradient = ctx.createLinearGradient(0, 0, 0, 128);
  for (const [y, color] of [[0, '#1d5690'], [.39, '#6ba4de'], [.5, '#e2ebf2'], [.54, '#7991a4'], [1, '#24384e']]) {
    gradient.addColorStop(y, color);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 128);
  const env = new THREE.CanvasTexture(c);
  env.colorSpace = THREE.SRGBColorSpace;
  env.mapping = THREE.EquirectangularReflectionMapping;
  return env;
}

export async function createRunwayView(canvas, strip, signal, spec) {
  const wide = spec.id === 'a350';
  const { model, createRig } = wide ? await loadCode(() => import('../../aircraft/a350/model.js'))
    : await loadCode(() => import('../../aircraft/a320neo/model.js'));
  signal.throwIfAborted();
  const light = ['software', 'mobile', 'entry'].includes(detectDevice().tier);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(39, 1, .65, 11000);
  const sun = new THREE.DirectionalLight(0xffefd0, 2.65);
  const direction = new THREE.Vector3(-32, 58, 23), target = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const shadowPose = new THREE.Quaternion();
  let floor, local;
  let rig, shadowAge = 0, reduced = light, slow = 0;

  function dispose() {
    floor?.dispose();
    const resources = new Set();
    scene.traverse(o => {
      if (o.geometry) resources.add(o.geometry);
      if (o.isInstancedMesh) resources.add(o);
      if (o.material) for (const m of [].concat(o.material)) {
        resources.add(m);
        for (const v of Object.values(m)) if (v?.isTexture) resources.add(v);
      }
    });
    for (const r of resources) r.dispose();
    scene.environment?.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  try {
    const aircraft = await exterior(renderer, signal, model);
    rig = createRig(aircraft);
    scene.add(rig.object);
    signal.throwIfAborted();
    // The rig returns a zero vector for an absent node. Refuse stale or incomplete models.
    for (const c of spec.contacts) {
      const actual = rig.contacts.find(p => p.name === c.name);
      if (!actual || !(actual.position.distanceTo(c.position) <= .02)) throw new Error(c.name);
    }
    rig.setView('exterior');
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    scene.background = scene.environment = sky();
    scene.environmentIntensity = .76;
    scene.fog = new THREE.FogExp2(0xd1e2f0, .00018);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = light ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    sun.castShadow = true;
    sun.shadow.autoUpdate = false;
    sun.shadow.mapSize.setScalar(light ? 512 : 1024);
    const extent = wide ? 43 : 26;
    Object.assign(sun.shadow.camera, { left: -extent, right: extent, bottom: -extent, top: extent, near: 1, far: 150 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = .025;
    rig.object.traverse(o => {
      if (!o.isMesh || !o.layers.mask) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      o.castShadow = o.geometry.boundingSphere.radius > (light ? 3 : 1) || o.name.startsWith('wheel_');
    });
    if (document.getElementById('surface')?.getAttribute('aria-pressed') === 'true' && strip.origin) {
      const [{ createWorldFloor }, { localFrame }] = await Promise.all([
        loadCode(() => import('./surface-view.js')), loadCode(() => import('./geo.js')),
      ]);
      signal.throwIfAborted();
      local = localFrame(strip.origin);
      floor = createWorldFloor(renderer, scene, strip.elevation, strip.origin);
    }
    scene.add(runwaySurface(strip), sun, sun.target, new THREE.HemisphereLight(0xdeedff, 0xb3ab99, .75));
  } catch (e) {
    dispose();
    throw e;
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const scale = reduced ? Math.min(1, 720 / w, 480 / h) : Math.min(devicePixelRatio, 1.5, 1600 / w, 900 / h);
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
  }

  function draw(flight, dt, gearView) {
    if (!reduced) {
      slow = dt >= .05 ? slow + 1 : Math.max(0, slow - 1);
      if (slow >= 8) { reduced = true; resize(); }
    }
    const { position, quaternion, heading } = flight;
    const visual = flight.getVisualState();
    rig.object.position.copy(position);
    rig.object.quaternion.copy(quaternion);
    rig.update(dt, visual);
    sun.target.position.copy(position);
    sun.position.copy(direction).add(position);
    // Only the aircraft casts. The light follows it in translation, so refresh
    // depth on attitude changes and periodically for the flaps and struts.
    shadowAge += dt;
    if (!sun.shadow.map || shadowAge >= .4 || Math.abs(shadowPose.dot(quaternion)) < .999996) {
      sun.shadow.needsUpdate = true;
      shadowPose.copy(quaternion);
      shadowAge = 0;
    } else {
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
    }
    if (gearView) {
      if (wide) {
        camera.position.set(-16, -4.2, 11);
        target.set(-5.4, -4.2, 3);
      } else {
        camera.position.set(-13, -2.65, 7);
        target.set(-3, -2.5, 1);
      }
    } else {
      const distance = wide ? Math.max(90, 111 / camera.aspect) : Math.max(54, 65 / camera.aspect);
      camera.position.set(0, distance * .27, distance);
      target.set(0, 5, -7);
    }
    const yaw = -heading * Math.PI / 180;
    camera.position.applyAxisAngle(up, yaw).add(position);
    target.applyAxisAngle(up, yaw).add(position);
    camera.lookAt(target);
    if (floor) {
      const point = local.toGlobal(position);
      point.altitudeM = Math.max(0,position.y-strip.elevation);
      floor.update(point,dt);
    }
    renderer.render(scene, camera);
    return visual;
  }
  return { contacts: rig.contacts, draw, resize, dispose };
}

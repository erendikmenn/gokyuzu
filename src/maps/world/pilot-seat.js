// route-view: create once with pilotSeat(scene, renderer). Every frame, after
// camera.updateMatrixWorld() and before clouds, call update(rig, camera, point,
// dt, perspective === 'pilot'). Call dispose() before disposing the renderer.
// Packed builds can supply globalThis.irtifaCockpit() -> Promise<ArrayBuffer>
// for a350_cockpit.glb. Use runway-view's Draco path or optionally set
// irtifaCockpit.draco = { js, wasm } to the two packaged decoder URLs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { model } from '../../aircraft/a350/model.js';
import { uploadContext } from '../../core/canvas-upload.js';
import { DEG, FT, KT, wrap360 } from '../../flight/fixedwing-util.js';
import { SPEED_MPS } from './journey.js';

async function loadDeck(signal) {
  let bytes;
  if (globalThis.irtifaCockpit) bytes = await globalThis.irtifaCockpit();
  else {
    const response = await fetch(model.cockpitUrl, { signal });
    if (!response.ok) throw new Error('A350 kokpit ' + response.status);
    bytes = await response.arrayBuffer();
  }
  signal.throwIfAborted();
  // This deck has vertex colours and no images. It needs only Draco.
  const path = globalThis.irtifaCockpit?.draco ?? '/node_modules/three/examples/jsm/libs/draco/gltf/';
  const draco = new DRACOLoader().setDecoderPath(path).setWorkerLimit(1);
  try {
    return (await new GLTFLoader().setDRACOLoader(draco).parseAsync(bytes, '')).scene;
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

// Route points have ground speed and altitude, but no engine or air data.
// Share the two pilots' displays and keep uploads independent of frame rate.
function instruments(deck, renderer) {
  const attitude = new THREE.Euler(0, 0, 0, 'YXZ');
  const gearHandle = deck.getObjectByName('gear_handle'), flapLever = deck.getObjectByName('lever_R');
  if (!gearHandle || !flapLever) throw new Error('A350 kumandaları eksik');
  function panel(names, w, h, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = uploadContext(canvas, { alpha: false });
    const map = new THREE.CanvasTexture(canvas);
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    for (const name of names) deck.getObjectByName('screen_' + name).material = material;
    g.textAlign = 'center';
    let previous;
    return (...values) => {
      if (previous && values.every((v, i) => v === previous[i])) return;
      previous = values;
      g.fillStyle = '#040911';
      g.fillRect(0, 0, w, h);
      g.font = 'bold 18px monospace';
      g.fillStyle = '#69ffaa';
      paint(g, ...values);
      map.needsUpdate = true;
    };
  }
  const primary = panel(['efis_capt', 'efis_fo'], 384, 240, (g, hdg, speed, alt, pitch, bank) => {
    g.fillText('GS ' + speed, 58, 24);
    g.fillText(alt + ' FT', 177, 24);
    g.fillText(hdg + '°', 303, 24);
    g.save();
    g.translate(112, 129);
    g.beginPath();
    g.arc(0, 0, 81, 0, 2 * Math.PI);
    g.clip();
    g.rotate(bank);
    g.translate(0, pitch * 150);
    g.fillStyle = '#1e95ee';
    g.fillRect(-90, -330, 180, 330);
    g.fillStyle = '#ac602c';
    g.fillRect(-90, 0, 180, 330);
    g.fillStyle = 'white';
    g.fillRect(-90, -1, 180, 2);
    for (let i = -6; i <= 6; i++) {
      if (!i) continue;
      const half = i % 2 ? 11 : 23;
      g.fillRect(-half, i * 13, 2 * half, 2);
    }
    g.restore();
    g.fillStyle = '#ffed35';
    g.fillRect(49, 127, 48, 5);
    g.fillRect(127, 127, 48, 5);
    g.fillRect(109, 126, 6, 6);
    g.strokeStyle = '#afc5da';
    g.lineWidth = 2;
    for (let r = 34; r <= 136; r += 34) {
      g.beginPath();
      g.arc(303, 188, r, -2.15, -1);
      g.stroke();
    }
    g.save();
    g.translate(303, 188);
    g.fillStyle = 'white';
    g.font = 'bold 15px monospace';
    const heading = Number(hdg);
    for (let h = Math.ceil(heading / 5) * 5 - 30; h <= heading + 30; h += 5) {
      const course = wrap360(h);
      g.save();
      g.rotate((h - heading) * DEG);
      g.fillRect(-1, -136, 2, course % 10 ? 5 : 9);
      if (!(course % 10)) g.fillText(course / 10, 0, -111);
      g.restore();
    }
    g.restore();
    g.fillStyle = '#42ff85';
    g.fillRect(302, 86, 3, 95);
    g.fillStyle = '#ffed35';
    g.fillRect(288, 186, 30, 4);
    g.fillRect(301, 176, 4, 28);
  });
  const position = panel(['ois_capt', 'ois_fo', 'mfd'], 256, 160, (g, lat, lon) => {
    g.fillStyle = '#46d9ff';
    g.fillText('POSITION', 128, 29);
    g.fillStyle = 'white';
    g.fillText('LAT   ' + lat, 128, 78);
    g.fillText('LON   ' + lon, 128, 119);
  });
  const configuration = panel(['ecam'], 256, 160, (g, gear, flap) => {
    g.fillText('A350-900', 128, 28);
    g.fillStyle = '#46d9ff';
    g.fillText('GEAR          FLAPS', 128, 73);
    for (const [x, value] of [[53, gear], [202, flap]]) {
      g.fillStyle = '#344651';
      g.fillRect(x - 35, 91, 70, 6);
      g.fillStyle = '#69ffaa';
      g.fillRect(x - 35, 91, 70 * value, 6);
      g.fillText(Math.round(100 * value) + '%', x, 130);
    }
  });
  const guidance = panel(['fcu'], 384, 34, (g, hdg, speed, alt) => {
    g.fillStyle = '#ffefce';
    g.fillText('GS ' + speed + '    HDG ' + hdg + '    ALT ' + alt, 192, 24);
  });
  let elapsed = 0;
  return (point, rotation, dt, force) => {
    const gear = point.gear ?? 0, flap = point.flap ?? 0;
    gearHandle.rotation.x = (gear - .5) * 1.25;
    flapLever.rotation.x = -.75 + flap * 1.45;
    elapsed += dt;
    if (!force && elapsed < .1) return;
    elapsed = 0;
    attitude.setFromQuaternion(rotation);
    const heading = String(wrap360(Math.round(point.headingDeg))).padStart(3, '0');
    const speed = Math.round((point.speedMps ?? SPEED_MPS) / KT);
    const altitude = Math.round(point.altitudeM / FT);
    primary(heading, speed, altitude, attitude.x, attitude.z);
    guidance(heading, speed, altitude);
    position(point.lat?.toFixed(4) ?? '---', point.lon?.toFixed(4) ?? '---');
    configuration(gear, flap);
  };
}

export function pilotSeat(scene, renderer) {
  const controller = new AbortController();
  // Raise the adjustable seat 8 cm along the aircraft's up axis to clear
  // the glare shield at cruise pitch. The full captain's EFIS stays in frame.
  const seatLift = new THREE.Vector3(0, .08, 0);
  const glance = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -.225);
  let active, deck, draw, loading = false, refresh = false;

  async function prepare() {
    loading = true;
    try {
      const root = await loadDeck(controller.signal);
      if (controller.signal.aborted) return release(root);
      deck = root;
      draw = instruments(deck, renderer);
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

  function update(rig, camera, point, dt, enabled) {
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
    draw(point, object.quaternion, dt, refresh);
    refresh = false;
  }

  function dispose() {
    leave();
    controller.abort();
    if (deck) release(deck);
    deck = draw = null;
  }
  return { update, dispose, async preload() {
    if (!deck && !loading && !controller.signal.aborted) await prepare();
    return !!deck;
  } };
}

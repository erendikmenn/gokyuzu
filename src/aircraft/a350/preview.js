import { uploadContext } from '../../core/canvas-upload.js';
// Standalone flat test strip. No game boot, map, network services or registry mutation.
import { addAirfield } from './airfield.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadCode } from '../../core/load-code.js';
import { createAssetLoader } from '../../core/assets.js';
import { createFixedWingModel } from '../../flight/fixedwing.js';
import { createInput } from '../../flight/input.js';
import { model, createRig } from './model.js';
import spec from './spec.js';
import { world, final } from './strip.js';

const q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const status = $('status'), footer = document.querySelector('footer');
const lod = q.get('lod') === '1';
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
const exteriorRatio = Math.min(devicePixelRatio, 1.5);
let inside = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, .04, 35000);
const orbit = camera.clone();
const controls = new OrbitControls(orbit, renderer.domElement);
controls.minDistance = .5;
controls.maxDistance = 210;
let framing;
function fitView() {
  if (!framing || inside) return;
  const [degrees, minAspect] = framing;
  const scale = Math.max(1, minAspect / camera.aspect);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(degrees/2)) * scale));
}
function resize() {
  // Supersample fine panel strokes on 1× screens. Limit the extra pixels on large displays.
  const budget = Math.sqrt(3600000 / (innerWidth * innerHeight));
  const ratio = inside ? Math.max(exteriorRatio, Math.min(2, budget, Math.max(1.45, devicePixelRatio))) : exteriorRatio;
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = orbit.aspect = innerWidth / innerHeight;
  fitView();
  camera.updateProjectionMatrix();
  orbit.updateProjectionMatrix();
}
resize();
addEventListener('resize', resize);

// Soft horizon for the paint and glazing. Use the same sky for reflections
// and background, without loading an environment map.
const sky = document.createElement('canvas');
sky.width = 256;
sky.height = 128;
const skyPen = uploadContext(sky);
const gradient = skyPen.createLinearGradient(0, 0, 0, 128);
for (const [at, color] of [[0, '#396cb3'], [.34, '#72ade9'], [.5, '#d2e3f1'], [.52, '#aaa698'], [1, '#60646a']]) {
  gradient.addColorStop(at, color);
}
skyPen.fillStyle = gradient;
skyPen.fillRect(0, 0, 256, 128);
const skyMap = new THREE.CanvasTexture(sky);
skyMap.mapping = THREE.EquirectangularReflectionMapping;
skyMap.colorSpace = THREE.SRGBColorSpace;
scene.background = scene.environment = skyMap;
scene.environmentIntensity = .68;
const defaultFog = .000254;
scene.fog = new THREE.FogExp2(0xc7d7e4, defaultFog);
const sun = new THREE.DirectionalLight(0xffefd6, 2.48);
const direction = new THREE.Vector3(-48, 64, -37);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -47, right: 47, bottom: -47, top: 47, near: 1, far: 180 });
sun.shadow.bias = -.00014;
sun.shadow.normalBias = .018;
scene.add(sun, sun.target, new THREE.HemisphereLight(0xd6eaff, 0x797065, .69));

const strip = document.createElement('canvas');
strip.width = 256;
strip.height = 4096;
const paint = uploadContext(strip);
paint.fillStyle = '#4c4b4b';
paint.fillRect(0, 0, 256, 4096);
// Rubber deposits give the final approach a touchdown reference.
for (let i = 0; i < 52; i++) {
  paint.fillStyle = 'rgba(18,22,27,.054)';
  const sign = i % 2 ? 1 : -1;
  paint.fillRect(128 + sign * (15 + i * 13 % 19), 3080 + i * 29 % 480, 3, 206 + i * 53 % 170);
}
paint.fillStyle = '#e8e7e3';
for (const x of [7, 247]) paint.fillRect(x, 0, 2, 4096);
for (let z = 120; z < 3960; z += 60) paint.fillRect(126, z, 4, 32);
paint.save();
paint.textAlign = 'center';
paint.font = 'bold 36px system-ui';
paint.scale(3, 1);
paint.fillText('36', 128 / 3, 4000);
paint.restore();
for (const x of [22, 178]) {
  for (let i = 0; i < 6; i++) paint.fillRect(x + i * 10, 4024, 6, 46);
  paint.fillRect(x + 16, 3750, 25, 52);
}
const texture = new THREE.CanvasTexture(strip);
texture.colorSpace = THREE.SRGBColorSpace;
texture.anisotropy = 8;
function surface(w, h, y, z, mat) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial(mat));
  mesh.position.set(0, y, z);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
addAirfield(scene, surface(64, 4096, 0, -1920, { map: texture }));
const views = {
  apron: ['Apron', [-75, 6.8, -91], [0, .7, -1], [24.5, 1.41]],
  port: ['Sol profil', [-165, 1.6, -3], [0, 2.4, 0], [16, 1.61]],
  starboard: ['Sağ profil', [165, 1.6, 8], [0, 2.4, 0], [16, 1.61]],
  front: ['Ön görünüş', [-.5, 1, -69], [0, 1.4, -8], [29, 1.34]],
  tail: ['Kuyruk', [-26, 7, 24], [0, 6.7, 24], [31, 1.27]],
  chase: ['Takip', [0, 24, 84], [0, 1, -10]],
  nose: ['Burun', [-11.6, 2.2, -40], [0, .15, -28]],
  engine: ['Motor', [-13, -1, -19], [-9.4, -2.8, -8]],
  gear: ['Ana takım', [-11, -4.5, 7], [-5.3, -4, 2.8]],
  service: ['Yer hizmetleri', [21, 2, -27], [0, 0, -21]],
  wing: ['Kanat', [-27, 9, 49], [-10, .5, 1]],
};
if (!lod) {
  // Look directions about the actual pilot eye. Angles are pitch and yaw in radians.
  views.tulip = ['Lale · sol', [-32, 4.7, 17], [0, .9, 13], [21, 1.58]];
  views.tulipR = ['Lale · sağ', [32, 4.7, 17], [0, .9, 13], [21, 1.58]];
  views.titles = ['Gövde yazısı', [-39, 3.2, -18], [0, .8, -14.8], [21.5, 1.64]];
  views.flaps = ['Flap ve spoiler', [-22, 8.7, 19], [-13, .2, 2.7], [36, 1.44]];
  views.brakes = ['Teker ve fren', [-7.6, -4.45, 6.5], [-5.35, -4.65, 3.15], [34, 1.3]];
  views.reverse = ['Ters itki', [-18, -3.56, -2.6], [-9.4, -2.8, -6.6], [31, 1.5]];
  views.entry = ['1L · Yolcu kapısı', [-7.45, .7, -24.8], [-2.93, .58, -27.70], [38, 1.28]];
  views.hold = ['Ön kargo kapağı', [8.2, -2.5, -23.8], [2.85, -1.28, -21.4], [38, 1.45]];
  views.retract = ['İniş takımı · Alttan', [0, -13.5, -5.4], [0, -2.5, 2.75], [38, 1.85]];
  views.nosewheel = ['Burun takımı', [-5.4, -4.1, -24.8], [0, -3.7, -25.55], [45, 1.35]];
  views.cockpit = ['Kokpit', null, { fov: 100, pitch: -.35, yaw: 0 }];
  views.instruments = ['Göstergeler', null, { fov: 34, pitch: -.56, yaw: -.15 }];
  views.pedestal = ['Orta konsol', null, { fov: 44, pitch: -.84, yaw: -1.13 }];
  views.overhead = ['Tavan paneli', null, { fov: 78, pitch: .85, yaw: -1.16 }];
  views.center = ['Kokpit bütünü', null, { fov: 73, pitch: -.48, yaw: .03, eye: [.57, .17, .42] }];
}
const loader = createAssetLoader(renderer);
async function start() {
  const { scene: exterior } = await loader.loadGLTF(lod ? model.lodUrl : model.url);
  const rig = lod ? { object: exterior, contacts: spec.contacts } : createRig(exterior);
  scene.add(rig.object);
  exterior.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  const wasm = q.get('fdm') === 'wasm';
  let factory = createFixedWingModel;
  if (wasm) {
    const { loadWasmFactories, fetchBytes } = await loadCode(() => import('../../flight/wasm-load.js'));
    factory = (await loadWasmFactories('/.cache/a350-wasm/wasm32-unknown-unknown/wasm/gokyuzu_wasm.wasm', fetchBytes)).fixedWing;
  }
  const flight = factory(spec, { contacts: rig.contacts });
  const input = createInput();
  let view, paused = false, doors = false, hud = q.get('hud') !== '0';
  let loading, displays, press;
  let inspection, pendingStow = false;
  const slider = $('travel');
  const canInspect = () => !lod && !inside && !doors && !flight.crashed && (flight.onGround ? flight.groundSpeed < .1 : flight.agl > 30);
  function inspectionUI() {
    const enabled = !!inspection && !inspection.closing;
    $('movement').hidden = !hud || !enabled;
    $('mechanics').setAttribute('aria-pressed', String(enabled));
    $('mechanics').textContent = enabled ? 'İncelemeyi bitir' : flight.onGround ? 'Hareketli parçalar' : 'Takımı incele';
    $('pause').disabled = $('service').disabled = !!inspection;
  }
  // A momentary K press can end while the flight clock is stopped.
  function resumeInputs() {
    if (!paused && !inspection && pendingStow) {
      flight.command('speedbrakeRelease');
      pendingStow = false;
    }
  }
  function endInspection() {
    inspection = null;
    inspectionUI();
    resumeInputs();
    updateRig(0);
  }
  slider.oninput = () => {
    if (inspection && !inspection.closing) inspection.aim(slider.valueAsNumber / 100);
  };
  $('mechanics').onclick = () => {
    if (inspection && !inspection.closing) inspection.aim(null);
    else if (canInspect()) {
      const inAir = !flight.onGround;
      if (inAir && !inspection) {
        if (view !== 'nosewheel') look('retract');
        slider.value = flight.gear > .5 ? '0' : '100';
      }
      inspection ??= rig.inspect(flight.getVisualState(), inAir);
      inspection.aim(slider.valueAsNumber / 100);
      if (view === 'apron') look('flaps');
    }
    inspectionUI();
  };
  function updateRig(dt) {
    const v = flight.getVisualState();
    v.doors = Number(doors);
    v.gForce = flight.gForce;
    if (inside) v.parkingBrake = flight.parkingBrake;
    rig.update(dt, v);
  }
  function refreshDeck() {
    if (paused) updateRig(0);
    displays.update(0, true);
  }
  async function loadDeck() {
    const [deck, { bindDisplays }] = await Promise.all([loader.loadGLTF(model.cockpitUrl), loadCode(() => import('./displays.js'))]);
    rig.attachCockpit(deck.scene);
    displays = bindDisplays(rig.screens, model.displays, flight, world, deck.scene.userData.registration);
    if (inside) refreshDeck();
  }
  function look(key) {
    press = null;
    view = Object.hasOwn(views, key) ? key : 'apron';
    // Keep the threshold distinct from the grass at the 4 km final spawn.
    scene.fog.density = view === 'cockpit' ? .000095 : defaultFog;
    const [label, from, at] = views[view];
    const wasInside = inside;
    inside = from === null;
    if (inside && inspection) endInspection();
    if (inside !== wasInside) resize();
    controls.enabled = !inside;
    rig.setView?.(inside ? 'cockpit' : 'exterior');
    framing = inside ? null : views[view][3] || [36, view === 'chase' ? 1.36 : 1.2];
    if (inside) camera.fov = at.fov;
    else fitView();
    camera.updateProjectionMatrix();
    if (inside) {
      if (displays) refreshDeck();
      orbit.position.copy(rig.eye.pilot);
      if (at.eye) orbit.position.add(new THREE.Vector3(...at.eye));
      orbit.rotation.set(at.pitch, at.yaw, 0, 'YXZ');
      loading ??= loadDeck().catch((e) => {
        console.error(e);
        loading = null;
        look('chase');
      });
    } else {
      orbit.position.fromArray(from);
      controls.target.fromArray(at);
      controls.update();
    }
    $('presets').value = view;
    $('view').textContent = 'C · Sonraki';
  }
  function reset(mode = 'ground') {
    const spawn = mode === 'final' ? final : mode === 'air' ? { x: 0, z: 5800, altitude: 600, speed: spec.spawnSpeed } : { x: 0, z: 0 };
    flight.reset(spawn, world);
    pendingStow = false;
    rig.resetSpeedbrake?.();
    if (mode === 'final') flight.command('autopilot');
    input.setAircraft(spec);
    input.setThrottle(flight.pendingThrottle);
    flight.pendingThrottle = null;
    doors = paused = false;
    look(mode === 'ground' ? 'apron' : 'chase');
    // A pause before the next frame must not leave the old panels visible.
    if (inspection) endInspection();
    else if (!lod) updateRig(0);
  }
  if (!lod && q.get('final') === '1') reset('final');
  else if (!lod && q.get('air') === '1') reset('air');
  else reset();
  if (q.has('view')) look(q.get('view'));
  doors = q.get('doors') === '1';
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (inside && e.button === 0) press = e;
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (press?.pointerId !== e.pointerId) return;
    press = null;
    if (inside) displays?.tap(camera, { x: 2 * e.clientX / innerWidth - 1, y: 1 - 2 * e.clientY / innerHeight });
  });
  renderer.domElement.addEventListener('pointercancel', () => { press = null; });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!inside || !(e.buttons & 1)) return;
    if (press && Math.hypot(press.clientX - e.clientX, press.clientY - e.clientY) < 4) return;
    press = null;
    orbit.rotation.y = THREE.MathUtils.clamp(orbit.rotation.y - e.movementX * .004, -1.4, 1.4);
    orbit.rotation.x = THREE.MathUtils.clamp(orbit.rotation.x - e.movementY * .004, -1.24, 1.2);
  });
  renderer.domElement.addEventListener('wheel', (e) => {
    if (!inside) return;
    camera.fov = THREE.MathUtils.clamp(camera.fov + e.deltaY * .07, 22, 100);
    camera.updateProjectionMatrix();
  });
  const keys = Object.keys(views);
  const presets = $('presets');
  for (const key of keys) presets.add(new Option(views[key][0], key));
  presets.value = view;
  presets.onchange = () => { look(presets.value); presets.blur(); };
  function toggleHud() {
    status.hidden = footer.hidden = !hud;
    $('mechanics').hidden = !hud || lod;
    $('movement').hidden = !hud || !inspection || inspection.closing;
    for (const id of ['service', 'air', 'final', 'reset', 'pause']) $(id).hidden = lod;
    footer.querySelector('small').hidden = lod;
  }
  toggleHud();
  function bind(id, action, fn) {
    $(id).onclick = fn;
    if (action) input.on(action, fn);
  }
  bind('view', 'camera', () => look(keys[(keys.indexOf(view) + 1) % keys.length]));
  bind('pause', 'pause', () => {
    if (inspection) return;
    paused = !paused;
    resumeInputs();
  });
  bind('service', 'canopy', () => { if (!inspection && flight.onGround && flight.groundSpeed < .1) doors = !doors; });
  bind('reset', 'reset', () => reset());
  bind('air', null, () => reset('air'));
  bind('final', null, () => reset('final'));
  if (!lod) input.on('view', () => look(inside ? 'chase' : 'cockpit'));
  input.on('hud', () => { hud = !hud; toggleHud(); });
  if (!lod) input.on('speedbrakeRelease', () => {
    pendingStow = true;
    resumeInputs();
  });
  for (const action of ['gear', 'flapsUp', 'flapsDown', 'speedbrake', 'speedbrakeHold', 'reverser', 'autopilot', 'lights']) {
    input.on(action, () => { if (!paused && !lod && !inspection) flight.command(action); });
  }
  let last = performance.now(), nextHud = 0;
  function frame(now) {
    const dt = Math.min(Math.max(0, (now - last) / 1000), .1);
    last = now;
    if (inspection) {
      inspection.step(dt);
      if (inspection.done) endInspection();
    } else if (!paused && !lod) {
      if (flight.pendingThrottle != null) {
        input.setThrottle(flight.pendingThrottle);
        flight.pendingThrottle = null;
      }
      input.update(dt);
      if (flight.groundSpeed > .1 || input.state.throttle > .08) doors = false;
      flight.step(dt, input.state, world);
      updateRig(dt);
    }
    const p = flight.position;
    rig.object.position.copy(p);
    rig.object.quaternion.copy(flight.quaternion);
    sun.position.copy(p).add(direction);
    sun.target.position.copy(p);
    camera.position.copy(orbit.position).applyQuaternion(flight.quaternion).add(p);
    camera.position.y = Math.max(.16, camera.position.y);
    camera.quaternion.multiplyQuaternions(flight.quaternion, orbit.quaternion);
    if (hud && now >= nextHud) {
      nextHud = now + 90;
      const kt = (v) => Math.round(v / .514444);
      const info = [wasm ? 'WASM' : 'JS', kt(flight.ias) + ' kt', Math.round(flight.agl / .3048) + ' ft',
        'Gaz %' + Math.round(input.state.throttle * 100), 'Flap ' + flight.flapsLabel, 'Takım %' + Math.round(flight.gear * 100)];
      if (flight.onGround) info.push('VR ' + kt(flight.vSpeeds.vr) + ' kt');
      if (flight.autopilot.on) info.push('AP ' + flight.autopilot.mode);
      if (flight.crashed) info.push(flight.crashReason);
      status.textContent = 'A350-900 · ' + (lod ? 'Uzak model' : info.join(' · '));
      if (!inspection) {
        const label = flight.onGround ? 'Hareketli parçalar' : 'Takımı incele';
        if ($('mechanics').textContent !== label) $('mechanics').textContent = label;
      }
      $('mechanics').disabled = !inspection && !canInspect();
      if (inspection) {
        const mode = inspection.closing ? 'Önceki konuma dönüş' : flight.onGround ? 'Parça inceleme' : 'İniş takımı';
        status.textContent = mode + ' · Hareket %' + Math.round(inspection.travel * 100) + ' · Simülasyon durdu';
      }
      $('pause').textContent = paused ? 'P · Devam' : 'P · Duraklat';
      $('service').setAttribute('aria-pressed', String(doors));
    }
    if (inside && !paused) displays?.update(dt);
    renderer.render(scene, camera);
  }
  frame(last);
  window.__a350 = { rig, flight, renderer, look, input, camera };
  renderer.setAnimationLoop(frame);
}
start().catch((err) => {
  status.hidden = false;
  status.textContent = 'A350 yüklenemedi. Yerel model ve uçuş motoru dosyalarını denetleyin.';
  console.error(err);
});

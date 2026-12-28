// node tests/world-pilot-seat.test.mjs [--dom | --chrome]
import assert from 'node:assert/strict';
import * as T from 'three';
import { aircraft, def, loadDeck } from './world-a350-fixture.mjs';
import { createCameraRig } from '../src/ui/camera.js';
import { createAssetLoader, AssetLoadError } from '../src/core/assets.js';

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { rig, body, host, world } = await aircraft();
const camera = new T.PerspectiveCamera(48, 16/9, .5, 118000);
const cam = createCameraRig(camera, null, world);
cam.setAircraft(rig, def);
const eye = rig.eye.pilot.clone();
rig.object.position.set(0, 10668, 0);
rig.object.rotation.set(.07, -130 * Math.PI / 180, -.32, 'YXZ');
function frame(mode) {
  cam.setMode(mode);
  rig.setView(cam.view);
  cam.update(1/60, { gForce: 1, onGround: false, velocity: new T.Vector3() });
  camera.updateMatrixWorld();
}
frame('chase');
assert.ok(body.visible && !rig.cockpitReady);
frame('cockpit');
assert.ok(!body.visible && !rig.cockpitReady);
assert.ok(camera.near > 0 && camera.near < .1 && camera.far === 118000);
assert.ok(camera.fov > 60 && camera.fov <= 110);
const projection = camera.projectionMatrix.clone();
for (const bank of [-.32, .23]) {
  rig.object.rotation.z = bank;
  rig.object.position.y += 105;
  frame('cockpit');
  const seated = eye.clone().add(cam.cockpitEyeOffset);
  assert.ok(camera.position.distanceTo(rig.object.localToWorld(seated)) < 1e-8);
  assert.deepEqual(rig.eye.pilot, eye);
  const right = new T.Vector3(1, 0, 0).applyQuaternion(rig.object.quaternion);
  assert.ok(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).distanceTo(right) < 1e-8);
  const local = camera.getWorldDirection(new T.Vector3()).applyQuaternion(rig.object.quaternion.clone().invert());
  assert.ok(local.z < -.95 && local.y < 0);
  for (const [y,z] of [[1,-29.79],[.79,-29.72]]) {
    const p = rig.object.localToWorld(new T.Vector3(-.48,y,z)).project(camera);
    assert.ok(p.y > -1 && p.y < 0 && Math.abs(p.x) < 1, 'primary instruments in frame');
  }
  assert.ok(rig.object.localToWorld(new T.Vector3(-.57,1.45,-300)).project(camera).y < .6);
}
console.log('PASS  game camera, A350 pilot eye, bank, horizon and primary display framing');

// The actual asset loader shares requests and drops failed promises. Substitute
// just the transport/decoder, unlike the camera and the model attachment.
const loader = createAssetLoader(null, new T.LoadingManager());
const url = def.model.cockpitUrl;
const pending = Promise.withResolvers();
const reads = [];
globalThis.fetch = async u => {
  assert.match(String(u), /build\.json$/);
  return Response.json({});
};
loader.file.loadAsync = async path => {
  reads.push(path);
  if (reads.length === 1) throw new AssetLoadError(path, 404);
  if (reads.length === 2) throw new DOMException('cancel', 'AbortError');
  return pending.promise;
};
loader.gltf.parseAsync = async () => ({ scene: await loadDeck() });
const missing = loader.loadGLTF(url);
assert.equal(loader.loadGLTF(url), missing);
await assert.rejects(missing, /404/);
assert.equal(reads.length, 1);
frame('chase');
assert.ok(body.visible && !rig.cockpitReady);
await assert.rejects(loader.loadGLTF(url), { name: 'AbortError' });
const loading = loader.loadGLTF(url);
assert.equal(loader.loadGLTF(url), loading);
frame('cockpit');
frame('chase');
pending.resolve(new ArrayBuffer(0));
const { scene: deck } = await loading;
rig.attachCockpit(deck);
assert.equal(loader.loadGLTF(url), loading);
assert.deepEqual(reads, [url,url,url]);
assert.ok(rig.cockpitReady && !deck.visible && body.visible);
frame('cockpit');
assert.ok(camera.projectionMatrix.equals(projection));
assert.ok(deck.visible && !body.visible);
rig.attachCockpit(new T.Group());
assert.deepEqual(rig.object.children.filter(c => c === deck), [deck]);
rig.update(1/60, host.frame());
frame('chase');
assert.ok(!deck.visible && body.visible && camera.near >= .1 && camera.far === 118000);
loader.draco.dispose();
loader.ktx2.dispose();
console.log('PASS  lazy load, 404, cancellation, retry, late attachment and cockpit reuse');

if (process.argv.includes('--dom') || process.argv.includes('--chrome')) {
  const domOnly = process.argv.includes('--dom');
  const { withWorldPage } = await import('../tools/qa/world-page.mjs');
  const result = await withWorldPage(page => page.evaluate(async domOnly => {
    const T = await import('three');
    const { deckScene } = await import('/tests/world-deck-scene.mjs');
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(48,16/9,.5,118000);
    const renderer = domOnly ? null : new T.WebGLRenderer({ logarithmicDepthBuffer:true });
    renderer?.setSize(960,540);
    scene.add(new T.HemisphereLight());
    const { rig, deck, body, cached, hidden, panels, flight, world, frame, dispose } =
      await deckScene(renderer, scene, camera);
    renderer?.render(scene, camera);
    const inside = deck.visible && !body.visible;
    const ray = new T.Raycaster();
    function sightline(y) {
      ray.set(camera.position,new T.Vector3(0,y,-1).normalize().applyQuaternion(rig.object.quaternion));
      return ray.intersectObject(deck,true);
    }
    // The game uses the aircraft's own pilot eye. The lower sightline
    // reaches the coaming without a separate upward shift of the seat.
    const blocked = [.12,0,-.14].filter(y=>sightline(y).length);
    const [lower] = sightline(-.2);
    const panelBelow = lower?.object.name==='instrument_panel' && lower.distance>.6 && lower.distance<.75;
    const screen = rig.screens.screen_efis_capt, map = screen.material.map;
    const vertices = screen.geometry.attributes.position, clipped = [];
    for (const aspect of [16/9,390/620]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      for (let i = 0; i < vertices.count; i++) {
        const p = screen.localToWorld(new T.Vector3().fromBufferAttribute(vertices,i)).project(camera);
        if (Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z)) > 1) clipped.push([aspect,i]);
      }
    }
    const panel = panels.find(p => p.type === 'a350.capt');
    await document.fonts.ready;
    panel.update(0,flight,world,true,1000);
    const before = map.version, skips = panel.skips;
    panel.update(0,flight,world,true,1000);
    const unchanged = map.version === before && panel.skips===skips+1;
    flight.reset({x:0,z:0,altitude:2000,heading:1,speed:120},world);
    panel.update(.1,flight,world,true,1100);
    const changed = map.version > before;
    frame(false);
    const outside = !deck.visible && body.visible && camera.near >= .1;
    frame(true);
    let released = 0;
    for (const resource of [map,screen.geometry,screen.material])
      resource.addEventListener('dispose',()=>released++);
    dispose();
    const disposed = !rig.object.parent && camera.far === 118000;
    const error = renderer?.getContext().getError() ?? null;
    renderer?.dispose();
    renderer?.forceContextLoss();
    return { cached,hidden,inside,blocked,panelBelow,clipped,unchanged,changed,outside,released,disposed,error };
  },domOnly),{domOnly});
  assert.deepEqual(result, { cached:true,hidden:true,inside:true,blocked:[],panelBelow:true,clipped:[],
    unchanged:true,changed:true,outside:true,released:3,disposed:true,error:domOnly?null:0 });
  console.log('PASS  Chrome A350 GLBs, windshield, EFIS, texture updates, deck reuse and disposal');
}

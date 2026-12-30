// Browser-only counterpart of world-a350-fixture. Load the full GLBs with
// the game's decoders and use its camera and flight display factories.
import * as T from 'three';
import { createAssetLoader } from '../src/core/assets.js';
import { createCameraRig } from '../src/ui/camera.js';
import { loadAircraftDefinition } from '../src/aircraft/registry.js';
import { createDisplay } from '../src/avionics/index.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';

async function loadRig(renderer,scene,id) {
  const loader = createAssetLoader(renderer);
  const def = await loadAircraftDefinition(id);
  const body = (await loader.loadGLTF(def.model.url)).scene;
  const rig = def.createRig(body);
  scene.add(rig.object);
  function release() {
    scene.remove(rig.object);
    const assets = new Set();
    rig.object.traverse(o => {
      if (o.geometry) assets.add(o.geometry);
      for (const m of [o.material].flat()) if (m) assets.add(m);
    });
    for (const asset of assets) asset.dispose();
    loader.draco.dispose();
    loader.ktx2.dispose();
  }
  return {loader,def,body,rig,release};
}

export async function deckScene(renderer, scene, camera, id = 'a350') {
  const {loader,def,body,rig,release} = await loadRig(renderer,scene,id);
  const world = { runways:{airports:[]}, getGroundHeight:()=>0, isWater:()=>false, hitTest:()=>null };
  const flight = createFixedWingModel(def.spec);
  flight.reset({ x:0,z:0,altitude:10668,heading:Math.PI/2,speed:238 }, world);
  rig.object.position.copy(flight.position);
  rig.object.rotation.set(.04,-Math.PI/2,-.3,'YXZ');
  const cam = createCameraRig(camera,null,world);
  cam.setAircraft(rig, def);
  const frame = enabled => {
    cam.setMode(enabled ? 'cockpit' : 'chase');
    rig.setView(cam.view);
    cam.update(0,flight);
    rig.update(0,flight.getVisualState());
    camera.updateMatrixWorld();
    scene.updateMatrixWorld(true);
  };
  frame(true);
  const load = loader.loadGLTF(def.model.cockpitUrl);
  frame(false);
  const deck = (await load).scene;
  rig.attachCockpit(deck);
  const hidden = !deck.visible && body.visible;
  const cached = load === loader.loadGLTF(def.model.cockpitUrl);
  const panels = Object.entries(def.model.displays).map(([name, type]) => {
    const display = createDisplay(type,{ shared:false });
    display.update(0,flight,world,true);
    rig.screens[name].material = new T.MeshBasicMaterial({ map:display.texture, toneMapped:false });
    return display;
  });
  frame(true);
  function dispose() {
    for (const display of panels) display.dispose();
    release();
  }
  return { rig, body, deck, hidden, cached, frame, panels, flight, world, dispose };
}

// Same warmup and sampling window as the old runway check. The DOM run
// exercises the real exterior, wheels and camera without claiming GPU draws.
export async function runwayFrames({renderer,scene,camera,world,map,render}) {
  const {def,body,rig,release} = await loadRig(renderer,scene,'a320neo');
  const flight = createFixedWingModel(def.spec,{contacts:def.spec.contacts});
  const cam = createCameraRig(camera,null,world);
  const spawn = map.spawns.find(s=>!s.airborne && !s.gate);
  const input = { throttle:1, brake:1, pitch:0, roll:0, yaw:0 };
  const calls = [], times = [], target = new T.Vector3();
  const info = renderer.isWebGLRenderer && renderer.info;
  const autoReset = info && info.autoReset;
  try {
    flight.reset(spawn,world);
    cam.setAircraft(rig,def);
    cam.setMode('chase');
    rig.setView(cam.view);
    if (info) info.autoReset=false;
    let last = await new Promise(requestAnimationFrame);
    for (let i=0; i<48; i++) {
      const now = await new Promise(requestAnimationFrame);
      flight.step(1/60,input,world);
      rig.object.position.copy(flight.position);
      rig.object.quaternion.copy(flight.quaternion);
      const state = flight.getVisualState();
      rig.update(1/60,state);
      cam.update(1/60,flight);
      if (info) info.reset();
      render(1/60);
      if (i>=18) {
        target.copy(flight.position).project(camera);
        if (!body.visible || !target.toArray().every(n=>Math.abs(n)<=1))
          throw Error('A320 not in the chase view at '+spawn.id);
        if (!flight.onGround || flight.crashed || state.gearCompression.filter(v=>v>0).length!==3)
          throw Error('Lost runway contact at '+spawn.id);
        if (info) calls.push(info.render.calls);
        times.push(now-last);
      }
      last = now;
    }
    if (flight.groundSpeed>=.1 || flight.brakes<.9) throw Error('Brakes failed at '+spawn.id);
    return {spawn:spawn.id,calls,times};
  } finally {
    if (info) info.autoReset=autoReset;
    release();
  }
}

// Browser-only counterpart of world-a350-fixture. Load the full GLBs with
// the game's decoders and use its camera and flight display factories.
import * as T from 'three';
import { createAssetLoader } from '../src/core/assets.js';
import { createCameraRig } from '../src/ui/camera.js';
import { loadAircraftDefinition } from '../src/aircraft/registry.js';
import { createDisplay } from '../src/avionics/index.js';
import { createFixedWingModel } from '../src/flight/fixedwing.js';

export async function deckScene(renderer, scene, camera, id = 'a350') {
  const loader = createAssetLoader(renderer);
  const def = await loadAircraftDefinition(id);
  const body = (await loader.loadGLTF(def.model.url)).scene;
  const rig = def.createRig(body);
  scene.add(rig.object);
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
    scene.remove(rig.object);
    for (const display of panels) display.dispose();
    const assets = new Set();
    rig.object.traverse(o => {
      if (o.geometry) assets.add(o.geometry);
      for (const m of [o.material].flat()) if (m) assets.add(m);
    });
    for (const asset of assets) asset.dispose();
    loader.draco.dispose();
    loader.ktx2.dispose();
  }
  return { rig, body, deck, hidden, cached, frame, panels, flight, world, dispose };
}

// Isolate the game's actual composites on transparent black. A frozen draw
// reuses the last frame, so temporal jitter cannot impersonate camera motion.
import * as T from 'three';
import { createEnvironment } from '../src/world-sf/environment.js';
import { gameWeather } from './world-cloud-fixture.mjs';

export async function weatherPixels(width,height,{kind='parcali',preset='high',night=false,renderer}={}) {
  renderer ??= new T.WebGLRenderer({alpha:true,logarithmicDepthBuffer:true,preserveDrawingBuffer:true});
  renderer.setSize(width,height,false);
  renderer.setClearColor(0,0);
  const camera = new T.PerspectiveCamera(48,width/height,.5,118000);
  const atmosphere = new T.Scene(), scene = new T.Scene();
  const environment = await createEnvironment({renderer,scene:atmosphere,camera,map:{id:'world'},night});
  scene.fog = atmosphere.fog;
  const { clouds,state } = gameWeather({renderer,scene,camera,world:{environment}},{kind,preset});
  const deck = clouds.mesh, shafts = scene.getObjectByName('clouds-rain'), drops = clouds.near?.mesh;
  const gl = renderer.getContext();
  function frame() {
    camera.updateMatrixWorld();
    environment.update(0,camera);
    renderer.render(scene,camera);
  }
  function read({sky=true,rain=true,near=true}={}) {
    const visible = drops?.visible;
    deck.visible = sky;
    if (shafts) shafts.visible = rain && shafts.userData.on;
    if (drops) drops.visible = near && visible;
    try {
      clouds.stage.draw(scene,camera);
      const data = new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      return data;
    } finally {
      deck.visible = false;
      if (shafts) shafts.visible = false;
      if (drops) drops.visible = visible;
    }
  }
  function finish() {
    const before = renderer.info.memory.textures;
    state.quality.id = 'medium';
    frame();
    const released = before-renderer.info.memory.textures;
    const {calls} = renderer.info.render;
    clouds.near?.dispose();
    clouds.rain?.dispose();
    const error = gl.getError();
    renderer.dispose();
    renderer.forceContextLoss();
    return {error,released,calls};
  }
  return {state,clouds,renderer,scene,camera,frame,read,finish};
}

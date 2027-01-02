import { sceneCard,worldScene } from './world-scene-cpu.mjs';
import { gameWeather } from './world-cloud-fixture.mjs';

// Record render requests, not pictures. Only the renderer boundary is fake.
export async function cloudFlight({origin={lat:36.59,lon:29.12},night=false,before,...options}={}) {
  const renderer = sceneCard();
  const game = await worldScene({renderer,archive:false,width:640,height:360,fov:48,origin,night});
  const {scene,camera} = game;
  const trace = {passes:[],mipmaps:0,frames:0};
  const gl = renderer.getContext();
  gl.TEXTURE_3D = 0x806f;
  gl.generateMipmap = () => { trace.mipmaps++; };
  renderer.getContext = () => gl;
  renderer.info.autoReset = true;
  renderer.info.reset = () => { trace.passes = []; };
  renderer.state.bindTexture = () => {};
  renderer.state.unbindTexture = () => {};
  const set = renderer.setRenderTarget;
  renderer.setRenderTarget = (target,layer=0)=>{ trace.layer=layer; set(target); };
  renderer.setTransparentSort = sort=>{ trace.sort=sort; };
  renderer.render = root=>{
    if (root===scene) {
      trace.frames++;
      trace.visible = scene.children.filter(o=>o.visible);
      return;
    }
    const target = renderer.getRenderTarget();
    if (!target) return;
    const material = root.children[0]?.material;
    const name = material?.name;
    trace.passes.push({name,target,layer:trace.layer});
    if (name && name===trace.fail) throw Error('lost context');
  };
  // What the world would call with everything that comes in flight.
  game.world.beforeLinking = fn=>{ trace.dress = fn; };
  before?.(game);
  const {clouds,state} = gameWeather(game,options);
  function draw(y,dt=0) {
    camera.position.y = y;
    camera.updateMatrixWorld();
    game.render(dt);
  }
  return {...game,clouds,state,trace,draw};
}

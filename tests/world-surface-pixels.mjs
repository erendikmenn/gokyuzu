// Optional WebGL samples of the source SF material. Supply colours through
// the existing texture inputs and keep all shader code and lighting intact.
import * as T from 'three';
import { worldScene } from '../tools/qa/world-scene.mjs';

export async function surfacePixels() {
  const size = 256;
  const game = await worldScene({origin:{lat:36.33,lon:29.10},altitude:185,width:size,height:size});
  const { camera,scene,renderer,settle,floor } = game;
  camera.rotation.x = -Math.PI/2;
  await settle((s,ms)=>!s.warming && s.globalRelief && ms>500);
  const u = floor.surveyPages, gl = renderer.getContext();
  const created = [];
  function texture(rgb) {
    const t = new T.DataTexture(new Uint8Array([...rgb,255]),1,1);
    t.needsUpdate = true;
    created.push(t);
    return t;
  }
  for (const page of [...u.uPhotoPage.value,...u.uCoverSlots.value]) page.set(-1,-1,0,0);
  u.uLagoonBlend.value = 0;
  const overview = u.uEarth.value, detail = u.uDetailTex.value, depth = u.uDepthTex.value;
  const neutral = texture([128,128,128]);
  const color = (r,g,b)=>{ u.uEarth.value = texture([r,g,b]); };
  function read() {
    camera.updateMatrixWorld();
    renderer.render(scene,camera);
    const pixels = new Uint8Array(size*size*4);
    gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    return pixels;
  }
  function mean(p,c) {
    let sum = 0;
    for (let i=c;i<p.length;i+=4) sum += p[i];
    return 4*sum/p.length;
  }
  function diff(a,b) {
    let sum = 0;
    for (let i=0;i<a.length;i++) sum += Math.abs(a[i]-b[i]);
    return sum*4/(3*a.length);
  }
  function dispose() {
    u.uEarth.value = overview;
    u.uDetailTex.value = detail;
    u.uDepthTex.value = depth;
    for (const t of created) t.dispose();
    game.dispose();
  }
  return {u,gl,scene,camera,read,color,texture,mean,diff,detail,neutral,dispose};
}

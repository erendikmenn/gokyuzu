// Use the same fake network, clock and no-op card as the SF streaming tests.
import * as T from 'three';
import { card,net } from './small-world.mjs';
export { net,seconds } from './small-world.mjs';
export { sample } from './world-airfield-fixtures.mjs'; // also supplies the canvas stub

globalThis.irtifaStageGame = true;
globalThis.window = globalThis;
globalThis.localStorage = { getItem:()=>null };
globalThis.matchMedia = () => ({matches:false});
document.baseURI = location.href;
T.TextureLoader.prototype.load = () => new T.Texture();
for (const name of ['detail','waves']) net.files.set('assets/sf/terrain/'+name+'.png',new Uint8Array(8));

export const { worldScene,runwayViews,surveyFlight } = await import('../tools/qa/world-scene.mjs');
export function sceneCard() {
  const size = new T.Vector2();
  return Object.assign(card(),{
    setSize(w,h) { size.set(w,h); },
    getDrawingBufferSize(out) { return out.copy(size); },
    copyTextureToTexture() {}, dispose() {}, forceContextLoss() {},
  });
}

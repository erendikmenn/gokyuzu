// Assemble the same survey material that game-terrain attaches to the world.
// Exercise the native shader hooks on the CPU, without decoding any images.
import * as T from 'three';
import { createSurveyTerrain } from '../src/maps/world/survey-terrain.js';

export function materialFixture(t, {water='high',deviceClass='desktop',nightK=0}={}) {
  t.mock.method(T.TextureLoader.prototype,'load',()=>new T.Texture());
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:204}));
  const renderer = {capabilities:{maxTextureSize:1024},initTexture(){},copyTextureToTexture(){}};
  const ctx = { renderer,quality:{water,deviceClass},daylight:!nightK,nightK };
  const terrain = createSurveyTerrain(ctx,new T.Group(),{heightRenderer:renderer});
  t.after(()=>terrain.dispose());
  const { material } = terrain.mesh;
  const shader = {...T.ShaderLib.standard,uniforms:{}};
  material.onBeforeCompile(shader);
  return { material,shader,u:material.uniforms,terrain };
}

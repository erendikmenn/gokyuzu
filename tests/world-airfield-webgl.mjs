// node tests/world-airfield-webgl.mjs [--snapshot LTFM] [--capture] [--log-depth]
// STAGE_DIR selects local map ranges. The scene always uses the current sources.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { withWorldPage } from '../tools/qa/world-page.mjs';
import { archiveRoute } from '../tools/qa/world-archive.mjs';
import { createWorldAirports } from '../src/maps/world-airports/index.js';
import { searchAirports } from '../src/maps/world/catalog.js';
import { sample } from './world-airfield-fixtures.mjs';

const capture = process.argv.includes('--capture'), logDepth = process.argv.includes('--log-depth');
const index = process.argv.indexOf('--snapshot');
let field = sample('YSSY');
if (index >= 0) {
  const db = createWorldAirports({ baseURL:'.cache/world-airports',
    loadJSON:async path=>JSON.parse(await readFile(path,'utf8')) });
  [field] = await searchAirports(process.argv[index+1] || 'LTFM',db);
  assert.ok(field?.runways.length);
}
const result = await withWorldPage(page=>page.evaluate(async ({ field,logDepth,capture })=>{
  const T = await import('three');
  const { worldScene,runwayViews,surveyReady } = await import('/tools/qa/world-scene.mjs');
  const { runwayFrames } = await import('/tests/world-deck-scene.mjs');
  const game = await worldScene({
    field,width:1120,height:650,fov:39,altitude:300,logDepth,
  });
  const { scene,renderer,camera,world,map,floor,settle,dispose } = game;
  const [airport] = map.runways.airports, [strip] = airport.runways;
  const root = scene.getObjectByName(airport.icao+' '+strip.id);
  if (!root?.getObjectByName('runway-markings')) throw Error('Missing game runway '+strip.id);
  const local = (x,y,z) => root.localToWorld(new T.Vector3(x,y,z));
  camera.position.copy(local(0,300,300));
  camera.lookAt(local(0,0,-180));
  await settle(s=>s.loaded > 0 && surveyReady(s));
  const loaded = floor.stats.loaded;
  const shots = {}, calls = [], length = strip.length;
  const gl = renderer.getContext(), pixel = new Uint8Array(4);
  const centre = () => {
    gl.readPixels(560,325,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    return [...pixel];
  };
  const samples = [];
  // Hold the rest of the airport, apron, SF lighting and streamed terrain
  // constant and isolate just the verge, pavement and vector markings.
  const [verge,course] = root.children;
  for (const [name,x,y,z,tz] of runwayViews(length)) {
    camera.position.copy(local(x,y,z));
    camera.lookAt(local(0,0,tz));
    camera.updateMatrixWorld();
    world.update(0,camera);
    renderer.render(scene,camera);
    verge.visible = course.visible = false;
    renderer.render(scene,camera);
    const baseCalls = renderer.info.render.calls, before = centre();
    verge.visible = course.visible = true;
    renderer.render(scene,camera);
    calls.push(renderer.info.render.calls-baseCalls);
    samples.push([before,centre()]);
    if (capture) shots[name] = renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1];
  }
  // The reverse view can cross into a different survey cell.
  await settle(surveyReady);
  const frames = await runwayFrames(game);
  const output = { calls,samples,shots,loaded,frames,glError:gl.getError() };
  dispose();
  return output;
},{field,logDepth,capture}),{serve:archiveRoute()});
assert.equal(result.glError,0);
assert.deepEqual(result.calls,[3,3,3,3,3]);
assert.ok(result.samples.every(([a,b])=>a.some((value,i)=>value!==b[i])));
assert.ok(result.loaded>0);
const {spawn,calls,times} = result.frames;
assert.equal(calls.length,30);
times.sort((a,b)=>a-b);
console.log(spawn,'30 frames, draws min/mean/max',Math.min(...calls),
  (calls.reduce((a,b)=>a+b)/calls.length).toFixed(1),Math.max(...calls),'ms p50/p95',times[15],times[28]);
assert.ok(Math.min(...calls)>3 && Math.max(...calls)<280 && Math.min(...calls)<180);
if (capture) {
  await mkdir('.cache/tek51/airfield',{recursive:true});
  for (const [key,bytes] of Object.entries(result.shots))
    await writeFile('.cache/tek51/airfield/'+field.id+'-'+key+'.jpg',Buffer.from(bytes,'base64'));
}
console.log('PASS  Chrome WebGL',field.id,logDepth?'log':'linear','depth, 3 draws, 5 views, tiles',result.loaded);

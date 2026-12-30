// STAGE_DIR=.cache/world-stage node tests/world-scene-archive.mjs
// Exercise the inputs of the visual checks with hardware acceleration off.
// Chrome decodes the original images and runs the current tile worker.
// Only the last renderer boundary is a stand-in. No shader or pixel verdict.
import assert from 'node:assert/strict';
import { withWorldPage } from '../tools/qa/world-page.mjs';
import { archiveRoute } from '../tools/qa/world-archive.mjs';

const archive = archiveRoute();
let ranges = 0, workers = 0;
async function serve(path,route) {
  if (path.endsWith('.bin')) ranges++;
  if (path.endsWith('/map-worker.js')) workers++;
  return archive(path,route);
}

const result = await withWorldPage(page=>page.evaluate(async ()=>{
  const T = await import('three');
  const { loadWorldAssets } = await import('/src/maps/world/game-data.js');
  const { airportById } = await import('/src/maps/world/catalog.js');
  const { worldScene,runwayViews,surveyFlight,surveyReady } = await import('/tools/qa/world-scene.mjs');
  await loadWorldAssets(new URL('/js/dunya-2712-v1/',document.baseURI),new URLSearchParams('live=0'));

  // Like small-world's card, but keep the browser clock, image decoders,
  // fetch, workers and canvases intact. Count only decoded survey uploads.
  async function open(options) {
    let target = null, uploads = 0;
    const renderer = {
      coordinateSystem:T.WebGLCoordinateSystem,autoClear:true,xr:{enabled:false},
      shadowMap:{enabled:true,autoUpdate:true,render(){}},properties:{get:()=>({})},info:{programs:[]},
      domElement:{height:540,clientHeight:540},extensions:{has:()=>false,get:()=>null},
      capabilities:{getMaxAnisotropy:()=>8,maxTextureSize:16384},state:{buffers:{depth:{getReversed:()=>false}}},
      setSize(){},render(){},clear(){},compile(){},compileAsync:async o=>o,initTexture(){},
      getRenderTarget:()=>target,setRenderTarget(t){target=t;},getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
      getClearColor:c=>c.set(0),getClearAlpha:()=>1,setClearColor(){},getPixelRatio:()=>1,
      getContext:()=>({isContextLost:()=>false,getExtension:()=>null,getParameter:()=>0}),
      copyTextureToTexture(src,dest) {
        if (dest.isDataArrayTexture && src.image?.width===512 && src.image.height===512) uploads++;
      },
      dispose(){},forceContextLoss(){},
    };
    const game = await worldScene({...options,renderer,archive:false});
    const stats = game.floor.stats;
    const snapshot = ()=>({uploads,source:stats.terrainMaterial,loaded:stats.loaded,dem:stats.dem,
      fallback:stats.fallback,colour:stats.colourSource,page:stats.colourPage,
      image:stats.survey,cover:stats.cover,center:stats.center,slots:stats.resident,capacity:stats.imageryMiB});
    return {...game,snapshot};
  }

  const sites = {};
  for (const [name,lat,lon,altitude] of [
    ['lagoon',36.5468,29.119,1280],['aletsch',46.535,8.108,5080],['field',37.56,32.5,1900],
    ['sea',36.33,29.10,185],
  ]) {
    const game = await open({origin:{lat,lon},altitude});
    try {
      const {camera,settle,floor} = game, u = floor.surveyPages;
      if (name==='lagoon') { camera.position.z=1120; camera.lookAt(0,0,0); }
      if (name==='sea') camera.rotation.x = -Math.PI/2;
      const localDEM = ()=>u.uRelief.value.some(v=>v.x===209 && v.y===53 && v.z===1);
      await settle(s=>{
        if (!surveyReady(s) || !s.globalRelief || u.uDetailTex.value.image.width!==512) return false;
        if (name==='sea') return true;
        if (s.loaded<20) return false;
        if (name==='field') return s.cover && !s.coverRequests;
        return s.survey && u.uLagoonBlend.value===1 && (name!=='lagoon' || localDEM());
      });
      sites[name] = {...game.snapshot(),detail:u.uDetailTex.value.image.width,localDEM:localDEM()};
    } finally { game.dispose(); }
  }
  for (const id of ['YSSY','LTFM','KSFO']) {
    const game = await open({field:await airportById(id),altitude:300,width:1120,height:650,fov:39});
    try {
      const {camera,map,scene,render,settle} = game;
      const [airport] = map.runways.airports, [strip] = airport.runways;
      const root = scene.getObjectByName(airport.icao+' '+strip.id);
      const local = (x,y,z)=>root.localToWorld(new T.Vector3(x,y,z));
      camera.position.copy(local(0,300,300));
      camera.lookAt(local(0,0,-180));
      await settle(s=>s.loaded>=20 && surveyReady(s));
      const approach = game.snapshot();
      const ray = new T.Raycaster(), hits = [];
      for (const [,x,y,z,tz] of runwayViews(strip.length)) {
        camera.position.copy(local(x,y,z));
        camera.lookAt(local(0,0,tz));
        render();
        root.updateMatrixWorld(true);
        ray.setFromCamera({x:0,y:0},camera);
        const [hit] = ray.intersectObject(root.children[1],false);
        hits.push(hit?.point.distanceTo(local(0,0,tz))<.001);
      }
      await settle(surveyReady);
      sites[id] = {...game.snapshot(),approach,hits,markings:!!root.getObjectByName('runway-markings')};
      if (id==='LTFM') {
        const {runwayFrames} = await import('/tests/world-deck-scene.mjs');
        sites[id].frames = await runwayFrames(game);
      }
    } finally { game.dispose(); }
  }

  const game = await open({origin:{lat:36.53,lon:29.105},altitude:1250});
  try {
    const [from,to] = await Promise.all(['LTFM','KJFK'].map(airportById));
    const fly = surveyFlight(game,from,to,10668);
    fly(0);
    const {stats} = game.floor;
    await game.settle(s=>s.loaded && s.dem);
    const {center,crossings} = stats;
    for (let i=0; i<54; i++) {
      fly(16*.4);
      await new Promise(requestAnimationFrame);
    }
    await game.settle(surveyReady);
    sites.cruise = {...game.snapshot(),start:center,crossings:stats.crossings-crossings};
  } finally { game.dispose(); }
  return sites;
}),{serve,domOnly:true});

assert.ok(ranges>0 && workers>0);
for (const [id,site] of Object.entries(result)) {
  assert.equal(site.source,'sf-terrain');
  assert.ok((site.loaded || site.fallback) && site.dem && site.uploads>0,id);
  assert.ok(site.slots>0 && site.slots<=site.capacity && site.capacity<=40,id);
  console.log('PASS ',id,site.center,site.dem,site.colour,site.uploads,'decoded uploads');
}
for (const id of ['lagoon','aletsch','field','sea']) assert.equal(result[id].detail,512);
assert.equal(result.lagoon.image,'oludeniz');
assert.ok(result.lagoon.localDEM);
assert.equal(result.aletsch.image,'aletsch');
assert.equal(result.field.cover,true);
for (const id of ['YSSY','LTFM','KSFO']) {
  assert.ok(result[id].approach.loaded>=20);
  assert.ok(result[id].markings);
  assert.deepEqual(result[id].hits,[true,true,true,true,true]);
}
assert.notEqual(result.cruise.start,result.cruise.center);
assert.ok(result.cruise.crossings>0);
assert.equal(result.LTFM.frames.times.length,30);
assert.deepEqual(result.LTFM.frames.calls,[]);
console.log('PASS ',result.LTFM.frames.spawn,'30 A320 chase frames with all wheels down and brakes held');
console.log('PASS ',ranges,'ranges,',workers,'worker requests, 15 runway rays,',result.cruise.crossings,'cruise crossings');

// Browser fixtures always start the source game's environment and terrain.
// World coordinates, image requests and camera movement use the game APIs.
import * as T from 'three';
import { createSFWorld } from '../../src/world-sf/index.js';
import { loadWorldAssets } from '../../src/maps/world/game-data.js';
import { worldAnchor } from '../../src/maps/world/game-map.js';
import { createJourney } from '../../src/maps/world/journey.js';
import { freeGrid } from '../../src/maps/world/free-grid.js';

export async function worldScene({ origin, field, width=960, height=540, altitude=1000, fov=45,
  logDepth=true, night=false, powerPreference='default', renderer, archive=true }) {
  if (archive) await loadWorldAssets(new URL('/js/dunya-2712-v1/',document.baseURI),new URLSearchParams('live=0'));
  renderer ??= new T.WebGLRenderer({ preserveDrawingBuffer:true, logarithmicDepthBuffer:logDepth, powerPreference });
  renderer.setSize(width,height,false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(fov,width/height,.5,118000);
  const map = { id:'world', assets:'assets/sf/', ...(field ? worldAnchor(field) :
    { utm:freeGrid(origin), region:{ origin, originUTM:[0,0] }, fields:[], runways:{airports:[]} }) };
  const focus = { x:0, y:altitude, z:0 };
  camera.position.set(0,altitude,0);
  const world = await createSFWorld({ scene,renderer,camera,map,runways:map.runways,focus,night });
  const floor = world.terrain;
  world.setPlayable();
  function render(dt=0) {
    camera.updateMatrixWorld();
    world.update(dt,camera);
    renderer.render(scene,camera);
  }
  async function settle(ready,timeout=20000) {
    const start = performance.now();
    do {
      render(.05);
      await new Promise(requestAnimationFrame);
      if (ready(floor.stats,performance.now()-start)) return;
    } while (performance.now()-start < timeout);
    throw Error('World scene did not settle '+JSON.stringify(floor.stats));
  }
  function dispose() {
    floor.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { scene,renderer,camera,map,world,floor,render,settle,dispose };
}

export function runwayViews(length) {
  return [
    ['approach',0,56,275,-180], ['touchdown',-5,14,-246,-318],
    ['descent',-310,440,350,-380], ['apron',95,225,-length/2+158,-length/2],
    ['reverse',0,60,-length-285,180-length],
  ];
}

// The small archive can omit offshore cells. A parent is acceptable only
// for an absent centre, never when a present tile fails to decode.
export function surveyReady(s) {
  if (!s.center || !s.dem || s.pending || s.warming || !s.colourSource || s.colourSource==='overview') return false;
  if (s.loaded) return true;
  return s.fallback>0 && !['s2','v1'].some(dir=>globalThis.irtifaHasAsset(dir+'/'+s.center+'.webp'));
}

// Follow a geodesic with the host camera. The terrain stays in the
// flight's coordinates while the survey grid follows the eye.
export function surveyFlight({camera,map,render},start,end,altitude) {
  const flight = createJourney(start,end,altitude);
  return seconds => {
    flight.step(seconds);
    const {lon,lat,altitudeM,headingDeg} = flight.point;
    const [x,n] = map.utm.fwd(lon,lat);
    camera.position.set(x,altitudeM,-n);
    camera.rotation.set(-.42,-headingDeg*Math.PI/180,0,'YXZ');
    render(seconds);
    return flight.point;
  };
}

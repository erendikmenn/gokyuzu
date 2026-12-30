// Project the coordinates actually used by this run. The selected airport
// centres may come from a native map instead of the public airport index.
import { routeProjection } from '../../src/maps/world/game-route.js';

export function tagPair(report) {
  const [a,b] = report.anchors || [];
  if (![a,b].every(p => Number.isFinite(p?.lon) && Number.isFinite(p?.lat))) {
    throw Error('Expected two measured route anchors');
  }
  const route = routeProjection(a,b);
  const tag = p => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const {lon,lat} = route.inv(p.x,-p.z);
    p.lon = +lon.toFixed(7);
    p.lat = +lat.toFixed(7);
  };
  for (const p of report.metrics.samples) tag(p);
  for (const p of report.metrics.stalls || []) tag(p);
  // A 16× aircraft can travel hundreds of metres during a screenshot.
  // Preserve both bounds instead of assigning the nearest 1 Hz sample.
  for (const image of report.screenshots) {
    tag(image.before);
    tag(image.after);
  }
}

// Only when a still is requested. Read the last rendered camera matrix,
// not the aircraft heading: the chase rig can lag, bank or look sideways.
// Keep the raw page tags as [slot, x, y, blend, source kind]. The actual
// visible layers depend on the fragment, so do not infer a single texture.
export function capturePose(scope=window) {
  const s=scope.__game, f=s?.view, p=f?.position;
  const wall=performance.now();
  if (!p || !s.readyAt) return {wall};
  const offset=s.world?.runways?.headingOffset?.(p.x,p.z) || 0;
  const deg=180/Math.PI;
  const heading=h=>(h+offset+360)%360;
  const terrain=s.world?.terrain, stats=terrain?.stats;
  const pose={t:f.simTime,x:p.x,z:p.z,altitude:f.altitude,
    trueHeading:heading(f.heading),rate:s.longHaul?.cruise?.clock?.rate};
  const m=s.camera?.matrixWorld?.elements;
  if(m && m.length===16) {
    const yaw=Math.atan2(-m[8],m[10])*deg;
    pose.camera={mode:s.cameraRig?.mode,fov:s.camera.fov,aspect:s.camera.aspect,
      trueHeading:Math.hypot(m[8],m[10])<1e-6?null:heading(yaw),
      pitch:Math.asin(Math.max(-1,Math.min(1,-m[9])))*deg,
      roll:Math.atan2(m[1],m[5])*deg,matrix:Array.from(m)};
  }
  if(stats) {
    const images=[];
    const tags=terrain.surveyPages?.uPhotoPage?.value;
    tags?.forEach(({x,y,z,w},slot)=>{if(x>=0 && z>0)images.push([slot,x,y,z,w]);});
    pose.surface={source:stats.colourSource,page:stats.colourPage,dem:stats.dem,
      heightSource:stats.heightSource,region:stats.region,images};
  }
  return {wall,pose};
}

// Optional route stills spread over the whole flight. A shortcut may cross
// several thresholds at once. Capture the current view just once in that case.
export function airborneShots(count) {
  if (!Number.isInteger(count) || count < 0 || count > 200) throw Error('QA_AIRFRAMES must be an integer from 0 to 200');
  let initial = 0, highest = 0;
  return remaining => {
    if (!count || !Number.isFinite(remaining) || remaining <= 0) return;
    initial ||= remaining;
    const slot = Math.min(count, Math.floor((initial - remaining) * (count + 1) / initial));
    if (slot <= highest) return;
    highest = slot;
    return 'air' + String(slot).padStart(3,'0');
  };
}

// Browser callback. Read only JS-side counters. A new program can show
// up in the callback *before* a late animation timestamp, depending on
// render order. Record both net deltas, never infer a compile from them.
export function installFrameContext(scope=window) {
  const game=scope.__game;
  const programs=()=>game.renderer?.info?.programs?.length ?? null;
  const round=v=>Number.isFinite(v) ? Math.round(v*100)/100 : null;
  let previous=programs(), before=previous;
  scope.__pairFrame=slow=>{
    const current=programs(), last=previous, prior=before;
    before=previous;
    previous=current;
    if (!slow) return;
    const f=game.view, p=f.position, terrain=game.world.terrain;
    const stats=terrain.stats;
    let field=null,gate=null,fieldM=Infinity,gateM=Infinity;
    for (const a of terrain.fields || []) {
      const d=Math.hypot(p.x-a.x,p.z-a.z);
      if (d<fieldM) { fieldM=d; field=a; }
      if (!a.gate) continue;
      const g=Math.hypot(p.x-a.gate.x,p.z-a.gate.z);
      if (g<gateM) { gateM=g; gate=a; }
    }
    const id=a=>a?.gate?.icao ?? a?.icao ?? a?.id ?? null;
    const delta=(a,b)=>a===null || b===null ? null : a-b;
    return {
      x:round(p.x),z:round(p.z),agl:round(f.agl),altitude:round(f.altitude),
      ap:f.autopilot?.mode ?? null, ground:f.onGround,
      programs:current, programDelta:delta(current,last), previousProgramDelta:delta(last,prior),
      nearestField:id(field), fieldDistanceM:round(fieldM),
      nearestGateField:id(gate), gate:gate?.gate.id ?? gate?.gate.ref ?? null, gateDistanceM:round(gateM),
      gateSlantM:round(Math.hypot(gateM,p.y-gate?.elevation)),
      colourSource:stats.colourSource ?? null, heightSource:stats.heightSource ?? null,
      regionLoading:stats.regionLoading ?? null, regionBlend:round(stats.regionBlend),
    };
  };
}

// Join by the actual wall-clock intervals; an overlap is not attribution.
// Keep the original LoAF index so script timing remains inspectable once.
export function correlateFrames(report) {
  const {stalls,longFrames=[]}=report.metrics;
  for (const gap of stalls) {
    gap.captures=report.screenshots.filter(c=>c.start<gap.end && c.end>gap.start).map(c=>c.label);
    gap.longFrames=[];
    for (const [index,f] of longFrames.entries()) {
      const durationMs=Math.min(f.start+f.duration,gap.end)-Math.max(f.start,gap.start);
      if (durationMs>0) gap.longFrames.push({index,durationMs:f.duration,overlapMs:+durationMs.toFixed(2)});
    }
  }
}

import * as THREE from 'three';
import { buildLights, updateLights } from '../../world-sf/airports_lights.js';
import { buildStructures } from '../../world-sf/airports_ground.js';
import { endGlideslopeDeg } from '../../flight/fixedwing-autopilot.js';
import { isPavedSurface } from '../world-airports/runways.js';

// Type numbers and photometry come from airports_lights.js. Positions are
// relative to the field, headings in the projected chart (also at arrival).
const EDGE = 0, AMBER = 1, WHITE = 2, RED = 3, TOUCH = 4, THRESHOLD = 5;
const END = 6, APPROACH = 7, PAPI = 10, DIRECTIONAL = 21;

function nearTaxi({x,z}, paths) {
  for (const path of paths) for (let i = 1; i < path.length; i++) {
    const a = path[i-1], b = path[i], u = b.x-a.x, v = b.z-a.z;
    const t = THREE.MathUtils.clamp(((x-a.x)*u+(z-a.z)*v)/(u*u+v*v || 1),0,1);
    if ((x-a.x-u*t)**2 + (z-a.z-v*t)**2 < 17**2) return true;
  }
  return false;
}

export function runwayLights(strip, frames, field, night, paths, compact) {
  const {x,z,icao,radius,gate} = field;
  const pos = [], types = [], headings = [], params = [], papi = [];
  const budget = compact ? 2400 : 5200;
  const paved = frames.filter(f => !f.soft && f.lit !== false);
  if (!paved.length) return;
  const sparse = compact || paved.reduce((n,f) => n+f.length,0) > 18000;
  const share = Math.floor(budget/paved.length);
  for (const [index,frame] of paved.entries()) {
    const limit = (index+1)*share;
    const {width,length,ends} = frame, half = width/2;
    const precision = length >= 1800 && width >= 29 && isPavedSurface(frame.surface);
    const heading = frame.heading*180/Math.PI+360;
    const forward = heading%360, back = (heading+180)%360;
    const dominant = paved.slice(0,index);
    const blocked = p => dominant.some(f => f.contains(p.x,p.z,1));
    function lamp(p, h, kind, dir = -1, param = 0) {
      if (blocked(p) || types.length >= limit) return;
      pos.push(p.x-x, p.z-z, h);
      types.push(kind);
      headings.push(dir);
      params.push(param);
    }
    // Preserve threshold and slope guidance before spending the remaining
    // per-runway budget on dense inset lights.
    for (const [end,e] of ends.entries()) {
      const dir = end ? forward : back, reverse = end ? back : forward;
      const at = (u,s) => end ? frame.at(-u,length-s) : frame.at(u,s);
      const n = THREE.MathUtils.clamp(Math.floor(width/3),4,share < 180 ? 8 : 22);
      for (let i=0; i<=n; i++) {
        const p = at((i/n-.5)*(width-2),.3);
        lamp(p,.10,THRESHOLD,dir);
        lamp(p,.10,END,reverse);
      }
      for (let s=30; s<=270; s+=30) {
        const count = share < 400 ? (s === 150 ? 2 : 0) : (s === 150 ? 5 : 1);
        for (let j=-count; j<=count; j++) {
          const p = at(2.1*j,-s);
          if (!frames.some(f=>f!==frame && f.contains(p.x,p.z,3))) lamp(p,.32,APPROACH,dir);
        }
      }
      if (!precision) continue;
      // Simulator aid, not an AIP facility record. Put the optical origin
      // on the flight model's slope to the 300 m aim point, 0.9 m AGL.
      const slope = endGlideslopeDeg(e) ?? 3;
      const station = 300 - .9/Math.tan(slope*Math.PI/180);
      const angles = [.5,.17,-.17,-.5];
      for (const side of [-1,1]) {
        const row = angles.map((_,j)=>at(side*(half+15+9*j),station));
        if (row.some(p=>frames.some(f=>f!==frame && f.contains(p.x,p.z,5)) ||
          (gate && (p.x-gate.x)**2+(p.z-gate.z)**2 < 140**2) || (paths && nearTaxi(p,paths)))) continue;
        for (const [j,p] of row.entries()) {
          lamp(p,.9,PAPI,dir,slope+angles[j]);
          // A streaming tile can still reveal a taxi lane. Do not put
          // physical housings on unsurveyed ground.
          if (paths) papi.push([p.x-x,p.z-z,dir]);
        }
        break;
      }
    }
    const n = Math.max(2, Math.min(Math.ceil(length/(share < 400 ? 90 : 60)),
      1 + Math.floor((limit-types.length)/3)));
    const amber = Math.min(length/3,610);
    for (let i=1; i<n; i++) for (const side of [-1,1]) {
      const s = length*i/n, p = frame.at(side*(half+1),s);
      if (Math.min(s,length-s) >= amber) lamp(p,.34,EDGE);
      else {
        lamp(p,.34,s<amber ? AMBER : DIRECTIONAL,forward);
        lamp(p,.34,s<amber ? DIRECTIONAL : AMBER,back);
      }
    }
    if (!precision || width < 44) continue;
    const ideal = sparse ? 30.48 : 15.24;
    const count = Math.min(Math.floor(length/ideal), 1 + Math.floor((limit-types.length)/2));
    if (count < length/61) continue;
    const step = length/count;
    for (let i=1; i<count; i++) {
      const s = i*step, p = frame.at(.6,s);
      const color = rem => rem < 305 || (rem < 914 && i%2) ? RED : WHITE;
      lamp(p,.05,color(length-s),back);
      lamp(p,.05,color(s),forward);
    }
    if (sparse) continue;
    for (let k=1; k<=30 && k*30.48 < length/2 && types.length+12 <= limit; k++) {
      for (const side of [-1,1]) for (let j=0; j<3; j++) {
        const u = side*(10.97+j*1.52);
        lamp(frame.at(u,k*30.48),.05,TOUCH,back);
        lamp(frame.at(u,length-k*30.48),.05,TOUCH,forward);
      }
    }
  }
  const arrays = { 'lights.pos':pos, 'lights.type':types, 'lights.hdg':headings,
    'lights.param':params, 'lights.mode':new Uint8Array(types.length) };
  const meta = {icao,origin:[0,0],radius,papi};
  const ctx = {terrain:{getHeight:()=>0}, nightK:night};
  const lights = buildLights(meta,arrays,ctx);
  // The chart-aligned parent cancels the first strip rotation. All of
  // the airport's directional lenses share one draw and the SF shader.
  const root = new THREE.Group();
  root.position.set(frames[0].across(x,z),0,-frames[0].along(x,z));
  root.rotation.y = frames[0].heading;
  strip.add(root);
  root.add(lights);
  const units = papi.length && buildStructures(meta,{},ctx);
  if (units) root.add(units);
  const meshes = [lights], state = {day:1-night};
  lights.userData.elevation = field.elevation;
  lights.material.uniforms.uFarFade.value = 16000;
  // Obtain the actual viewport and projection only on a visible draw.
  // No renderer dependency at construction, including worker-side tests.
  lights.onBeforeRender = (renderer,scene,camera) => {
    state.time = performance.now()*.001;
    state.renderer = renderer;
    state.camera = camera;
    updateLights(meshes,state);
  };
  return d => {
    lights.visible = d < 16000;
    if (units) units.visible = d < 2400;
  };
}

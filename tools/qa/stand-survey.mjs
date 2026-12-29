// Offline candidate filter, not a taxi or landing certification.
// node tools/qa/stand-survey.mjs --map=cache/compact17/map.json --aircraft=a350 KLAX '["156",33.9394545,-118.4103558,83.35]'
// --candidates=FILE accepts an array of nose-wheel [ref,lat,lon,true heading] tuples.
// Distances in metres. Raw z14 apron and concourse rings are checked before
// the renderer clips the service box or draws the supplementary stand pavement.
import {readFileSync} from 'node:fs';
import {standSource,standPosition} from './stand-source.mjs';
import {parseArgs} from 'node:util';
import {projectTaxiChart} from '../../src/maps/world/taxi-chart.js';
import {freeGrid} from '../../src/maps/world/free-grid.js';
import {airportRecord} from '../../src/maps/world/game-map.js';
import {coverPlan} from '../../src/maps/world/cover.js';
import {inside,protectedAreas} from '../../src/maps/world/world-airfield-clearance.js';
import {worldGate} from '../../src/maps/world/game-gate.js';
import {gatePositions} from '../../data/world/airfield-gates.js';
import {atStand} from '../../src/ground/stands.js';
import {taxiStrips} from '../../src/ground/runways.js';
import {worldApron} from '../../src/ground/world-apron.js';
import {towOptions} from '../../src/ground/tow-path.js';
import {clearTowPath} from '../../src/ground/guidance.js';
import {planTaxi} from '../../src/ground/departure-path.js';
import {departureHold} from '../../src/ground/hold-position.js';
import jet from '../../src/aircraft/a350/spec.js';
import neo from '../../src/aircraft/a320neo/spec.js';
import boeing from '../../src/aircraft/b737/spec.js';

const str={type:'string'},flag={type:'boolean'};
const {values:opt,positionals:[code,input]}=parseArgs({allowPositionals:true,options:{
  map:str,files:str,dir:str,aircraft:str,candidates:str,contact:flag,runway:flag,strict:flag,
}});
const model=(opt.aircraft||'a350').toLowerCase(), spec=({a350:jet,a320neo:neo,b737:boeing})[model];
if (!code || !opt.map || !spec?.contacts) throw Error('Specify a catalogue code, --map and --aircraft=a350|a320neo|b737');
const parsed=JSON.parse(opt.candidates ? readFileSync(opt.candidates,'utf8') : input);
const rows=Array.isArray(parsed?.[0]) ? parsed : [parsed];
const source=await standSource(opt), record=await source.record(code);
const grid=freeGrid(record), {airport}=airportRecord(record,grid);
const id=airport.icao, strips=taxiStrips(airport);
const rad=Math.PI/180,N=16384;
const round=x=>Number.isFinite(x) ? +x.toFixed(2) : null;
const nose=-spec.contacts.find(c=>c.kind==='nose').position.z;
const wheels=spec.contacts.filter(c=>c.kind==='nose'||c.kind==='main');
const slots=new Map();
function segments(ring,closed=false) {
  const pairs=[];
  for(let i=closed?0:1;i<ring.length;i++) {
    const a=ring.at(i-1), b=ring[i],u=b.x-a.x,v=b.y-a.y,n=u*u+v*v;
    if(n>1e-8)pairs.push({a,b,u,v,n});
  }
  return pairs;
}
function pointDistance(p,edges) {
  let best=Infinity;
  for(const {a,u,v,n} of edges) {
    const x=p.x-a.x,y=p.z-a.y,k=Math.min(1,Math.max(0,(x*u+y*v)/n));
    best=Math.min(best,(x-u*k)**2+(y-v*k)**2);
  }
  return Math.sqrt(best);
}
function contains(rings,p) {
  return inside(p.x,p.z,rings[0]) && !rings.slice(1).some(r=>inside(p.x,p.z,r));
}
function surface(tile) {
  if(slots.has(tile.key))return slots.get(tile.key);
  const plan=source.planAt(tile.x,tile.y);
  const walls=[],aprons=[],edges=[];
  function project(path){
    const out=[];
    for(let i=0;i<path.length;i+=2) {
      const lon=(tile.x+path[i]/4096)*360/N-180;
      const lat=Math.atan(Math.sinh(Math.PI*(1-(tile.y+path[i+1]/4096)*2/N)))/rad;
      const [x,n]=grid.fwd(lon,lat);
      out.push({x,y:-n});
    }
    return out;
  }
  for(const [i,[height,...shape]] of (plan?.buildings||[]).entries()){
    const rings=shape.map(project);
    walls.push({height,rings,edges:rings.flatMap(r=>segments(r,true)),
      shed:!!plan.ribbed?.includes(i),span:!!plan.spans?.[i]});
  }
  for(const pad of plan?.apron||[])aprons.push(pad.map(project));
  for(const line of plan?.taxi||[]){
    const ring=project(line);
    edges.push(...segments(ring));
  }
  const value={present:source.hasTile(tile.key),walls,aprons,edges};
  slots.set(tile.key,value);
  return value;
}
function distanceToWall(p,w) {
  return contains(w.rings,p)?0:pointDistance(p,w.edges);
}
function rawStand(ref,lat,lon,h) {
  const prev=gatePositions[id];
  try {
    gatePositions[id]=standPosition([ref,lat,lon,h]);
    return worldGate(airport,grid);
  } finally {
    if(prev)gatePositions[id]=prev;
    else delete gatePositions[id];
  }
}

// The four attachment probes mirror gate-bridge.js. Never use a clipped
// edge, a plain service shed or a guessed building to qualify a contact.
function bridgeProbe(origin,gate,walls) {
  const {tunnel,service,joint}=protectedAreas(0,0,[],gate);
  const possible=walls.filter(w=>tunnel.overlaps(w.rings[0]));
  const blocked=possible.some(w=>w.shed || w.span ||
    (service.overlaps(w.rings[0]) && joint.overlaps(w.rings[0])));
  const s=Math.sin(gate.heading),c=Math.cos(gate.heading);
  function ray(side,height) {
    const p=atStand(origin,31,side);
    let wall=null,d=Infinity;
    for(const w of possible) {
      if(w.height<height)continue;
      for(const {a,u,v} of w.edges) {
        const det=c*u+s*v;
        if(Math.abs(det)<1e-9)continue;
        const t=((p.x-a.x)*c+(p.z-a.y)*s)/det;
        if(t<0||t>1)continue;
        const range=(a.x+t*u-p.x)*s-(a.y+t*v-p.z)*c;
        if(range>=0&&range<d){d=range;wall=w;}
      }
    }
    return {d,wall};
  }
  const rays=[-18.4,-15.6].flatMap(x=>[ray(x,3.95),ray(x,6.5)]);
  const hits=rays.map(r=>r.d),near=Math.min(...hits),far=Math.max(...hits);
  const valid=!blocked && rays.every(r=>r.wall && r.wall===rays[0].wall) &&
    near>=9 && far<=58 && far-near<=2.8;
  return {valid,blocked,raysM:hits.map(round)};
}

function screen([ref,lat,lon,heading]) {
  const mapped=rawStand(ref,lat,lon,heading);
  if(!mapped?.mapped)return {reject:['runway-or-range']};
  const origin={x:mapped.x,z:mapped.z,h:mapped.headingDeg};
  const start={...atStand(origin,nose),h:origin.h,nose};
  const tiles=coverPlan({lat,lon},9).map(surface);
  const nearby=tiles.flatMap(t=>t.walls).filter(w=>distanceToWall(origin,w)<380);
  const aprons=tiles.flatMap(t=>t.aprons).filter(r=>contains(r,origin)||pointDistance(origin,segments(r[0],true))<=530);
  const data=source.chart(id,lon,lat);
  const lines=data?projectTaxiChart(data,mapped,grid):[];
  const edges=tiles.flatMap(t=>t.edges).filter(({a,b})=>Math.max(a.x,b.x)>origin.x-550 &&
    Math.min(a.x,b.x)<origin.x+550 && Math.max(a.y,b.y)>origin.z-550 && Math.min(a.y,b.y)<origin.z+550);
  const onApron=p=>aprons.some(r=>contains(r,p));
  const paved=p=>onApron(p)||pointDistance(p,edges)<=13;
  const collisionWalls=nearby.filter(w=>!w.span);
  function wallGap(p,height=0) {
    let gap=Infinity;
    for(const w of collisionWalls)if(w.height>=height)gap=Math.min(gap,distanceToWall(p,w));
    return gap;
  }
  let wingGap=Infinity,bodyGap=Infinity;
  for(let i=-24;i<=24;i++) {
    const x=i*spec.span/48;
    wingGap=Math.min(wingGap,wallGap(atStand(origin,-.43*Math.abs(x),x),4.2));
    bodyGap=Math.min(bodyGap,wallGap(atStand(origin,i*spec.length/48),3.5));
  }
  const probe=bridgeProbe(origin,mapped,nearby);
  const apronWheels=wheels.filter(({position:p})=>onApron(atStand(origin,-p.z,p.x))).length;
  const reject=[];
  if(!tiles[0]?.present)reject.push('missing-stand-tile');
  if(!onApron(origin)||apronWheels!==wheels.length)reject.push('apron');
  if(wingGap<2.7)reject.push('wing');
  if(bodyGap<spec.fuselageRadius+.7)reject.push('body');
  if(opt.contact && !probe.valid)reject.push('bridge');
  const gate={...mapped,chartPaths:()=>lines};
  const apt=worldApron({gate,x:0,z:0,radius:8000,needsTiles:true},airport,null,spec);
  const paths=apt.taxiPaths();
  const options=towOptions(start,spec,paths);
  const world={isWater:()=>false,getGroundHeight:()=>0,hitTest:(x,h,z,r)=>wallGap({x,z},h)<r};
  // First require the actual World wheel and swept-body checks. Then
  // distinguish ground under the supplementary stand pad from apron
  // polygons present in the source, without counting the pad twice.
  const clear=options.find(path=>clearTowPath(apt,world,spec,path));
  const raw=clear && clearTowPath({...apt,gate:{paved}},world,spec,clear);
  const surfaceSamples=clear?.points.flatMap(p=>wheels.map(({position:q})=>atStand(p,-nose-q.z,q.x)))||[];
  const uncovered=surfaceSamples.filter(p=>!paved(p));
  const maxGapM=uncovered.reduce((m,p)=>Math.max(m,
    Math.min(pointDistance(p,edges)-13,...aprons.flatMap(poly=>poly.map(ring=>pointDistance(p,segments(ring,true)))))),0);
  if(!lines.length)reject.push('no-taxi-lines');
  else if(!options.length)reject.push('no-tow-link');
  else if(!clear)reject.push('blocked-tow');
  else if(opt.strict && !raw)reject.push('survey-gap');
  let departure;
  if(opt.runway && clear) {
    const plan=planTaxi(paths,clear.exit,strips,spec,undefined,r=>departureHold(r,apt,spec));
    departure=plan?.end.ident || null;
    if(!departure)reject.push('no-runway-link');
  }
  return {reject,tiles:tiles.filter(t=>t.present).length,wallCount:nearby.length,
    wingGapM:round(wingGap),bodyGapM:round(bodyGap),bridge:probe,
    apronRings:aprons.length,apronWheels,wheels:wheels.length,taxiLines:lines.length,
    nearestTaxiM:round(pointDistance(start,edges)),towOptions:options.length,
    towM:round(clear?.length),towHeading:round(clear?.exit.h),surveyOnly:!!raw,
    towSamples:surfaceSamples.length,padSamples:uncovered.length,maxGapM:round(maxGapM),departure};
}

for(const candidate of rows) {
  let verdict;
  try {verdict=screen(candidate);}
  catch(e) {verdict={reject:['data-error'],error:e.message};}
  console.log(JSON.stringify({code,aircraft:model,candidate,pass:!verdict.reject.length,...verdict}));
}

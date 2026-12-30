// Cape Town, Media24. Plans © OpenStreetMap contributors, ODbL 1.0
// https://www.openstreetmap.org/way/422867913 and /way/423827444.
// The grouped tile omits the building's identity and exterior finish.
// https://visi.co.za/new-look-naspers-building/ documents the aluminium
// veil and 16 × 14 m display. Bays and bands estimated from the exterior
// https://commons.wikimedia.org/wiki/File:Naspers_Centre,_Cape_Town_(P1050752).jpg
// Uses the original SF atlas, with no photograph, signage or extra mesh.
import { named as M } from './city-styles.js';

// Each row is the start of an edge in the surveyed z14 plan. Positive
// numbers count glazed bays, 0 is a party wall, -1 a return, -2 the veil.
const media24=new Map([
  [648546847,{height:88,levels:24,edges:[
    [2933,2474,0],[2924,2484,0],[2947,2504,0],[2956,2494,4],
    [2994,2527,-1],[2969,2555,11],[2864,2463,-2],[2888,2435,5]
  ]}],
  [516718467,{height:92,levels:25,edges:[
    [2933,2474,-1],[2953,2450,-1],[2976,2471,-1],[2947,2504,0],[2924,2484,0]
  ]}]
]);

export function surveyFronts(x,y,extent) {
  return x===9030&&y===9834&&extent===4096?media24:null;
}

export function surveyPlan(records,b,spare,finish) {
  const record=records.get(b.key);
  if(!record||b.inferred||b.base||record.height!==b.height||b.rings.length!==1)return;
  if(finish?.material||finish?.painted)return;
  const edges=record.edges,ring=b.rings[0];
  if(edges.length!==b.corners||ring.length!==edges.length+1)return;
  // Check all vertices, not just a bounding box or a shared feature ID.
  // If a survey changes, defer to its ordinary per-footprint programme.
  let courses=0,piers=0;
  for(let i=0;i<edges.length;i++) {
    const [x,y,bays]=edges[i];
    if(x!==ring[i].x||y!==ring[i].y)return;
    courses+=bays>0?3:bays===-2?7:bays===-1?3:0;
    if(bays>0)piers+=2*(bays-1);
  }
  return {edges,storey:(b.height-1.55)/record.levels,bands:spare>=4*courses,piers:spare>=4*(courses+piers)};
}

const white=[255,255,255],metal=[222,227,231],glass=[216,238,246],display=[62,72,83];
export function surveyWall(plan,panel,i,x,z,X,Z,nx,nz,length,bottom,top) {
  const bays=plan.edges[i][2],dx=(X-x)/length,dz=(Z-z)/length;
  function face(a,b,cell,paint,l=0,r=length,start=0) {
    const w=r-l,opaque=cell===M.blank_stucco;
    const u=opaque?w/cell.width:Math.max(1,Math.round(w/cell.width));
    // Tall, closed service risers have only a few expansion joints.
    // Window rows on the neighbouring glazed bays keep the floor pitch.
    const rows=cell===M.industrial_metal?.125:.5;
    const hi=opaque?b/cell.height:Math.round(b/plan.storey)*rows;
    const lo=opaque?a/cell.height:a<0?a/cell.height:Math.round(a/plan.storey)*rows;
    panel(x+l*dx,z+l*dz,x+r*dx,z+r*dz,nx,nz,a,b,start,start+u,lo,hi,cell,paint,paint);
  }
  if(!plan.bands||!bays) {
    face(bottom,top,bays>0?M.glass_blue:bays?M.industrial_metal:M.blank_stucco,bays>0?glass:bays===-2?white:metal);
    return;
  }
  const band=top-6.2,cap=top-1.55;
  // A common glazed ground course is continuous around corners.
  face(bottom,7.5,M.glass_blue,metal);
  if(bays>0) {
    if(!plan.piers)face(7.5,band,M.piers_light,white);
    else {
      const pitch=length/bays;
      for(let j=0;j<bays;j++) {
        const left=j*pitch,right=(j+1)*pitch;
        if(j)face(7.5,band,M.blank_stucco,white,left-.45,left+.45);
        // Integer atlas repeats preserve the daytime glass while the
        // night window hash sees a different column at every pier.
        face(7.5,band,M.glass_blue,glass,j?left+.45:0,j+1<bays?right-.45:length,j);
      }
    }
  } else if(bays===-2) {
    face(7.5,14,M.blank_stucco,white);
    const margin=(length-16)/2;
    face(14,28,M.blank_stucco,white,0,margin);
    face(14,28,M.blank_stucco,display,margin,length-margin);
    face(14,28,M.blank_stucco,white,length-margin);
    // Keep the long vertical seams of the pale veil uninterrupted.
    face(28,band,M.blank_stucco,white);
  } else face(7.5,band,M.industrial_metal,metal);
  face(band,cap,M.glass_dark,glass);
  face(cap,top,M.blank_stucco,white);
}

// A cold regional approach reads the native light plan before its GLB,
// apron and paint arrive. Keep airport-owned distances in metres from
// the physical ends and rotate them onto the active flight grid.
import { ends, rows, systems } from './arrival-aids.js';

const AMBER=1, WHITE=2, RED=3, TOUCH=4, THRESHOLD=5, END=6, FLASH=9, PAPI=10, EDGE=21;

export function runwayAids(icao,frame){
  const table=ends[icao];
  if(!table)return;
  const pair=frame.ends.map(e=>table[e.ident]);
  if(!pair.every(Array.isArray))return;
  return pair.map(([threshold,station,slope,system,touch,center])=>({
    lit:threshold!==-2, green:threshold>=0, offset:Math.max(0,threshold)*.1,
    side:Math.sign(station), papi:Math.abs(station)*.1, slope:slope*.1,
    approach:systems[system], touch, center,
  }));
}

export function arrivalLamps(frames,field){
  const pos=[],types=[],headings=[],params=[],papi=[];
  for(const [i,frame] of frames.entries()){
    const {length,width,aids}=frame;
    if(!aids?.some(a=>a.lit))continue;
    const half=width/2, prior=frames.slice(0,i);
    const forward=(360+frame.heading*180/Math.PI)%360,back=(forward+180)%360;
    function lamp(p,h,type,dir,param=0){
      for(const f of prior)if(f.contains(p.x,p.z,1))return;
      const x=p.x-field.x,z=p.z-field.z;
      pos.push(x,z,h);
      types.push(type);
      headings.push(dir);
      params.push(param);
      if(type===PAPI)papi.push([x,z,dir]);
    }
    // Pair the two opposing directional lenses at every edge station.
    // An omnidirectional bulb makes adjacent strips luminous off-axis.
    const n=Math.max(2,Math.round(length/60));
    for(let k=0;k<=n;k++)for(const side of [-1,1]){
      const s=k*length/n,p=frame.at(side*(half+1),s);
      lamp(p,.35,length-s<610 && s>aids[0].offset?AMBER:EDGE,back);
      lamp(p,.35,s<610 && length-s>aids[1].offset?AMBER:EDGE,forward);
    }
    if(aids.some(a=>a.center)){
      const count=Math.floor(length/15.24);
      for(let k=1;k<count;k++){
        const s=k*15.24+(length-count*15.24)/2,p=frame.at(.6,s);
        const color=d=>d<305||d<914&&k%2?RED:WHITE;
        lamp(p,.05,color(length-s),back);
        lamp(p,.05,color(s),forward);
      }
    }
    for(const [j,a] of aids.entries()){
      if(!a.lit)continue;
      const at=(u,s)=>j?frame.at(-u,length-s):frame.at(u,s);
      const dir=j?forward:back;
      const count=Math.max(1,Math.floor(width/3));
      for(let k=0;k<=count;k++){
        const u=(k/count-.5)*(width-2);
        lamp(at(u,.3),.1,END,dir);
        if(a.green)lamp(at(u,a.offset||.3),a.offset ? .05 : .1,THRESHOLD,dir);
      }
      if(a.offset)for(const side of [-1,1])for(let k=0;k<5;k++)
        lamp(at(side*(half+2+3*k),a.offset),.3,THRESHOLD,dir);
      if(a.touch)for(let k=1;k<=30 && a.offset+30.48*k<=length/2;k++)
        for(const side of [-1,1])for(let q=0;q<3;q++)
          lamp(at(side*(10.97+1.52*q),a.offset+30.48*k),.05,TOUCH,dir);
      if(a.papi)for(const [k,delta] of [.5,.17,-.17,-.5].entries())
        lamp(at(a.side*(half+15+9*k),a.papi),.9,PAPI,dir,a.slope+delta);

      // The approach systems share sequences of white, red and flashing
      // bars. Their physical rows reach up to 900 m beyond the threshold.
      const bars=a.approach;
      let flashes=0,next=0;
      for(let m=1;m<bars.length;m+=2){
        const row=rows[bars[m]];
        for(let k=1;k<row.length;k+=2)if(row[k]===FLASH)flashes++;
      }
      const base=frame.ends[j].elevation??field.elevation;
      for(let m=0;m<bars.length;m+=2){
        const d=bars[m]*.1,row=rows[bars[m+1]];
        for(let k=0;k<row.length;k+=2){
          const p=at(row[k]*.01,a.offset-d),type=row[k+1];
          const level=field.grade?.height(p.x,p.z)??field.elevation;
          const h=Math.max(.1,base+.6+.004*d+(type===FLASH ? .5 : 0)-level);
          lamp(p,h,type,dir,type===FLASH?next++/flashes:0);
        }
      }
    }
  }
  return {pos,types,headings,params,papi};
}

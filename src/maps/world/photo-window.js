// Nine places for the 4/degree survey. Skew each repeat by one row:
// any 3×3 neighbourhood still fits, and a long east/west view near
// the poles can see more than three columns in the same row. There
// are 1440 columns so the pattern also joins across the date line.
// Keep in sync with surveyIndex in surface-samples.js.
export function photoSlot(x,y,first) {
  return first===9 ? 9+(x+3*y)%9 : first+x%3+3*(y%3);
}

const metres=111195;
const wrap=x=>((x%1440)+1440)%1440;

// At cruise the useful ground is often 15–35 km in FRONT of the viewer.
// Measure that part of the actual camera frustum on the same tangent
// plane as the survey, including zoom, bank and map rotation. A small
// quadrature rule is sufficient for ranking pages, not for rendering.
export function cruiseWindow(p,height,vx,vy,latency,list,path) {
  if(height<=7200 || height>16000 || !p.camera?.isPerspectiveCamera || !p.axes)return path;
  const m=p.camera.matrixWorld.elements,q=p.camera.projectionMatrix.elements;
  const [a,b,k,d]=p.axes,det=a*d-b*k;
  if(!(det>0 && q[0]>0 && q[5]>0))return path;
  const u=(p.lon+180)*4,v=(90-p.lat)*4;
  const sy=4/metres, sx=sy/Math.max(.05,Math.cos(p.lat*Math.PI/180));
  const delay=Math.max(.5,Math.min(5,latency));
  const pages=new Map(),choice=[];
  for(const t of path||[]) {
    const eta=t.priority+10; // medium pages only at this altitude
    const soon=eta<Math.max(2.1,delay+.45);
    if(soon && !choice[t.slot]){ t.reserved=true;choice[t.slot]=t; }
    t.now=t.lead=0;
    // Don't spend both live reads on pages the aircraft will already
    // have passed by the time they arrive. Keep pending requests alive.
    t.priority=t.exit<delay+.35 ? -1 : eta<(delay<2.7?5:delay+1.6) ? -60+eta : -16+eta;
    pages.set(t.x+1440*t.y,t);
  }
  for(let row=0;row<5;row++){
    const up=(q[9]-.98+row*.122)/q[5];
    for(let col=-4;col<=4;col++){
      const right=(q[8]+col*.2)/q[0];
      const down=m[9]-up*m[5]-right*m[1];
      if(!(down>.04))continue;
      const scale=height/down/det;
      const x=right*m[0]+up*m[4]-m[8],z=right*m[2]+up*m[6]-m[10];
      const east=(d*x-k*z)*scale,south=(a*z-b*x)*scale;
      const range=Math.hypot(east,south);
      if(!(range<37500))continue;
      // Same support as the medium layer in survey-material.js.
      const t=Math.min(1,(37500-range)/20500);
      const weight=t*t*(3-2*t);
      for(let pass=0;pass<3;pass++){
        const dt=pass===0?0:pass===1?delay+.5:1.8*delay+.9;
        const i=wrap(Math.floor(u+east*sx+4*vx*dt));
        const j=Math.floor(v+south*sy+4*vy*dt);
        if(j<0||j>=720)continue;
        const id=i+1440*j;
        let tile=pages.get(id);
        if(!tile){
          tile={x:i,y:j,n:4,key:'4/'+i+'/'+j,slot:photoSlot(i,j,9),now:0,lead:0};
          pages.set(id,tile);
        }
        if(!pass)tile.now+=weight;
        else tile.lead+=weight*(pass===1?1:.57);
      }
    }
  }
  for(const t of pages.values()) {
    const other=choice[t.slot];
    const demand=t.now+.18*t.lead;
    if(demand>.15 && (!other || !other.reserved && other.demand<demand))choice[t.slot]=t;
    t.demand=demand;
    if(t.priority==null)t.priority=-.43*t.now-t.lead;
  }
  for(let i=0;i<list.length;i++){
    const old=list[i],tile=choice[old.slot];
    // Protect the centre even if the camera is looking away from the route.
    if(old.n!==4 || old.score<3 || !tile)continue;
    tile.score=old.score;
    list[i]=tile;
  }
  if(!path)return path;
  return [...pages.values()].filter(t=>t.exit!=null || t.lead>.2 || t.score!=null)
    .sort((a,b)=>a.priority-b.priority).slice(0,15);
}

import { isPavedSurface } from '../world-airports/runways.js';

// A few independent catalogue entries share surveyed thresholds.
// Visibility belongs to the terrain root; a different view or a recycled
// chart must not inherit it. The order is regional, selected, then nearby.
const charts=new WeakMap();
function axis({ends:[a,b],width,surface},regional) {
  const key=p=>Math.round(p.x*100)+','+Math.round(p.z*100);
  const x=key(a), y=key(b);
  const length=Math.hypot(b.x-a.x,b.z-a.z);
  return {
    key:x<y ? x+'/'+y : y+'/'+x,
    label:!regional && a.ident && b.ident && isPavedSurface(surface) && [a.ident,b.ident].sort().join('/'),
    x:(a.x+b.x)/2,z:(a.z+b.z)/2,length,width,dx:(b.x-a.x)/length,dz:(b.z-a.z)/length,
  };
}

// FL34 and KZ01 refer to the same 18/36. One survey includes longer
// ends. Both centrelines stay inside the combined strip for its entire
// length. No approximate matches for regional, soft or unnamed strips.
function shared(a,b) {
  if (a.key===b.key) return true;
  if (!a.label || a.label!==b.label) return false;
  const small=Math.min(a.width,b.width), length=Math.min(a.length,b.length);
  const gap=Math.hypot(a.x-b.x,a.z-b.z), angle=Math.abs(a.dx*b.dz-a.dz*b.dx);
  return gap<small/2 && small>.7*Math.max(a.width,b.width) &&
    Math.abs(a.length-b.length)<.1*length && angle<.0175 &&
    gap+angle*length/2 < (a.width+b.width)/2;
}

function assign(entries) {
  const taken=[];
  for (const entry of entries) {
    let changed=false;
    for (let i=0; i<entry.axes.length; i++) {
      const axis=entry.axes[i];
      const hide=taken.some(other=>shared(axis,other));
      if (entry.hidden[i]!==hide) changed=true;
      entry.hidden[i]=hide;
    }
    for (const [i,axis] of entry.axes.entries()) if (!entry.hidden[i]) taken.push(axis);
    if (changed) entry.change?.(entry.hidden);
  }
}

export function ownStrips(object,field,runways,change) {
  const nearby=field?.streamed;
  const entry={
    axes:runways.map(r=>axis(r,field?.regional)), hidden:runways.map(()=>false), change,
    rank:field?.regional ? 0 : nearby ? 2 : 1,
  };
  let root;
  function leave() {
    if (!root) return;
    const entries=charts.get(root);
    entries.splice(entries.indexOf(entry),1);
    if (entries.length) assign(entries);
    else charts.delete(root);
    root=null;
  }
  function join() {
    leave();
    root=nearby ? object.parent : object;
    if (!root) return;
    let entries=charts.get(root);
    if (!entries) charts.set(root,entries=[]);
    entries.push(entry);
    entries.sort((a,b)=>a.rank-b.rank);
    assign(entries);
  }
  // game-terrain builds a nearby group off scene, then mounts it. No
  // traversal, global projection registry or ownership work per frame.
  if (nearby) {
    object.addEventListener('added',join);
    object.addEventListener('removed',leave);
  }
  join();
  return () => {
    if (nearby) {
      object.removeEventListener('added',join);
      object.removeEventListener('removed',leave);
    }
    leave();
  };
}

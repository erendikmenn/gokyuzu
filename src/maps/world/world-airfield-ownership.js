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

function assign(entries,root) {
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
    entry.surveys?.mount(entry.hidden.every(Boolean) ? null : root);
  }
}

export function ownStrips(object,field,runways,change,surveys) {
  const nearby=field?.streamed;
  const entry={
    axes:runways.map(r=>axis(r,field?.regional)), hidden:runways.map(()=>false), change, surveys,
    rank:field?.regional ? 0 : nearby ? 2 : 1,
  };
  let root;
  function leave() {
    if (!root) return;
    const entries=charts.get(root);
    entries.splice(entries.indexOf(entry),1);
    surveys?.mount(null);
    if (entries.length) assign(entries,root);
    else charts.delete(root);
    root=null;
  }
  function join() {
    leave();
    // The free-flight departure also owns a detachable child group,
    // but keeps primary priority over the neighbouring catalogue.
    root=nearby || field?.relocatable ? object.parent : object;
    if (!root) return;
    let entries=charts.get(root);
    if (!entries) charts.set(root,entries=[]);
    entries.push(entry);
    entries.sort((a,b)=>a.rank-b.rank);
    assign(entries,root);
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

// One worker result is shared by the active terrain's fields. A tile can
// straddle two airports (KELP/KBIF). Only complete features in both local
// radii need a single visual owner. Re-evaluate on delivery or detachment.
// The first fixed field takes precedence.
const deliveries=new WeakMap();
function settle(list) {
  for (let i=0;i<list.length;i++) {
    const item=list[i], area=item.area;
    if (!area.root && item.prior) continue;
    const prior=[];
    for (let j=0;area.root && j<i;j++) {
      const other=list[j].area;
      if (other.root===area.root && Math.hypot(area.x-other.x,area.z-other.z)<area.taxiRadius+other.taxiRadius) {
        prior.push(other);
      }
    }
    if (item.prior?.length===prior.length && prior.every((p,k)=>p===item.prior[k])) continue;
    const lost=item.prior?.length>prior.length;
    item.prior=prior;
    // In a rolling window, both fields usually evict this slot in
    // succession. Restore it only if it survives until the next tick.
    if (lost) (area.pending ??= new Set()).add(item);
    else {
      area.pending?.delete(item);
      item.draw(prior);
    }
  }
}

export function surveyOwner({x,z,radius,taxiRadius=radius},streamed) {
  const area={x,z,radius,taxiRadius,rank:streamed?1:0,root:null};
  const records=new Set();
  return {
    get pending() { return !!area.pending?.size; },
    restore() {
      for (const item of area.pending) item.draw(item.prior);
      area.pending.clear();
    },
    mount(root) {
      if (area.root===root) return;
      area.root=root;
      for (const list of records) settle(list);
    },
    claim(plan,draw) {
      let list=deliveries.get(plan);
      if (!list) deliveries.set(plan,list=[]);
      const item={area,draw};
      list.push(item);
      if (list.length>1) list.sort((a,b)=>a.area.rank-b.area.rank);
      records.add(list);
      settle(list);
      return ()=>{
        area.pending?.delete(item);
        records.delete(list);
        list.splice(list.indexOf(item),1);
        if (list.length) settle(list);
        else deliveries.delete(plan);
      };
    },
  };
}

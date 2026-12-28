// A few independent catalogue entries share exact surveyed thresholds.
// Visibility belongs to the terrain root; a different view or a recycled
// chart must not inherit it. The order is regional, selected, then nearby.
const charts=new WeakMap();
function axis({ends:[a,b]}) {
  const key=p=>Math.round(p.x*100)+','+Math.round(p.z*100);
  const x=key(a), y=key(b);
  return x<y ? x+'/'+y : y+'/'+x;
}

function assign(entries) {
  const taken=new Set();
  for (const entry of entries) {
    let changed=false;
    for (let i=0; i<entry.axes.length; i++) {
      const key=entry.axes[i], hide=taken.has(key);
      if (entry.hidden[i]!==hide) changed=true;
      entry.hidden[i]=hide;
      taken.add(key);
    }
    if (changed) entry.change?.(entry.hidden);
  }
}

export function ownStrips(object,field,runways,change) {
  const nearby=field?.streamed;
  const entry={
    axes:runways.map(axis), hidden:runways.map(()=>false), change,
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

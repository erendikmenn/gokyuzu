// Only surveyed runways enter the simulation. The preselected route pair
// is immutable. The route, save and menu must never acquire a destination
// just because the camera has passed another airport.
const code=f=>f.icao||f.id;
export function nearbySelection(rows,fixed,live,project,limit=3) {
  const eligible=[];
  for(const f of rows) {
    const id=code(f);
    if(fixed.has(id) || !f.runways?.length)continue;
    const r=project(f);
    if(!r?.airport?.runways.length)continue;
    const longest=Math.max(...r.airport.runways.map(s=>s.length));
    const d=f.distanceM;
    if(!Number.isFinite(d)||d>39000)continue;
    // Close approaches always win, then favour substantial paved strips.
    const rank=d-(live.has(id)?3700:0)-(d<8500?16000:0)-Math.min(4200,longest)*3;
    eligible.push({id,rank,r});
  }
  eligible.sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id));
  const wanted=new Map();
  for(const item of eligible){
    if(!wanted.has(item.id))wanted.set(item.id,item.r);
    if(wanted.size===limit)break;
  }
  return wanted;
}
export function fieldWindow({find,project,anchors,mount,remove,changed,stats,limit=3}) {
  const fixed=new Set(anchors.map(code)),live=new Map();
  let centre,sequence=0,queue=[],retry=0,closed=false,lastBuild=-Infinity;
  function release(id) {
    remove(live.get(id));live.delete(id);
  }
  function publish() {
    stats.nearbyAirports=Array.from(live.keys());
    changed([...live.values()]);
  }
  async function load(point,ticket) {
    try {
      const rows=await find(point);
      if(closed||ticket!==sequence)return;
      const wanted=nearbySelection(rows,fixed,live,project,limit);
      let dirty=false;
      for(const id of live.keys())if(!wanted.has(id)){release(id);dirty=true;}
      if(dirty)publish();
      queue=[...wanted].filter(([id])=>!live.has(id));
      stats.airportLookups=(stats.airportLookups||0)+1;
    } catch(e) {
      if(closed||ticket!==sequence)return;
      stats.airportRetries=(stats.airportRetries||0)+1;
      centre=null;retry=performance.now()+2500;
    }
  }
  function update(p,geo) {
    if(closed)return;
    const now=performance.now();
    if((!centre || Math.hypot(centre.x-p.x,centre.z-p.z)>5500) && now>=retry){
      centre={x:p.x,z:p.z};queue=[];
      const ticket=++sequence;
      // Ignore pending requests from a previous part of the flight.
      load(geo||p,ticket);
    }
    if(!queue.length||now-lastBuild<95)return;
    const [id,r]=queue.shift();
    lastBuild=now;
    const item=mount(r);
    if(item){live.set(id,item);publish();}
  }
  function reproject(move) {
    if(closed)return;
    // A lookup may outlive its flight frame; the queued results already
    // have coordinates in that old frame. Ask again at the next update.
    sequence++;centre=null;queue=[];retry=0;
    if(!live.size)return;
    for(const [id,item] of live){
      const replacement=move(item,mount);
      if(replacement){live.set(id,replacement);remove(item);}
      else release(id);
    }
    publish();
  }
  return {update,reproject,dispose(){
    closed=true;sequence++;queue=[];
    for(const id of live.keys())release(id);
    publish();
  }};
}

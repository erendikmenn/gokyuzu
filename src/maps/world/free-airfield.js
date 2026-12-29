// A free flight transports its local east/north basis every few hundred
// kilometres. The departure retains its ICAO and plan, not its old world
// coordinates. Great-circle routes never enter this path.
import { runwayEnds, nearbyRunways } from '../../flight/fixedwing-autopilot.js';

function moveRunways(runways, projected, route) {
  const airport=runways.airports[0], navigation=runwayEnds(runways);
  // The approach, WASM and landing consumers hold these exact objects.
  // Preserve their references as well as the array of selectable ends.
  const active=route?.approach?.rw;
  const previous=active?.airport===airport.icao ? {...active} : null;
  Object.assign(airport.center,projected.center);
  for(const [i,r] of airport.runways.entries()){
    const next=projected.runways[i];
    Object.assign(r.center,next.center);
    r.length=next.length;
    for(const [j,end] of r.ends.entries())Object.assign(end,next.ends[j]);
  }
  const fresh=runwayEnds({airports:[projected]});
  for(const [i,end] of fresh.entries())Object.assign(navigation[i],end);
  if(previous && navigation.includes(active))route.realignApproach?.(previous);
}

// Keep only a single primary scene. After a long departure, wait until
// returning to the airport's vicinity before constructing its new mesh.
export function freeDeparture({map,runways,fields,mount,remove,changed}) {
  const source=map.fields?.[0], anchor=runways?.airports?.[0], grid=map.utm;
  if(!grid?.follow || !map.projectField || !source || map.fields.length!==1 ||
     runways?.airports?.length!==1 || !anchor?.runways?.length)return null;
  let revision=0, route, item, closed=false;
  const ahead=source.regional ? 350000 : 105000;
  function prepare(position) {
    if(closed)return;
    let dirty=false;
    if(revision!==grid.revision){
      revision=grid.revision;
      const projected=map.projectField(source,grid).airport;
      moveRunways(runways,projected,route);
      dirty=true;
      if(item){
        remove(item);
        fields.shift();
        item=null;
      }
    }
    if(!item && Math.hypot(position.x-anchor.center.x,position.z-anchor.center.z)<=ahead){
      item=mount(source);
      if(item){fields.unshift(item.value);dirty=true;}
    }
    if(dirty){
      // A fresh apron needs a new adapter even if no nearby field changed.
      nearbyRunways(runways,[...(runways.nearby||[])]);
      changed();
    }
  }
  return {
    get count(){return item?1:0;},
    prepare,
    track(value){if(!closed)route=value;},
    dispose(){closed=true;route=null;item=null;},
  };
}

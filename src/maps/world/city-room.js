import { infill } from './city-footprints.js';

// Vertices of a house: the roof, four to each wall, and a hipped roof where
// the plan allows one. Too low a guess costs houses of the map.
const need=b=>5*b.corners+(b.corners===4&&b.height<=16?14:0);

// A tile with more buildings than its buffer holds ends with the smallest
// ones. The infill must not push out a quarter that the map has: it gets the
// room that the buildings of the map leave, its largest houses first. What
// stays keeps its order, and `place` its rank in the skyline archive.
export function leaveRoom(buildings,limit) {
  let all=0,mapped=0,added=0;
  for(const b of buildings) {
    if(b.inferred)continue;
    const n=need(b);
    all+=n;
    if(b.tags?.source===infill)added++;else mapped+=n;
  }
  if(!added||all<=limit)return buildings;
  let room=limit-mapped,place=0;
  return buildings.filter(b=>{
    if(b.inferred)return true;
    b.place??=place+1;
    place=b.place;
    if(b.tags?.source!==infill)return true;
    return (room-=need(b))>=0;
  });
}

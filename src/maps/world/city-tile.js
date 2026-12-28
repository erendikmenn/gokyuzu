import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { cityZones } from './city-zones.js';
import { footprints } from './city-footprints.js';
import { makeCityMesh } from './city-mesh.js';

// Metres about the centre of a z14 tile. The worker returns independent
// transferable arrays so it never re-encodes the source or holds a second
// copy of the urban geometry after posting the surface back to the game.
export function cityGeometry(bytes,job) {
  const layers=new VectorTile(new PbfReader(bytes)).layers;
  if(!layers.building)return null;
  const span=40030228.88*Math.cos(job.lat*Math.PI/180)/16384;
  const zones=cityZones(layers,span);
  const plans=footprints(layers.building,span,job.x||0,job.y||0,zones);
  return makeCityMesh(plans,zones,job,span,layers.building.extent);
}

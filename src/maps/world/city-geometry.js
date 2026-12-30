import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { cityZones } from './city-zones.js';
import { footprints } from './city-footprints.js';
import { addHouses, measuredGardens } from './city-residential.js';
import { canopy } from './city-canopy.js';
import { makeCityMesh } from './city-mesh.js';
import { imprintLots } from './city-grounding.js';

// Metres about the centre of a z14 tile. The worker returns independent
// transferable arrays so it never re-encodes the source or holds a second
// copy of the urban geometry after posting the surface back to the game.
export function cityGeometry(bytes,job,coverage) {
  const layers=new VectorTile(new PbfReader(bytes)).layers;
  if(!layers.building&&!layers.landcover&&!(layers.landuse&&layers.transportation))return null;
  const span=40030228.88*Math.cos(job.lat*Math.PI/180)/16384;
  const zones=cityZones(layers,span);
  const plans=footprints(layers.building,span,job.x||0,job.y||0,zones);
  const extent=layers.building?.extent||4096;
  const gardens=[];
  if(!addHouses(plans,layers,span,job,extent,gardens)) {
    measuredGardens(plans,layers,span,job,extent,gardens);
  }
  if(!job.night && coverage && !layers.aeroway?.length) {
    imprintLots(coverage,plans,span,extent,job.size);
  }
  const city=makeCityMesh(plans,zones,job,span,extent);
  const trees=canopy(zones,job,gardens);
  if(!trees)return city;
  return city?{...city,trees}:{trees};
}

// The worker imports just two of Three's pure helpers. Keep its bundle
// independent of the page import map and WebGL renderer.
import { toHalfFloat } from 'three/src/extras/DataUtils.js';
import { Earcut } from 'three/src/extras/Earcut.js';
import { extrudeCity } from './city-extrusion.js';
import { leaveRoom } from './city-room.js';
import { vertexBudget } from './city-profile.js';

const algorithms={toHalfFloat,cut:Earcut.triangulate};
export function makeCityMesh(buildings,zones,job,span,extent) {
  return extrudeCity(algorithms,leaveRoom(buildings,vertexBudget(job.size<=512,job.cityProfile)),zones,job,span,extent);
}

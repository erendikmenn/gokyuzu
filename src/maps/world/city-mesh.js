// The worker imports just two of Three's pure helpers. Keep its bundle
// independent of the page import map and WebGL renderer.
import { toHalfFloat } from 'three/src/extras/DataUtils.js';
import { Earcut } from 'three/src/extras/Earcut.js';
import { extrudeCity } from './city-extrusion.js';

const algorithms={toHalfFloat,cut:Earcut.triangulate};
export function makeCityMesh(buildings,zones,job,span,extent) {
  return extrudeCity(algorithms,buildings,zones,job,span,extent);
}

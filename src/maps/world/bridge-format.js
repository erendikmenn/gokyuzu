// Shared by the cover worker and game-bridges. All offsets count elements
// (not bytes). One span is an indivisible draw choice, including at a seam.
// spans: local x, z, radius, importance, first index, far/mid/near ends,
//        first station, station end, optional two approach elevations (-1 = automatic).
// stations: x, z, fraction along span, nominal lift, end vertex.
// seams: one tag per end (3 * layer + mode) or 0 at an interior endpoint.
// band: signed half width in 1/32 m (zero off road, add MOUTH to the
// absolute value at a shaded entrance, BORE at its recess, |x| > 32000
// for a suspension cable followed by the lamp spacing in 1/8 m),
// station in 1/4 m. Brooklyn's stonework instead stores horizontal
// quarters and vertical half metres relative to each tower. One pair per vertex.
// footprints: centres of exact OSM buildings replaced by the mesh (x, z).
// docks (optional): station, landmark lon/lat, model east/south offset.
// forks (optional): seam number, x/z of each raw same-mode boundary cut.
export const SPAN=12, STATION=5;
export const MOUTH=8192,BORE=12288,STONE=16000,CABLE=32000;
export const FOOT=-32; // seat at the local terrain even in a deep valley
export const CLEARANCE=6.2, RAMP=.16;
export const layerLift=(level,length)=>Math.min(CLEARANCE*(level-1),length*.12);

const high={vertices:14336,triangles:28000,near:1550,mid:3350,range:6750};
const medium={vertices:9216,triangles:16500,near:1100,mid:2600,range:5550};
const low={vertices:5632,triangles:9000,near:760,mid:1900,range:4500};
const software={vertices:3584,triangles:4800,near:520,mid:1300,range:3450};

export function bridgeLimits(profile,compact) {
  if(profile==='software')return software;
  if(compact||profile==='low')return low;
  return profile==='medium'?medium:high;
}

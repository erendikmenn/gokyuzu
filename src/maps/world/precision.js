// Split out whole degrees before converting to GPU floats. Preserve sub-metre motion
// even when the scene is near the date line (a float ULP at 360° is over 3 metres).
export const metres = Math.PI * 6371008.8 / 180;
export const cell = 1/2400;
export function geoParts(p, whole, local, basis, phase) {
  const x = p.lon+180, y = 90-p.lat;
  const u = Math.floor(x), v = Math.min(179,Math.floor(y));
  const a = p.lat*Math.PI/180;
  whole.set(u,v);
  local.set(x-u,y-v);
  basis.set(Math.cos(a),Math.sin(a));
  // Lock vertices to the world. Crossing an interval only reindexes the same grid.
  const col = (x-u)/cell, row = (y-v)/cell;
  phase.set(col-Math.round(col),row-Math.round(row));
}

export const geoGLSL = `
uniform vec2 uGeoWhole;
uniform vec2 uGeoLocal;
uniform vec2 uGeoBasis;
uniform vec2 uGeoPhase;
vec2 wrapCell(vec2 v,float n) {
  v.x = mod(v.x,360.*n);
  return v;
}
// Spherical forward solution in a frame rotated to the local meridian.
// Compute the difference in latitude directly: subtracting two full angles would
// quantize the result. The alternate expression is stable across a pole.
vec2 relativeUV(vec2 offset) {
  vec2 en = offset * vec2(1.,-1.) / 6371008.8;
  float r2 = dot(en,en);
  vec2 xy = en*(1.-r2/6.);
  float q = 1.-.5*r2+r2*r2/24.;
  float c = uGeoBasis.x, s = uGeoBasis.y;
  float t = c*q-s*xy.y;
  float h = length(vec2(xy.x,t));
  float extra = t>0. ? xy.x*xy.x/max(h+t,1.e-15) : h-t;
  float dLat = xy.y-s*extra;
  dLat *= 1.+dLat*dLat/6.;
  float dLon;
  if (t > abs(xy.x)*10.) {
    float k = xy.x/t;
    dLon = k*(1.-k*k*(1./3.-k*k*.2));
  } else {
    dLon = h<1.e-12 ? 0. : atan(xy.x,t);
  }
  return uGeoLocal + degrees(vec2(dLon,-dLat));
}
`;

// Columns are a metre east and a metre south in the actual chart. At
// long range from departure those vectors are neither unit nor orthogonal.
// Use small symmetric spherical steps, including across the date line.
const rad=Math.PI/180, step=8/6371008.8, sin=Math.sin(step),cos=Math.cos(step);
export function surfaceFrame(utm,lon,lat) {
  if(!utm.fwd)return [1,0,0,1];
  const phi=lat*rad, c=Math.cos(phi),s=Math.sin(phi);
  const dx=Math.atan2(sin,cos*c)/rad;
  const eastLat=Math.atan2(s*cos,Math.hypot(c*cos,sin))/rad;
  const [ex,en]=utm.fwd(lon+dx,eastLat),[wx,wn]=utm.fwd(lon-dx,eastLat);
  const [nx,nn]=utm.fwd(lon,lat+step/rad),[sx,sn]=utm.fwd(lon,lat-step/rad);
  const a=(ex-wx)/16,b=(wn-en)/16,k=(sx-nx)/16,d=(nn-sn)/16;
  const det=a*d-b*k;
  // Reject singular tangents spanning the projection cut.
  if(det>.01 && det<100 && Math.max(Math.abs(a),Math.abs(b),Math.abs(k),Math.abs(d))<100)
    return [a,b,k,d];
  const angle=Math.atan2(wn-en,ex-wx)||0;
  return [Math.cos(angle),Math.sin(angle),-Math.sin(angle),Math.cos(angle)];
}
export function placeSurface(mesh,axes) {
  const [a,b,k,d]=axes, {x,y,z}=mesh.position;
  mesh.matrixAutoUpdate=false;
  mesh.matrix.set(a,0,k,x, 0,1,0,y, b,0,d,z, 0,0,0,1);
  mesh.matrixWorldNeedsUpdate=true;
}

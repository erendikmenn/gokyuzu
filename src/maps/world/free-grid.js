// Free flight has no route equator. Use azimuthal distance and bearing
// from departure instead of discarding the far side of the local tangent
// plane. Match WGS84 metres on both axes at the departure threshold.
const rad=Math.PI/180;
export function freeGrid({lon,lat}) {
  const s=Math.sin(lat*rad),c=Math.cos(lat*rad);
  const e2=.0066943799901413165, q=1-e2*s*s;
  const east=6378137/Math.sqrt(q), north=east*(1-e2)/q;
  return {
    fwd(lng,phi) {
      const d=(lng-lon)*rad, a=Math.cos(phi*rad), b=Math.sin(phi*rad);
      const u=a*Math.sin(d),v=c*b-s*a*Math.cos(d);
      const r=Math.hypot(u,v);
      const k=r>0 ? Math.atan2(r,s*b+c*a*Math.cos(d))/r : 1;
      return [u*k*east,v*k*north];
    },
    inv(x,y) {
      const u=x/east,v=y/north,r=Math.hypot(u,v);
      if(r===0)return {lon,lat};
      const a=Math.sin(r)/r,b=Math.cos(r);
      const lng=lon+Math.atan2(u*a,c*b-s*v*a)/rad;
      return {lon:lng>180?lng-360:lng< -180?lng+360:lng,
        lat:Math.asin(Math.max(-1,Math.min(1,s*b+c*v*a)))/rad};
    }
  };
}

// Free flight has no route equator. Use azimuthal distance and bearing
// from departure instead of discarding the far side of the local tangent
// plane. Match WGS84 metres on both axes at the departure threshold.
const rad=Math.PI/180;
function projection({lon,lat},metres=false) {
  const s=Math.sin(lat*rad),c=Math.cos(lat*rad);
  const e2=.0066943799901413165, q=1-e2*s*s;
  const east=metres?6371008.8:6378137/Math.sqrt(q), north=metres?east:east*(1-e2)/q;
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

// A single flat chart cannot preserve the scale of both a departure and
// its antipodes. Transport a local east/north frame with the aircraft.
// The flight model, its velocity and AP remain in continuous coordinates.
// Preplanned great-circle routes already have a metric equator of their own.
function localChart(frame) {
  const {x,z,angle}=frame, c=Math.cos(angle),s=Math.sin(angle);
  const grid=projection(frame,true);
  return {
    fwd(lon,lat){
      const [u,v]=grid.fwd(lon,lat);
      return [x+c*u-s*v,-z+s*u+c*v];
    },
    inv(e,n){
      const u=e-x,v=n+z;
      return grid.inv(c*u+s*v,c*v-s*u);
    },
  };
}
export function freeGrid(origin) {
  const initial=projection(origin);
  let fixed=false;
  let chart=initial, frame=null, lastX=0,lastZ=0,revision=0;
  function select(value,next){
    frame=value;chart=next;revision++;
    lastX=value?.x??0;lastZ=value?.z??0;
  }
  return {
    fwd:(lon,lat)=>chart.fwd(lon,lat),
    inv:(x,n)=>chart.inv(x,n),
    // Free-flight navigation can retain a previous basis across a grid change.
    get basis(){return chart;},
    get revision(){return revision;},
    get frame(){return frame;},
    // Room coordinates are shared. Recentring independently after a long
    // flight would put two players at different places on the same chart.
    fixOrigin(){ this.resetOrigin(); fixed=true; },
    resetOrigin(){
      if(frame)select(null,initial);
      lastX=lastZ=0;
    },
    restore(saved,p){
      if(fixed)return false;
      if(!saved || ![saved.x,saved.z,saved.lon,saved.lat,saved.angle].every(Number.isFinite) ||
        Math.abs(saved.lon)>180 || Math.abs(saved.lat)>90 || Math.abs(saved.angle)>Math.PI ||
        Math.hypot(saved.x-p.x,saved.z-p.z)>700000)return false;
      const next=localChart(saved), test=next.inv(p.x,-p.z);
      if(!(Math.abs(test.lat-p.lat)<1e-6 && Math.abs(test.lon-p.lon)<1e-6))return false;
      // The loader validates a checkpoint before creating the terrain
      // and again before restoring physics. Do not remount on the same pose.
      if(frame!==saved && (!frame || ['x','z','lon','lat','angle'].some(k=>frame[k]!==saved[k])))
        select(Object.freeze({...saved}),next);
      return true;
    },
    follow({x,z},nearAirport=false) {
      if(fixed)return false;
      // A reset to a spawn is in the original frame. Resume sets lastX/Z
      // from the validated saved frame before the first terrain update.
      const reset=Math.hypot(x-lastX,z-lastZ)>700000;
      lastX=x;lastZ=z;
      const source=reset ? initial : chart;
      const dx=x-(reset?0:frame?.x??0),dz=z-(reset?0:frame?.z??0);
      if(Math.hypot(dx,dz)<(nearAirport&&!reset?560000:280000)){
        if(reset && frame){select(null,initial);return true;}
        return false;
      }
      const loc=source.inv(x,-z);
      const [a,b]=source.fwd(loc.lon-.00001,loc.lat),[u,v]=source.fwd(loc.lon+.00001,loc.lat);
      const angle=Math.atan2(v-b,u-a);
      const value=Object.freeze({x,z,angle,...loc});
      select(value,localChart(value));
      return true;
    }
  };
}

// The approach of a free flight, when its grid moves on (free-grid.js). The
// resident airports are projected again by free-airfield.js, which carries an
// approach only if it holds the very runway end of their list. The end of a
// resumed diversion never was in it, and any other airport leaves it 40 km
// behind the aircraft. Its approach would stay in the older grid.
//
// Carry that end by its place on the globe, as the survey would project it:
// both ends of the pavement, then the threshold along it. For a resident end
// this is what free-airfield.js finds a moment later, so nothing moves twice.
export function carryApproach(route, from, to) {
  const end=route.approach?.rw;
  if(!end)return;
  const {x,z,course,name,length}=end, previous={x,z,course,name};
  const project=(x,z)=>{
    const {lon,lat}=from.inv(x,-z), [e,n]=to.fwd(lon,lat);
    return {x:e,z:-n};
  };
  const a=project(end.px,end.pz), b=project(end.px+length*end.dx,end.pz+length*end.dz);
  const aim=Math.hypot(end.aimX-x,end.aimZ-z), full=2*Math.PI;
  end.length=Math.hypot(b.x-a.x,b.z-a.z);
  end.course=(Math.atan2(b.x-a.x,a.z-b.z)+full)%full;
  end.dx=Math.sin(end.course);end.dz=-Math.cos(end.course);
  end.px=a.x;end.pz=a.z;
  end.x=a.x+end.displaced*end.dx;end.z=a.z+end.displaced*end.dz;
  end.aimX=end.x+aim*end.dx;end.aimZ=end.z+aim*end.dz;
  end.slope*=length/end.length;
  // Legs, arrival samples, their order and restrictions go with the end. The
  // active leg, the autopilot and the points of the pilot are not touched.
  route.realignApproach(previous);
}

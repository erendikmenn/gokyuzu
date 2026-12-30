// A great-circle flight can reach its destination with the route grid
// more than 130 degrees from north. Keep the original survey orientation
// on the two city sheets and geographic north on the moving chart. This
// transform is for drawing and picking only. Route and AP metres stay put.
const RAD = Math.PI / 180;
export function createChartFrame() {
  // The live sheet axes map its local metres to the flight coordinate grid.
  let a = 1, b = 0, c = 0, d = 1, u = 0, v = 0;
  let xx = 1, xz = 0, zx = 0, zz = 1;
  const dx = (x,z) => xx*x + xz*z;
  const dz = (x,z) => zx*x + zz*z;
  const east = (x,z) => a*x + c*z;
  const south = (x,z) => b*x + d*z;
  const heading = angle => {
    const x = Math.sin(angle), z = -Math.cos(angle);
    return Math.atan2(dx(x,z), -dz(x,z));
  };
  return {
    dx,dz,east,south,heading,
    gridX:(x,z)=>dx(x-u,z-v), gridZ:(x,z)=>dz(x-u,z-v),
    routeX:(x,z)=>u+east(x,z), routeZ:(x,z)=>v+south(x,z),
    // Clip in the image's frame. Bounding the screen in route metres
    // before turning it back to local metres made a 45° arrival request
    // four times the visible tile area and evict its own detail tiles.
    bounds(x,z,w,h,axes) {
      if (!axes) {
        const u=Math.abs(a*w)+Math.abs(c*h), v=Math.abs(b*w)+Math.abs(d*h);
        return [x-u,z-v,x+u,z+v];
      }
      const [A,B,C,D,X,Z]=axes, det=A*D-B*C;
      const cx=(D*(x-X)-C*(z-Z))/det, cz=(A*(z-Z)-B*(x-X))/det;
      const u=(Math.abs((D*a-C*b)*w)+Math.abs((D*c-C*d)*h))/Math.abs(det);
      const v=(Math.abs((A*b-B*a)*w)+Math.abs((A*d-B*c)*h))/Math.abs(det);
      return [cx-u,cz-v,cx+u,cz+v];
    },
    // Centre and scale are handled by the caller, here we turn the
    // backing artwork around the same point as every symbol.
    apply(ctx, x, z) {
      if (xx!==1 || zz!==1 || zx || xz)
        ctx.transform(xx,zx,xz,zz,x-dx(x,z),z-dz(x,z));
    },
    set(chart, runways, x, z) {
      let A=1, B=0, C=0, D=1;
      u=v=0;
      if (chart?.fields && chart.axes) {
        [A,B,C,D,u,v]=chart.axes;
      } else if (chart && runways?.headingOffset) {
        const yaw = (runways.headingOffset(x,z)||0)*RAD;
        A=D=Math.cos(yaw);
        C=Math.sin(yaw);
        B=-C;
      }
      const det = A*D-B*C;
      if (!Number.isFinite(det) || Math.abs(det)<1e-6) return this.set(null);
      // Updating for microscopic convergence drift would defeat the
      // whole-pixel pan cache. At 2K this tolerance is less than 0.1 px.
      if (Math.max(Math.abs(A-a),Math.abs(B-b),Math.abs(C-c),Math.abs(D-d))<5e-5) return false;
      a=A; b=B; c=C; d=D;
      xx=d/det; xz=-c/det; zx=-b/det; zz=a/det;
      return true;
    },
  };
}

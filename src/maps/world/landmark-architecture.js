// Construction primitives shared by the surveyed buildings. Coordinates are
// metres. Keep all surfaces in the owning site's indexed vertex-colour buffer.
export const sides=[-1,1];
export const tau=2*Math.PI;
// The complement of a 24-bit sRGB value marks lit glass in the colour baker.
export const glow=rgb=>~rgb;

// Draw on a vertical plane with the given outward unit normal. Positive depth
// projects towards the viewer, positive u is right when facing the wall.
export function wall(x,z,nx=0,nz=1) {
  return (u,y,d=0)=>[x+nz*u+nx*d,y,z-nx*u+nz*d];
}

export function panel(m,p,x,y,w,h,d,col) {
  m.face(col,p(x-w/2,y,d),p(x+w/2,y,d),p(x+w/2,y+h,d),p(x-w/2,y+h,d));
}

// Pitch a roof along a run between two elevations of the same width.
// In the end wall's frame the ridge recedes along -depth.
export function gable(m,p,w,run,eaves,rise,roof,end) {
  const r=w/2, high=eaves+rise;
  for(const side of sides) {
    const a=side>0?-run:0, b=-run-a;
    m.face(roof,p(r*side,eaves,a),p(0,high,a),p(0,high,b),p(r*side,eaves,b));
  }
  if(end!==undefined) {
    m.face(end,p(-r,eaves),p(r,eaves),p(0,high));
    m.face(end,p(r,eaves,-run),p(-r,eaves,-run),p(0,high,-run));
  }
}

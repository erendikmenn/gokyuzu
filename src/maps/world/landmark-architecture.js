// Construction primitives shared by the surveyed buildings. Coordinates are
// metres. Keep all surfaces in the owning site's indexed vertex-colour buffer.
import { ShapeUtils, Vector2, Vector3 } from 'three';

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

// Round structural member along an arbitrary axis. Reserve this for large
// exposed tubes. Cross-bracing can use the cheaper three-sided m.beam.
export function pipe(m,a,b,r,col,n=8,top=r) {
  const u=new Vector3().fromArray(b).sub(new Vector3().fromArray(a)).normalize();
  const v=new Vector3().crossVectors(u,Math.abs(u.y)>.95?new Vector3(1,0,0):new Vector3(0,1,0)).normalize();
  const w=new Vector3().crossVectors(u,v);
  const ring=(p,r)=>Array.from({length:n},(_,i)=>{
    const angle=tau*i/n;
    return new Vector3().fromArray(p).addScaledVector(v,r*Math.cos(angle))
      .addScaledVector(w,r*Math.sin(angle)).toArray();
  });
  const start=ring(a,r);
  m.skin(start,ring(b,top),col);
  for(let i=2;i<n;i++)m.face(col,start[0],start[i],start[i-1]);
}

// A concave footprint needs an actual roof triangulation. The simple fan
// used for convex rings would otherwise bridge light wells and neighbouring lots.
export function prism(m,outline,bottom,top,col,roof=col) {
  const plan=outline.map(([x,z])=>new Vector2(x,z));
  if(!ShapeUtils.isClockWise(plan))plan.reverse();
  const course=y=>plan.map(p=>[p.x,y,p.y]);
  const upper=course(top);
  m.skin(course(bottom),upper,col,false);
  for(const [a,b,c] of ShapeUtils.triangulateShape(plan,[]))m.face(roof,upper[c],upper[b],upper[a]);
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

/** Heading of a wall frame from wall(), for parts turned like the wall. */
export const angle=p=>{
  const a=p(0,0),b=p(0,0,1);
  return Math.atan2(b[0]-a[0],b[2]-a[2]);
};

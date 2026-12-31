// Tiled roofs of East Asian halls, with eaves that rise to the corners.
import { glow, sides, wall } from './landmark-architecture.js';

/** A tiled roof with rising corners. w and d at the eaves, tw and td at the
 * top. With a knee below 1 the ends stop there and carry on as gables.
 * sag   how hollow the slope is, 0 for a flat one
 * tile, seam, ridge    colours of the field, its ribs and the ridge
 * trim, gable, under   colours of the eaves board, the gable wall and the soffit
 * lamp, glowing        light on the eaves board and the soffit after dark */
export function tiled(m,x,z,y,w,d,tw,td,h,{lift=1,knee=1,ribs=0,soffit=.3,sag=.5,n=0,tile,seam,trim,gable,ridge,under,lamp=0xe9a763,glowing=0xd98a4c,crest=knee<1}) {
  const {detail,face,beam}=m, cuts=n||(detail?10:2);
  const levels=knee<1?(detail?[0,knee/2,knee,(1+knee)/2,1]:[0,knee,1]):detail?[0,.5,1]:[0,1];
  const rise=t=>h*((1-sag)*t+sag*t*t);
  for(const s of sides)for(const end of [false,true]) {
    const p=end?wall(x,z,s,0):wall(x,z,0,s);
    const at=(u,t,off=0)=>{
      const a=(w+(tw-w)*Math.min(1,t/knee))/2,b=(d+(td-d)*t)/2;
      return p(u*(end?b:a),y+rise(t)+lift*(1-t)**2*Math.abs(u)**5+off,end?a:b);
    };
    const last=end?levels.filter(t=>t<=knee):levels;
    for(let i=0;i<cuts;i++) {
      const u=2*i/cuts-1,v=2*(i+1)/cuts-1;
      for(let j=1;j<last.length;j++)face(tile,at(u,last[j-1]),at(v,last[j-1]),at(v,last[j]),at(u,last[j]));
      face(m.night?glow(glowing):under,at(v,0,-.5),at(u,0,-.5),at(u,soffit,-.9),at(v,soffit,-.9));
      face(m.night?glow(lamp):trim,at(u,0,-.5),at(v,0,-.5),at(v,0),at(u,0));
    }
    if(!end&&detail)for(const k of sides)for(let j=1;j<last.length;j++)beam(at(k,last[j-1],.1),at(k,last[j],.1),.3,seam);
    if(end&&knee<1) {
      const a=at(-1,knee),b=at(1,knee),c=at(0,1);
      face(gable,a,b,c);
      for(const [e,f] of detail?[[a,c],[b,c],[a,b]]:[[a,c],[b,c]])beam(e,f,.42,trim);
      if(detail)for(const k of [-.5,0,.5]) {
        const foot=at(k,knee);beam(foot,[c[0]+(foot[0]-c[0])*Math.abs(k*2)*.5,foot[1]+(c[1]-foot[1])*(1-Math.abs(k)),c[2]+(foot[2]-c[2])*Math.abs(k*2)*.5],.26,trim);
      }
    }
    if(detail)for(let i=1;i<ribs;i++) {
      const u=2*i/ribs-1,e=.16/(end?d:w);
      for(let j=1;j<last.length;j++)face(seam,at(u-e,last[j-1],.07),at(u+e,last[j-1],.07),at(u+e,last[j],.07),at(u-e,last[j],.07));
    }
  }
  if(crest) {
    m.box(x,y+h-.3,z,tw+.8,1.1,1.1,seam);
    for(const s of sides)m.box(x+s*(tw/2+.1),y+h+.5,z,.9,1.7,1.2,ridge,.3,.5);
  }
}

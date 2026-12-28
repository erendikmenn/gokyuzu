// Use otherwise empty daytime texels of the existing z14 cover array.
// Alpha 32..192 belongs to streets. 224..254 is a shallow signed profile
// from a yard to the wall and into the roof. 255 is untouched terrain.
// The native SF / Türkiye packages, night lamps, water and roads keep all
// of their existing bytes. No second texture, geometry or draw pass.
export function imprintLots(rgba,plans,span,extent,size) {
  if(!rgba||!plans.length||span<=300||size<64)return;
  const pixels=new Uint8Array(rgba);
  const ppm=(size-2)/span,q=(size-2)/extent;
  if(pixels.length!==4*size*size)return;
  const half=size*.5;
  // Small houses vanish first in the radial geometry LOD. Leave a
  // lower-contrast roof trace at the identical location. Fit an oriented
  // rectangle to a compact outline only, never a courtyard or a tower.
  for(let i=0;i<Math.min(plans.length,6800);i++) {
    const h=plans[i];
    if(h.area<38||h.area>1250||h.base>0||h.height>25||h.rings.length!==1||
       h.zone&&h.zone!=='residential')continue;
    const r=h.rings[0],n=r.length-1;
    if(n<3||n>30)continue;
    let len=0,x=0,y=0;
    for(let j=0;j<n;j++) {
      const a=r[j+1].x-r[j].x,b=r[j+1].y-r[j].y,k=a*a+b*b;
      if(k>len){len=k;x=a;y=b;}
    }
    if(!len)continue;
    const unit=1/Math.sqrt(len);
    x*=unit;y*=unit;
    let l=Infinity,t=Infinity,R=-Infinity,B=-Infinity;
    for(let j=0;j<n;j++) {
      const p=r[j],u=p.x*x+p.y*y,v=p.y*x-p.x*y;
      l=Math.min(l,u);R=Math.max(R,u);t=Math.min(t,v);B=Math.max(B,v);
    }
    const w=(R-l)*q*.5,d=(B-t)*q*.5;
    if(Math.min(w,d)<1.7*ppm||4*w*d*.72>h.area*ppm*ppm)continue;
    const cx=1+((R+l)*x-(B+t)*y)*q*.5,cy=1+((R+l)*y+(B+t)*x)*q*.5;
    const yard=4.7+((h.key>>>5)&15)*.29,rad=yard*ppm;
    const ax=Math.abs(x),ay=Math.abs(y);
    const ex=ax*w+ay*d+rad,ey=ay*w+ax*d+rad;
    const a=Math.max(1,Math.floor(cx-ex)),b=Math.min(size-2,Math.floor(cx+ex));
    const start=Math.max(1,Math.floor(cy-ey)),end=Math.min(size-2,Math.floor(cy+ey));
    // Suppress cut-off marks next to an unloaded neighbour while keeping
    // the real road- and water-mask gutters completely intact.
    const border=half-Math.max(Math.abs(cx-half)+ex,Math.abs(cy-half)+ey);
    if(border<1)continue;
    const roof=24+(h.key&7),cushion=Math.max(.85,ppm*1.9),scale=1/Math.max(.5,rad-cushion);
    for(let row=start;row<=end;row++) {
      const dy=row+.5-cy,dx=a+.5-cx;
      let u=x*dx+y*dy,v=x*dy-y*dx,k=4*(row*size+a);
      for(let col=a;col<=b;col++,k+=4,u+=x,v-=y) {
        if(pixels[k]||pixels[k+1]||pixels[k+2]||pixels[k+3]<224)continue;
        const wall=Math.max(Math.abs(u)-w,Math.abs(v)-d);
        if(wall>rad)continue;
        const strength=wall<=-cushion?roof:wall<cushion?
          15+(roof-15)*(.5-.5*wall/cushion):15*(rad-wall)*scale;
        const code=255-Math.round(Math.min(31,strength));
        if(code<pixels[k+3])pixels[k+3]=code;
      }
    }
  }
}

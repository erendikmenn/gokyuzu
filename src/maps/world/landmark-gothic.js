import { glow, panel, tau } from './landmark-architecture.js';

// A pointed opening between two circular arcs. The surround flares out
// from the glass, leaving a shaded reveal when seen obliquely.
export function lancet(m,p,x,y,w,h,glass,trim,lip=.22,steps=2) {
  const r=w/2, spring=y+h-1.45*r, depth=.065;
  const head=(i,t)=>{
    const u=i/steps-1, a=Math.abs(u)*Math.PI/3;
    return p(x+Math.sign(u)*(r+t)*(1-2*Math.cos(Math.PI/3-a)),
      spring+1.45*(r+t)*Math.sin(Math.PI/3-a)/Math.sin(Math.PI/3),depth+t);
  };
  panel(m,p,x,y,w,spring-y,depth,glass);
  const base=p(x,spring,depth);
  for(let i=0;i<steps*2;i++) {
    const a=head(i,0), b=head(i+1,0);
    m.face(glass,base,a,b);
    if(trim) m.face(trim,a,head(i,lip),head(i+1,lip),b);
  }
  if(trim) for(const s of [-1,1]) {
    const a=p(x+s*r,y,depth), b=p(x+s*(r+lip),y,depth+lip);
    const i=s<0?steps*2:0;
    if(s>0)m.face(trim,a,b,head(i,lip),head(i,0));
    else m.face(trim,b,a,head(i,0),head(i,lip));
  }
}

// Concentric stone mouldings and alternating radial lights. Raised spokes
// sit in front of the glass. Tracery is deliberately wider than the leads.
export function rose(m,p,y,r,stone,n=24) {
  const pt=(i,f,d)=>p(r*f*Math.cos(i*tau/n),y+r*f*Math.sin(i*tau/n),d);
  const panes=m.night?[glow(0x627fcd),glow(0xc75649),glow(0xe3b15b),glow(0x7fa5cd)]:
    [0x2e3f57,0x543c48,0x67574c,0x394e65];
  const rim=(i,a,b,d,e,col)=>m.face(col,pt(i,a,d),pt(i,b,e),pt(i+1,b,e),pt(i+1,a,d));
  for(let i=0;i<n;i++) {
    m.face(panes[i%4],p(0,y,.09),pt(i,1,.09),pt(i+1,1,.09));
    rim(i,1,1+.42/r,.09,.51,stone);
    if(!m.detail)continue;
    rim(i,.9,1,.24,.18,0x988974);
    rim(i,.49,.55,.23,.29,stone);
    rim(i,.16,.21,.24,.32,stone);
    const u=i%2?.5:.17;
    m.face(stone,pt(i-.08/u,u,.22),pt(i-.08,.92,.22),pt(i+.08,.92,.22),pt(i+.08/u,u,.22));
    m.face(stone,pt(i,.76,.25),pt(i+.5,.9,.25),pt(i+1,.76,.25),pt(i+.5,.97,.25));
  }
}

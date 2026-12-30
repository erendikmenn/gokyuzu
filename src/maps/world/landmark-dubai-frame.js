// Zabeel Park. The central opening really is empty, including below the
// glass footbridge. Ring fretwork sits proud of the stainless-steel panels.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';

const gold=0xedb751, rim=0xffdc85, edge=0xb77b29, glass=0x335978, shadow=0x85765d;
const light=m=>m.night?glow(0xffbd53):rim;

function fretwork(m,p,length,width,count,colour) {
  // The gold web consists of repeating groups of tangent rings. Work in
  // coordinates along the run so the pattern wraps onto horizontal fascias.
  const step=length/count;
  function loop(x,y,r,n,d) {
    const at=(i,f)=>p(x+r*f*Math.sin(tau*i/n),y+r*f*Math.cos(tau*i/n),d);
    for(let j=0;j<n;j++)m.face(colour,at(j,.8),at(j+1,.8),at(j+1,1),at(j,1));
  }
  for(let i=0;i<count;i++) {
    const s=i%2?1:-1, y=step*(i+.5);
    loop(-width*s*.085,y,step*.524,12,.17);
    loop(width*s*.31,y+step*.19,step*.258,8,.213);
    if(width>6.6)loop(width*s*.301,y-step*.244,step*.189,7,.236);
  }
}

function leg(m,s) {
  const {detail,box,night,beam}=m;
  const x=41.72*s, lip=light(m);
  const base=night?glow(0x84532b):0xd19a48;
  const screen=night?0x633812:rim;
  box(x,9.94,0,9.56,130.06,15.05,base);
  for(const k of sides) {
    const p=wall(x,k*7.525,0,k);
    panel(m,p,0,10,8.48,130,.047,night?glow(0xfcaa40):0xbe843c);
    for(const u of [-4.58,4.58])panel(m,p,u,10,.37,130,.145,lip);
    if(!detail)continue;
    fretwork(m,(u,y,d)=>p(u,y+10,d),130,8.48,25,screen);
    for(let j=1;j<25;j++)panel(m,p,0,10+j*5.2,9.33,.055,.113,edge);
  }
  const q=wall(s*46.5,0,s,0);
  // Glazed lift track between two gilded strips, visible in profile.
  panel(m,q,0,1.87,5.43,146.91,.068,night?glow(0x594539):glass);
  panel(m,q,-5.12,1,4.28,148,.091,gold);
  for(const k of sides)panel(m,q,k*7.31,0,.26,150,.13,lip);
  if(!detail)return;
  for(let j=0;j<44;j++) {
    panel(m,q,0,2+j*3.29,5.4,.096,.15,0x192d36);
    panel(m,q,4.91,2+j*3.29,4.06,.05,.135,edge);
  }
  fretwork(m,(u,y,d)=>q(u+5.07,y+10,d),130,4.22,31,screen);
  const inner=wall(s*36.94,0,-s,0);
  for(let j=-3;j<=3;j++)panel(m,inner,j*2,10,.051,130,.074,edge);
  for(let j=1;j<26;j++)panel(m,inner,0,10+j*5,14.8,.061,.074,edge);
  for(const k of sides) {
    const a=wall(x,k*7.525,0,k);
    beam(a(-4.32,10,.27),a(-4.32,140,.27),.083,edge);
    beam(a(4.32,10,.27),a(4.32,140,.27),.083,edge);
  }
}

function fascia(m,y,top) {
  const {box,face,night,detail,beam}=m;
  const lip=light(m),tone=night?glow(0xa66b30):gold;
  box(0,y,0,93,10,15.06,tone);
  for(const s of sides) {
    const p=wall(0,s*7.53,0,s);
    panel(m,p,0,y+1.23,89.6,7.61,.05,top?night?glow(0x917142):glass:edge);
    panel(m,p,0,y+.27,93,.53,.11,lip);
    panel(m,p,0,y+9.2,93,.51,.11,lip);
    if(!detail)continue;
    // Mitred corners and a clear gallery on the city-facing side.
    for(const k of sides)beam(p(k*46.29,y+(top?9.51:.49),.253),p(k*37,y+(top?.49:9.51),.253),.17,rim);
    if(!top||s>0) {
      fretwork(m,(u,v,d)=>p(v-43.4,y+5.1-u,d),86.8,7.57,17,top?lip:gold);
    } else {
      for(let j=-9;j<10;j++) {
        const x=j*4.41;
        beam(p(x-2.2,y+1.22,.13),p(x,y+8.78,.13),.16,shadow);
        beam(p(x,y+8.78,.13),p(x+2.2,y+1.22,.13),.16,shadow);
      }
    }
  }
  if(!top)return;
  face(edge,...m.rect(0,140,0,73.88,15.06).reverse());
  if(detail)for(let i=-7;i<=7;i++) {
    face(night?glow(0xb5d0d5):glass,...m.rect(4.35*i,139.94,0,4.21,3.61).reverse());
    for(const s of sides)face(gold,...m.rect(4.35*i,139.94,4.67*s,.1,5.01).reverse());
  }
}

export function dubaiFrame(m) {
  m.box(0,-9,0,92.5,9.1,14.87,edge);
  m.box(0,-7,-9.42,11.02,12,4.39,glass);
  fascia(m,0,false);
  fascia(m,140,true);
  for(const s of sides)leg(m,s);
}

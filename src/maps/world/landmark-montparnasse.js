// Tour Maine-Montparnasse, as completed in 1973. The two bowed curtain walls
// stop short of the narrower ends, which fold inwards to a full-height slot.
import { glow, panel, prism, sides, wall } from './landmark-architecture.js';

const bronze=0x4d4440, spandrel=0x302d30, louvre=0x24242a, steel=0xa1a8b0;
const glasses=[0x465160,0x4e596a,0x3f4959], roof=0x5e6163, rim=0x8b8f93;
const storey=3.5, floors=58, ends=26.1;
// Half of the surveyed 39 x 62 m plan. The remainder is its mirror image.
const bow=z=>19.2-2.6*(z/23.1)**2;

function outline(m) {
  const n=m.detail?7:5, at=[];
  const push=(x,z,kind)=>at.push({x,z,kind});
  for(const s of sides) {
    push(-2.1*s,ends*s,'slot');
    push(2.1*s,ends*s,'jamb');
    push(2.5*s,26.85*s,'end');
    push(12.6*s,30.45*s,'flank');
    push(15.7*s,23.1*s,'jamb');
    for(let i=0;i<n;i++) {
      const z=23.1*(1-2*i/n);
      push(bow(z)*s,z*s,'bow');
    }
    push(bow(23.1)*s,-23.1*s,'jamb');
    push(15.7*s,-23.1*s,'flank');
    push(12.6*s,-30.45*s,'end');
    push(2.5*s,-26.85*s,'jamb');
  }
  return at;
}

function curtain(m,p,w,index,panes) {
  const {detail,night}=m;
  const step=detail?1:3, h=storey*step;
  for(let j=0;j<floors;j+=step) {
    const y=j*storey, top=Math.min(floors*storey,y+h), plant=j===15;
    const sill=y+(top-y)*.36;
    if(plant) {
      panel(m,p,0,y,w,top-y,0,louvre);
      continue;
    }
    panel(m,p,0,y,w,sill-y,0,spandrel);
    for(let i=0;i<panes;i++) {
      // Whole tenancies stay lit, so neighbouring panes share an office.
      const seed=(j*31+index*17+(i>>1)*7+(j>>2)*13)%29;
      const lit=night&&seed<(j>54?20:6);
      panel(m,p,w*((i+.5)/panes-.5),sill,w/panes,top-sill,0,
        lit?glow(seed%2?0xe8c58c:0xb9c0bb):glasses[(index+i+j*2)%3]);
    }
  }
}

// Folded metal casing over the outer columns. It runs unbroken to the crown.
// The north pavilion and the low western range adjoin the glass directly, so
// the columns there rise from their roofs.
function casing(m,p,u,w,d,top,col=steel) {
  const [x,,z]=p(u,0), foot=z<-25?15.3:x<-17?4.3:0;
  const {face,detail}=m;
  const at=detail?[[-w,0],[-w*.7,d*.8],[w*.7,d*.8],[w,0]]:[[-w,0],[0,d],[w,0]];
  for(let i=1;i<at.length;i++) {
    const [a,b]=at[i-1],[c,e]=at[i];
    face(col,p(u+a,foot,b),p(u+c,foot,e),p(u+c,top,e),p(u+a,top,b));
  }
}

export function montparnasse(m) {
  const {detail,box,night}=m;
  const ring=outline(m), top=floors*storey, blue=night?glow(0x2a4bc4):steel;
  prism(m,ring.map(p=>[p.x,p.z]),-11,0,roof);
  let index=0;
  for(let i=0;i<ring.length;i++) {
    const a=ring[i],b=ring[(i+1)%ring.length];
    const w=Math.hypot(b.x-a.x,b.z-a.z);
    const p=wall((a.x+b.x)/2,(a.z+b.z)/2,(a.z-b.z)/w,(b.x-a.x)/w);
    if(a.kind==='jamb') panel(m,p,0,0,w,top,0,bronze);
    else if(a.kind==='slot') {
      for(let j=0;j<(detail?29:7);j++) {
        const h=top/(detail?29:7);
        panel(m,p,0,j*h,w,h*.8,0,louvre);
        panel(m,p,0,(j+.8)*h,w,h*.2,0,bronze);
      }
    } else {
      const bowed=a.kind==='bow', panes=detail?bowed?3:2:1;
      curtain(m,p,w,index++,panes);
      const bars=detail?bowed?5:6:0;
      for(let k=1;k<bars;k++)panel(m,p,w*(k/bars-.5),0,.17,top,.09,bronze);
      if(bowed) {
        casing(m,p,-w/2,.52,.72,top+4.2);
        if(b.kind==='jamb')casing(m,p,w/2-.5,.52,.72,top+4.2);
      } else for(const [q,u] of [[a,-w/2+.65],[b,w/2-.65]]) {
        // The two edges beside each slot carry the blue night outline.
        casing(m,p,u,.6,.68,top+4.2,Math.abs(q.x)<3?blue:steel);
      }
    }
    // Plant and viewing storeys above the offices, inside a light coping.
    panel(m,p,0,top,w,3.35,0,louvre);
    panel(m,p,0,top+3.35,w,.85,.05,rim);
  }
  prism(m,ring.map(p=>[p.x*.992,p.z*.992]),top+3.1,top+3.3,louvre,roof);
  // Open terrace, with the former helipad raised in the middle.
  prism(m,[[-9.6,18.5],[9.6,18.5],[12.4,0],[9.6,-18.5],[-9.6,-18.5],[-12.4,0]],top+3.2,top+6.05,rim,roof);
  box(0,top+6,-6.4,7.2,.95,10.4,steel);
  if(!detail)return;
  for(const s of sides) {
    for(const z of [-13,0,13])box(s*14.6,top+3.25,z,2.4,1.7,5.6,bronze);
    // Glass wind screens around the panorama.
    for(let i=0;i<6;i++)
      panel(m,wall(s*8.8,(i-2.5)*5.4,s,0),0,top+6.05,5.1,.92,0,glasses[1]);
    panel(m,wall(0,s*17.6,0,s),0,top+6.05,17.4,.92,0,glasses[1]);
  }
}

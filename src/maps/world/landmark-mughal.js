// Mughal tombs and mosques, and the parts they share: pointed portals in a
// raised frame, bulbous marble domes on a drum, and small domed kiosks.
import { glow, panel, prism, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';
import { ogive } from './landmark-ottoman.js';

export const marble=0xece7dc, redstone=0xa8543c, rust=0x8c4231, cream=0xd9c19a;
export const gilded=m=>m.night?glow(0xf4c060):0xd9a743;
const recess=m=>m.night?glow(0xb98246):0x6f6258;
const shaded=m=>m.night?glow(0xb98246):0xa79d90;

/** Bulbous dome with a lotus cap and a gilt finial. h: from the springing
 * to the cap, tip: length of the finial. */
export function onion(m,x,y,z,r,h,col,{n=m.detail?24:10,tip=h*.35,lotus=0xe9dfc8,swell=1.09}={}) {
  const small=m.detail?n<12:n<8;
  const shape=m.detail&&!small?[[0,.95],[.07,1.01],[.17,swell],[.29,swell*.995],[.42,swell*.94],[.54,.89],[.65,.72],[.75,.53],[.84,.35],[.92,.2]]:
    small&&!m.detail?[[0,.95],[.32,swell],[.68,.66]]:[[0,.95],[.2,swell],[.45,swell*.93],[.68,.66],[.9,.22]];
  const s=shape.map(([t,k])=>[y+h*t,r*k,col]);
  if(!small)s.push([y+h*.925,r*.27,lotus]);
  s.push([y+h,r*.05,lotus]);
  lathe(m,x,z,s,n,false);
  const gold=gilded(m),a=y+h*.97;
  if(m.detail&&!small)lathe(m,x,z,[[a,tip*.045],[a+tip*.16,tip*.11,gold],[a+tip*.3,tip*.035,gold],[a+tip*.42,tip*.085,gold],[a+tip*.54,tip*.028,gold],[a+tip,tip*.008,gold]],6);
  else if(m.detail||!small)m.tower(x,a,z,tip*.07,tip,.02,gold,m.detail?4:3);
}

/** Domed kiosk on slender posts. r: radius of the posts, h: to the eaves. */
export function chhatri(m,x,y,z,r,h,post,dome=post,{n=8,rise=r*1.15,tip=r*.6,lotus}={}) {
  const {detail}=m,k=r<2.2?4:n;
  if(detail)for(let i=0;i<k;i++) {
    const a=(i+.5)*tau/k,w=r*(k>4?.17:.24),q=(o)=>[x+r*.88*Math.sin(a)+o[0]*w/2,o[1],z+r*.88*Math.cos(a)+o[2]*w/2];
    const foot=y=>[[-1,y,1],[1,y,1],[1,y,-1],[-1,y,-1]].map(q);
    m.skin(foot(y),foot(y+h),post,false);
  } else m.skin(m.rect(x,y,z,r*1.1,r*1.1),m.rect(x,y+h,z,r*1.1,r*1.1),post,false);
  const c=detail?(r<2.2?8:n):5;
  lathe(m,x,z,detail?[[y+h,r*.9],[y+h-r*.07,r*1.36,post],[y+h+r*.06,r*1.36,post],[y+h+r*.26,r*.94,post]]:[[y+h-r*.05,r*1.36],[y+h+r*.26,r*.94,post]],c,false);
  onion(m,x,y+h+r*.26,z,r*.88,rise,dome,{n:detail?(r<2.2?8:12):5,tip,lotus});
}

/** Pointed portal in a rectangular frame that stands proud of the wall.
 * inner: colour of the back wall. */
export function portal(m,p,u,y,w,h,d,frame,{band=.14,trim=marble,inner=recess(m),door}={}) {
  panel(m,p,u,y,w,h,d,frame);
  const aw=w*(1-2*band),ah=h*(1-band*w/h*1.15);
  if(m.detail) {
    ogive(m,p,u,y,aw+w*.05,ah+w*.035,d+.05,trim);
    // Bands of inlay down both jambs and across the head.
    for(const s of sides)panel(m,p,u+s*w*(.5-band*.32),y+h*.03,w*band*.2,h*.92,d+.05,trim);
    panel(m,p,u,y+h*(1-.05),w*.94,h*.018,d+.05,trim);
  }
  ogive(m,p,u,y,aw,ah,d+.1,inner);
  if(!m.detail)return;
  // The half vault is lit from the front: a paler back wall with its door.
  ogive(m,p,u,y,aw*.62,ah*.74,d+.15,door??frame);
  ogive(m,p,u,y,aw*.34,ah*.42,d+.2,m.night?glow(0xf0b765):0x3a322c);
}

const octagon=(w,c,x=0,z=0,d=w)=>[[-w/2,d/2-c],[-w/2+c,d/2],[w/2-c,d/2],[w/2,d/2-c],[w/2,c-d/2],[w/2-c,-d/2],[c-w/2,-d/2],[-w/2,c-d/2]].map(([u,v])=>[x+u,z+v]);
const quarter=(i,r)=>{const a=i*tau/4;return wall(Math.round(Math.sin(a))*r,Math.round(Math.cos(a))*r,Math.round(Math.sin(a)),Math.round(Math.cos(a)));};

/** Battlement of pointed merlons along a wall. */
function merlons(m,p,w,y,h,col) {
  if(!m.detail)return;
  const n=Math.round(w/(h*1.1)),s=w/n;
  for(let i=0;i<n;i++) {
    const u=(i+.5)*s-w/2;
    m.face(col,p(u-s*.38,y),p(u+s*.38,y),p(u+s*.38,y+h*.5),p(u,y+h));
    m.face(col,p(u-s*.38,y),p(u,y+h),p(u-s*.38,y+h*.5));
  }
}

// The Taj Mahal: the tomb on its plinth between four minarets, with the
// mosque to the west and its answer, the jawab, to the east.
export function tajMahal(m) {
  const {detail,box}=m,grey=0xd8d2c6,line=0x8f877d;
  m.floodlight(0xfff0d8,(code,x,y)=>.62-.0016*Math.max(0,y));
  const f=5.7;
  // A paved step around the plinth, and the stairs of the garden side.
  box(0,-8,0,99,8.6,99,0xc9b7a4);
  box(0,-8,0,95.4,8+f,95.4,marble);
  box(0,-8,49.4,19,8+f*.55,4.4,marble);
  if(detail)for(let i=0;i<4;i++) {
    const p=quarter(i,47.7);
    for(let j=0;j<19;j++)ogive(m,p,(j-9)*4.7,.7,3.3,4,.06,grey);
    panel(m,p,0,f-.55,95.4,.4,.12,grey);
  }
  prism(m,octagon(56.4,7.4),f,f+22.3,marble);
  prism(m,octagon(57,7.5),f+21.6,f+22.4,grey);
  for(let i=0;i<4;i++) {
    const p=quarter(i,28.2),a=i*tau/4;
    // The great portal rises above the parapet.
    const P=quarter(i,29.4);
    box(29*Math.sin(a)*.93,f,29*Math.cos(a)*.93,i%2?5:20.6,28.4,i%2?20.6:5,marble);
    portal(m,P,0,f,20.2,28,.1,marble,{band:.16,trim:line,door:grey,inner:shaded(m)});
    for(const s of sides) {
      for(const y of [0,10.9])portal(m,p,s*15.6,f+y+.4,8.4,10.2,.12,marble,{band:.15,trim:line,door:grey,inner:shaded(m)});
      if(detail) {
        // Slender shafts flank the portal and end in buds above the roof.
        const q=P(s*10.3,0);
        lathe(m,q[0],q[2],[[f,.5],[f+31.6,.42,marble],[f+31.8,.75,grey],[f+33.4,.1,marble]],6);
      }
    }
    const c=a+tau/8,q=(56.4-7.4)/Math.SQRT2;
    const D=wall(q*Math.sin(c),q*Math.cos(c),Math.sin(c),Math.cos(c));
    for(const y of [0,10.9])portal(m,D,0,f+y+.4,8.6,10.2,.12,marble,{band:.15,trim:line,door:grey,inner:shaded(m)});
    merlons(m,p,41,f+22.4,.9,marble);
    chhatri(m,16.9*Math.sign(Math.sin(c)),f+22.4,16.9*Math.sign(Math.cos(c)),4.6,6.1,marble,marble,{rise:6,tip:2.4});
    // Minarets of three stages, set at the corners of the plinth.
    const x=48.6*Math.sign(Math.sin(c)),z=48.6*Math.sign(Math.cos(c)),g=grey;
    lathe(m,x,z,!detail?[[f-3,4.3],[f+.4,4.3,marble],[f+.4,2.95,marble],[f+34.6,2,marble],[f+34.9,3,g],[f+35.8,3,g]]:[[-8,4.3],[f+.4,4.3,marble],[f+.4,2.95,marble],[f+12,2.7,marble],[f+12.3,3.7,g],[f+13.2,3.7,g],[f+13.2,2.55,marble],[f+24.2,2.32,marble],
      [f+24.5,3.3,g],[f+25.4,3.3,g],[f+25.4,2.2,marble],[f+34.6,2,marble],[f+34.9,3,g],[f+35.8,3,g]],detail?12:5);
    chhatri(m,x,f+35.8,z,1.85,2.5,marble,marble,{rise:2.5,tip:1.3});
  }
  // Drum, dome and finial: 73 m above the garden.
  const n=detail?36:14;
  lathe(m,0,0,[[f+22.4,14.6],[f+23.2,14.6,marble],[f+23.2,13.9,grey],[f+30.4,13.9,marble],[f+30.8,14.3,line],[f+31.6,14.3,grey]],n,false);
  onion(m,0,f+31.6,0,14.1,24.4,marble,{n,tip:11.4,swell:1.07});
  for(const s of sides) {
    // Red sandstone with three marble domes, its portal turned to the tomb.
    const x=s*138.4,p=wall(x-s*11.5,0,-s,0),back=wall(x+s*11.5,0,s,0);
    prism(m,[[-19,-41.5],[19,-41.5],[19,41.5],[-19,41.5]].map(([x,z])=>[s*137+x,1+z]),-8,1.4,rust,0xb5745a);
    box(x,1.4,0,23,14.4,55.4,redstone);
    box(x,15.4,0,23.5,.7,56,marble);
    box(x-s*9.9,1.4,0,4.4,19.6,14.4,redstone);
    portal(m,wall(x-s*12.1,0,-s,0),0,1.4,14,19.2,.1,redstone,{door:cream});
    for(const t of sides) {
      portal(m,p,t*17.4,1.4,11.4,12.6,.1,redstone,{door:cream});
      if(detail)for(const u of sides)chhatri(m,x+u*10.4,16.1,t*26.4,2,3,redstone,marble,{rise:2.3,tip:1});
      lathe(m,x,t*17.6,[[15.8,5.1],[19,5.1,marble]],detail?16:8,false);
      onion(m,x,19,t*17.6,5.1,7.4,marble,{n:detail?16:8,tip:2.6});
      if(detail)for(let j=0;j<3;j++)ogive(m,back,t*(7+j*7.8),3,4,8,.08,rust);
    }
    lathe(m,x,0,[[15.8,6.4],[20.4,6.4,marble]],detail?18:8,false);
    onion(m,x,20.4,0,6.4,9.4,marble,{n:detail?18:8,tip:3.2});
  }
}

// Humayun's Tomb: four octagonal corner towers joined by deep portals on a
// vaulted terrace, red sandstone lined with white marble.
export function humayun(m) {
  const {detail,box}=m,f=6.8;
  m.floodlight(0xffd6a0,(code,x,y)=>.52-.003*Math.max(0,y));
  prism(m,octagon(97,3.4),-6,f,redstone,0xb9785c);
  for(let i=0;i<4;i++) {
    const p=quarter(i,48.5);
    if(detail) {
      for(let j=-8;j<=8;j++) {
        ogive(m,p,j*5.35,.6,4,5,.06,marble);ogive(m,p,j*5.35,.6,3.4,4.6,.11,j?rust:0x3b302a);
      }
      panel(m,p,0,f-.6,90,.35,.12,marble);
    } else panel(m,p,0,.8,86,4.2,.06,rust);
  }
  box(0,f,0,33,14.4,33,redstone);
  for(let i=0;i<4;i++) {
    const a=i*tau/4+tau/8,x=14.9*Math.sign(Math.sin(a)),z=14.9*Math.sign(Math.cos(a));
    prism(m,octagon(20.2,5.4,x,z),f,f+13.6,redstone);
    prism(m,octagon(20.9,5.6,x,z),f+13.6,f+14.3,marble);
    chhatri(m,x,f+14.3,z,3.5,4,redstone,marble,{rise:3.8,tip:1.6});
    const c=Math.sin(a)>0?1:-1,d=Math.cos(a)>0?1:-1;
    for(const [q,t] of [[wall(x,z+d*10.1,0,d),9.2],[wall(x+c*10.1,z,c,0),9.2],[wall(x+c*7.4,z+d*7.4,c*Math.SQRT1_2,d*Math.SQRT1_2),6.9]])
      if(!detail)panel(m,q,0,f+1,t*.6,11,.1,rust);
      else for(const y of [0,6.7])portal(m,q,0,f+y+.3,t,6.2,.1,redstone,{door:cream});
    // The middle portal stands between the towers and above them.
    const p=quarter(i,19.6),b=i*tau/4;
    box(17*Math.sin(b),f,17*Math.cos(b),i%2?5.2:16.4,18.6,i%2?16.4:5.2,redstone);
    portal(m,p,0,f,14.4,18.2,.1,redstone,{band:.13,door:cream});
    for(const s of sides) {
      const e=wall(17*Math.sin(b),17*Math.cos(b),Math.sin(b),Math.cos(b))(s*6.7,0);
      chhatri(m,e[0],f+18.6,e[2],1.25,2,redstone,marble,{rise:1.5,tip:.9});
    }
  }
  const n=detail?28:12;
  lathe(m,0,0,[[f+14,12.1],[f+15,12.1,marble],[f+15,11.7,redstone],[f+20.4,11.7,redstone],[f+20.7,12.1,marble],[f+21.4,12.1,marble]],n,false);
  if(detail)for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16,p=wall(0,0,Math.sin(a),Math.cos(a));
    ogive(m,p,0,f+16,2.3,3.9,11.75,marble);ogive(m,p,0,f+16.2,1.5,3.1,11.8,m.night?glow(0xe5aa58):0x4d4038);
  }
  onion(m,0,f+21.4,0,11.9,14.2,marble,{n,tip:5.2,swell:1.03});
}

// The congregational mosque of Shahjahanabad. The hall faces east (+X)
// across the court, whose floor lies nine metres above the streets.
export function jamaMasjid(m) {
  const {detail,box}=m,f=9.4;
  m.floodlight(0xffd7a2,(code,x,y)=>.5-.003*Math.max(0,y));
  prism(m,[[-58.5,-59.5],[58.5,-59.5],[58.5,59.5],[-58.5,59.5]],-8,f,rust,0xb9785f);
  const stripe=(x,z,h)=>{
    // Minarets of red sandstone striped lengthwise with marble.
    const n=detail?12:6,s=[[f,2.9]];
    let r=2.75;
    for(const y of [.36,.67,.97]) {
      s.push([f+h*y,r-.3,redstone],[f+h*y+.4,r+.75,marble],[f+h*y+1.2,r+.75,marble],[f+h*y+1.2,r-.36,marble]);r-=.36;
    }
    lathe(m,x,z,s,n);
    if(detail)for(let i=0;i<12;i+=2)for(const [a,b,k] of [[0,.36,2.8],[.375,.67,2.42]]) {
      const t=(i+.5)*tau/12,p=wall(x,z,Math.sin(t),Math.cos(t));
      m.face(marble,p(-.35,f+h*a+1.3,k),p(.35,f+h*a+1.3,k),p(.3,f+h*b,k-.18),p(-.3,f+h*b,k-.18));
    }
    chhatri(m,x,f+h*.97+1.2,z,1.75,2.6,marble,marble,{rise:2.3,tip:1.2});
  };
  // Prayer hall: eleven bays, the middle one a portal of twice the height.
  const z0=1.2,x=-46.4,front=wall(x+12.6,z0,1,0),back=wall(x-12.6,z0,-1,0);
  box(x,f,z0,25.2,11.6,62,redstone);
  box(x,f+11.6,z0,25.8,.7,62.6,marble);
  box(x+10.4,f,z0,6,18.4,16.6,redstone);
  portal(m,wall(x+13.5,z0,1,0),0,f,16.2,18.2,.1,marble,{band:.17,trim:rust,door:cream});
  for(const s of sides) {
    for(let j=0;j<(detail?5:2);j++) {
      const w=detail?4.4:11;
      portal(m,front,s*((detail?11.6:14.6)+j*(detail?4.55:11.4)),f,w,10.6,.1,redstone,{trim:marble,door:cream});
    }
    if(detail)for(let j=0;j<6;j++)ogive(m,back,s*(2.6+j*5),f+1.2,2.8,7,.08,rust);
    for(const u of sides)chhatri(m,x+u*11,f+12.3,z0+s*29.6,1.5,2.1,redstone,marble,{rise:1.7,tip:.8});
    stripe(x+10,z0+s*33.2,34.2);
    // Marble domes with thin lines of black stone.
    dome(x-1.4,z0+s*20.6,5.7,f+12.3,3.4,9.6);
  }
  function dome(X,Z,r,y,h,rise) {
    const n=detail?24:10;
    lathe(m,X,Z,[[y,r],[y+h,r,redstone],[y+h+.4,r*1.05,marble]],n,false);
    onion(m,X,y+h+.4,Z,r,rise,marble,{n,tip:rise*.36});
    if(detail)for(let i=0;i<12;i++) {
      const a=(i+.5)*tau/12,at=(t,k)=>[X+r*k*Math.sin(a),y+h+.4+rise*t,Z+r*k*Math.cos(a)];
      const q=[[.02,.97],[.17,1.09],[.29,1.085],[.42,1.025],[.54,.89],[.65,.72],[.84,.35]];
      for(let j=1;j<q.length;j++)m.beam(at(...q[j-1]),at(...q[j]),.09,0x5a5450);
    }
  }
  dome(x-1.4,z0,8.7,f+12.3,5,14.6);
  // Open arcades around the court and three gates above their stairs.
  const side=[[1,57,0,1,0,119,5.4],[0,4.5,-57,0,-1,105,5.4],[0,4.5,57,0,1,105,5.4]];
  for(const [,X,Z,u,v,w,d] of side) {
    box(X-u*2.7,f,Z-v*2.7,u?d:w,6.2,u?w:d,redstone);
    box(X-u*2.7,f+6.2,Z-v*2.7,u?d+.5:w,.5,u?w:d+.5,cream);
    const out=wall(X,Z,u,v),ins=wall(X-u*5.4,Z-v*5.4,-u,-v),n=detail?Math.round(w/4.6):4;
    for(let j=0;j<n;j++) {
      const s=(j+.5)*w/n-w/2;
      if(Math.abs(s)<(u?13:9)&&detail)continue;
      if(u===0&&s*v<-40&&detail)continue;
      const bay=detail?ogive:panel;
      bay(m,out,s,f+.4,w/n*.7,5,.08,m.night?glow(0x8d5a30):0x4e362d);
      bay(m,ins,s,f+.1,w/n*.7,5.2,.08,m.night?glow(0x9b6737):0x4e362d);
    }
    // Gate and steps.
    const g=u?25:15.4,h=u?14.4:11.4;
    box(X-u*3,f,u?.8:Z-v*3,u?10:g,h,u?g:10,redstone);
    const q=u?wall(X+2,.8,1,0):wall(X,Z+v*2,0,v);
    portal(m,q,0,f,g*.62,h-.3,.1,redstone,{door:cream});
    for(const s of sides) {
      panel(m,q,s*g*.41,f+1,g*.12,h*.7,.06,cream);
      const e=q(s*g*.44,0,-1.2);
      chhatri(m,e[0],f+h,e[2],1.2,1.8,redstone,marble,{rise:1.4,tip:.7});
    }
    if(detail)for(let j=0;j<7;j++) {
      const e=q((j-3)*g*.115,0,-1);
      onion(m,e[0],f+h,e[2],.75,1.3,marble,{n:6,tip:.5});
    }
    const rows=detail?9:3,wide=u?33:27;
    for(let j=0;j<rows;j++) {
      const run=13*(1-j/rows),y=f*(j+1)/rows-.05;
      box(u?X+run/2:X,-8,u?.8:Z+v*run/2,u?run:wide,8+y,u?wide:run,j%2?0xb0644a:0xa65a43);
    }
  }
  for(const s of sides)for(const u of [-45,54.3])chhatri(m,u,f+6.7,s*54.3,1.9,2.6,redstone,marble,{rise:2.2,tip:1});
  // Ablution tank in the middle of the court.
  box(8,f,1,17,.5,15,marble);
  box(8,f+.5,1,15,.06,13,0x4f7f86);
}

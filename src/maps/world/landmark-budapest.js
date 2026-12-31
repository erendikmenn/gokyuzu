// Budapest: Parliament, Buda Castle, Chain Bridge, Saint Stephen's Basilica,
// Matthias Church with the Fishermen's Bastion. Axes and heights:
// docs/map/world-landmarks.md.
import { angle, block, column, figure, flag, gilt, glow, hip, lancet, lathe, pane, panel, ridged, shell, sides, spire, tau, wall, walls, wash, windows, zigzag } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';
import { rose } from './landmark-gothic.js';

const dark=0x2d3035, copper=0x7fae99, trim=0xa6cbbb;

// The river front is at -Z. Two equal chambers stand on either side of the
// dome, the wing towards the square is at +Z.
export function hungarianParliament(m) {
  const {box,beam,detail}=m, gold=gilt(m), stone=0xd9d0ba, edge=0xeee8d8, roof=0x6e5a52, red=0x8a4a3e;
  wash(m,[dark,roof,red],.8,0xffe4b0,.0022);
  const rows=detail?[[2,4.4],[9,5.6],[17.6,5.4]]:[[3,16]];
  // Plain finials, the building has hundreds of them.
  const pin=(x,z,y,r,h)=>m.tower(x,y,z,r,h,.05,edge,4);
  const pins=(x,z,w,d,y,h,n)=>{
    if(!detail)return;
    walls(x,z,w,d).forEach(([p,len],i)=>{
      const k=Math.max(1,Math.round(len/n));
      for(let j=0;j<k;j++){const q=p((j+.5)*len/k-len/2,0,-.2);pin(q[0],q[2],y,.42,h);}
    });
  };
  const wing=(x,z,w,d,h,rise,axis,only,o={})=>{
    block(m,x,z,w,d,-4,h,stone,{rows,bay:detail?5.5:7,size:.44,cornice:edge,out:.5,only,...o});
    ridged(m,x,z,(axis==='x'?w:d)+.4,(axis==='x'?d:w)+.4,h,rise,axis,roof,{end:stone,...o});
  };
  // Long wings around the light courts.
  for(const s of sides) {
    wing(s*63,-16.6,88,12.6,26,6,'x',[2]);
    wing(s*63,16,88,12,26,6,'x',[0]);
    wing(s*32,0,24,12,26,11,'x',[]);
    block(m,s*28,0,8,28,-4,25,stone,{});
    // Pavilion at each end.
    block(m,s*114.7,-.3,24.4,64.6,-4,30,stone,{rows,bay:detail?5.8:9,size:.42,cornice:edge,out:.6});
    ridged(m,s*114.7,-.3,65,24.8,30,7,'z',roof,{a:9,b:9});
    wing(s*117,0,31,14.8,33,7,'x',[0,1,2,3],{end:stone});
    for(const z of [-29.8,29.2])for(const k of sides) {
      const x=s*114.7+k*10.2;
      box(x,26,z,5,11,5,stone);
      hip(m,x,z,5.6,5.6,37,8,roof,2.6);
    }
    pins(s*114.7,-.3,24.4,64.6,30,5,6);
    // Chamber with its steep roof and four corner turrets.
    block(m,s*60.4,0,29.8,29.6,-4,38,stone,{rows:[[29,6]],bay:5,size:.5,shape:'pointed',trim:edge,lip:.25,cornice:edge,out:.5});
    hip(m,s*60.4,0,30.4,30.2,38,12,roof,9.5);
    if(detail)box(s*60.4,50,0,11,1,10,roof);
    for(const a of sides)for(const b of sides) {
      const x=s*60.4+a*13.2,z=b*13.2;
      lathe(m,x,z,[[24,2.6],[44,2.5,stone],[44.6,3,edge],[45.2,2.9,edge]],detail?8:4);
      spire(m,x,z,45.2,2.7,14,roof,detail?8:4,gold);
    }
    // Slender towers beside the middle of the river front.
    const x=s*20.4,z=-33.4;
    box(x,-4,z,8.4,40,8.4,stone);
    for(const [p] of walls(x,z,8.4,8.4))for(const y of detail?[3,12,22]:[12])if(detail)lancet(m,p,0,y,2.6,6.6,pane(m,p,0,y,dark),edge,.3,2);
      else panel(m,p,0,y,2.6,5.8,.12,dark);
    lathe(m,x,z,[[36,3.8],[46,3.6,stone],[46.6,4.2,edge],[47.4,4,edge]],8);
    if(detail)for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8,p=wall(x+3.4*Math.sin(a),z+3.4*Math.cos(a),Math.sin(a),Math.cos(a));
      lancet(m,p,0,37.6,1.6,7,dark,edge,.2,2);
    }
    for(const a of sides)for(const b of sides)if(detail)pin(x+a*3.7,z+b*3.7,35.6,.8,10);
    spire(m,x,z,47.4,3.5,19.4,stone,8,gold);
  }
  wing(0,-31,35,12.6,28,6,'x',[2]);
  block(m,0,-20,40,12,-4,26,stone,{});
  pins(0,-31,35,12.6,28,5,6);
  // Terrace and arcade along the Danube.
  box(0,-4,-39.4,54,8.6,4.4,edge);
  if(detail)for(const s of sides)for(let i=0;i<12;i++)box(s*(29+i*6),-4,-23.4,1.1,30,1.2,edge,.8,.7);
  if(detail)for(let i=-5;i<=5;i++)lancet(m,wall(i*4.6,-41.6,0,-1),0,-2,3.2,6,dark);
  if(detail)for(const s of sides)for(let i=0;i<17;i++)pin(s*(22+i*5.2),-22.6,26,.42,5);
  // The sixteen-sided hall and its dome.
  const n=16;
  lathe(m,0,0,[[-4,18],[27,18,stone],[27.6,18.6,edge],[28.4,18.4,edge],[31,14,roof]],n);
  lathe(m,0,0,[[28,12.8],[46,12.8,stone],[46.6,13.4,edge],[47.6,13.2,edge]],n);
  for(let i=0;i<n;i++) {
    const a=(i+.5)*tau/n,s=Math.sin(a),c=Math.cos(a),p=wall(12.55*s,12.55*c,s,c);
    if(detail)lancet(m,p,0,33,2.9,11.4,pane(m,p,i,33),edge,.3,2);
    else if(i%2)panel(m,p,0,33,3,9.6,.12,pane(m,p,i,33));
    const b=i*tau/n,u=Math.sin(b),v=Math.cos(b);
    if(detail||i%4===1) {
      m.beam([18*u,31,18*v],[13*u,42,13*v],.55,edge);
      m.tower(18*u,20,18*v,1.1,17,.8,stone,4);
      if(detail)pin(18*u,18*v,37,1,8);
    }
    if(detail)pin(13*u,13*v,47.4,.7,8.6);
  }
  const dome=[[47.6,12.2],[52,12,red],[57,11,red],[62,9,red],[66.4,6.4,red],[69.4,4,red],[71,2.6,red]];
  lathe(m,0,0,dome,detail?n:8);
  if(detail)for(let i=0;i<n;i++)for(let j=1;j<dome.length;j++) {
    const a=i*tau/n,at=([y,r])=>[(r+.08)*Math.sin(a),y,(r+.08)*Math.cos(a)];
    beam(at(dome[j-1]),at(dome[j]),.26,gold);
  }
  lathe(m,0,0,[[70.6,3],[71.4,3.1,edge],[78,2.6,stone],[78.6,3.2,edge],[79.4,3,edge],[91.6,.4,red],[92.2,.9,gold],[93.2,.7,gold],[96,.06,gold]],8);
  if(detail)for(let i=0;i<8;i++){const a=i*tau/8;spire(m,3.2*Math.sin(a),3.2*Math.cos(a),78.6,.4,5,edge,4,gold);}
  // Wing towards Kossuth Square with the main entrance.
  for(const s of sides) {
    wing(s*25.8,41,12.4,36,26,5,'z',[s>0?1:3]);
    block(m,s*20,24,16,10,-4,26,stone,{});
    box(s*32.2,-4,24,5.6,47,5.6,stone);
    hip(m,s*32.2,24,6.2,6.2,43,9,roof,2.9);
    block(m,s*35.8,67.6,7,15.8,-4,33,stone,{rows,bay:5,size:.42,trim:edge,cornice:edge,only:[0,1,3]});
    hip(m,s*35.8,67.6,7.6,16.4,33,8,roof,3.6);
    block(m,s*11.2,73,6.6,15.6,-4,37,stone,{rows:[[14,7],[26,7]],bay:5,size:.4,shape:'pointed',trim:edge,cornice:edge,only:[0,1,3]});
    hip(m,s*11.2,73,7.2,16.2,37,9,roof,3.4);
  }
  wing(0,43.5,17,34,29,8,'z',[]);
  wing(0,67,78,15.6,29,6,'x',[0]);
  block(m,0,72.6,17,15.8,-4,33,stone,{});
  ridged(m,0,72.6,16,17,33,7,'z',roof,{end:stone});
  const door=wall(0,80.5,0,1);
  if(detail) {
    for(const u of [-5,0,5])lancet(m,door,u,3,3.6,9,dark,edge,.4,2);
    rose(m,door,22,3.6,edge,16);
    for(let i=0;i<4;i++)box(0,-4,82+i*1.4,24,7-i*1.1,1.4,edge);
    for(const s of sides)flag(m,s*16,42,74,[0xc23a34,0xf2f1ec,0x3f7a4c],4,2.6);
  } else {panel(m,door,0,3,12,8,.12,dark);panel(m,door,0,19,6,6,.12,dark);}
}

// The Danube is at -Z, the palace runs north to south along X.
export function budaCastle(m) {
  const {box,detail}=m, gold=gilt(m), stone=0xcfc4aa, edge=0xe4dcc6, roof=0x66706c;
  wash(m,[dark,roof,copper],.75,0xffe0a8,.002);
  const rows=[[2,3.6],[8.6,3.4],[14.6,4.6],[21.8,2.8]];
  // Corners as in the survey: x to the river, z to the south.
  const part=(x0,x1,z0,z1,h,only,axis,rise=6.4,o={})=>{
    const x=(z0+z1)/2-5,z=4-(x0+x1)/2,w=z1-z0,d=x1-x0,high=axis==='x'?w:d,wide=axis==='x'?d:w;
    block(m,x,z,w,d,-16,h,stone,{rows,bay:5.4,size:.36,trim:edge,lip:.25,cornice:edge,out:.7,only,...o});
    ridged(m,x,z,high+1,wide+1,h+.2,rise,axis,roof,{a:Math.min(wide/2,8),b:Math.min(wide/2,8)});
    return [x,z,w,d];
  };
  const east=2,west=0,north=3,south=1;
  part(-39,13,-151.5,-134,27,[east,north,west],'z');
  part(-39,-22,-134,-99.8,27,[west,east],'x');
  part(-4.6,13,-134,-89,27,[east,west],'x');
  part(-22,-4.6,-115,-99.8,27,[south],'z');
  part(-4.4,30.9,-89,-30,27,[east,west,north,south],'x',9);
  part(-4.4,16,-30,16.4,27,[east],'x',7);
  part(-38.2,-4.4,-19.2,15,27,[west,north,south],'z',7);
  part(-6.7,15.2,15,40.6,27,[east,west],'x',7);
  part(-6.7,30.1,40.6,102,27,[east,south,north,west],'x',9);
  part(-40,8.5,110.8,125.6,27,[north],'z');
  part(-8,8.5,102,160,27,[east,west],'x');
  part(-39.8,-22,125.6,159.3,27,[west],'x');
  part(-22,-8,143,159.3,27,[south],'z',5);
  part(-18.4,.7,159.3,187,24,[east,south,west],'x');
  // The library and the court of the lions.
  part(-115.6,-56,13.4,29,28,[north,south,west],'z');
  part(-56,-6.7,14.4,29,28,[south],'z');
  part(-115.4,-68,29,111,28,[west,east],'x',8);
  part(-118.6,-63,53,84.6,31,[west,east],'z',6);
  part(-115.4,-40,111,125.6,28,[south,north,west],'z');
  // Colonnades of the two river pavilions.
  if(detail)for(const [z,k] of [[-59.5,8],[71.3,8]])for(let i=0;i<k;i++)column(m,z-5+(i-(k-1)/2)*4.8,8,4-31.8,.8,15.6,edge,edge,8);
  for(const z of [-59.5,71.3]){box(z-5,-16,4-32,40,23.6,2.6,stone);box(z-5,23.6,4-31.8,40,2.4,2.8,edge);}
  // Portico and dome in the middle.
  box(0,-16,-16,24,45,6,stone);
  if(detail){for(let i=0;i<6;i++)column(m,(i-2.5)*4,8,-19.6,.85,15,edge,edge,8);}
  box(0,-16,-19.6,24,23.4,2.6,stone);box(0,23,-19.4,24.6,2.6,2.8,edge);
  if(detail)windows(m,wall(0,-19,0,-1),{w:22,n:5,rows:[[9,9]],shape:'round',trim:edge,size:.5});
  block(m,0,-1,26,26,20,34,stone,{rows:[[28.6,3]],bay:5,size:.4,trim:edge,cornice:edge,out:.7});
  lathe(m,0,-1,[[34,12.4],[36,11.6,edge],[36.4,10,stone],[45,10,stone],[45.6,11,edge],[46.6,10.8,edge]],detail?24:12);
  for(let i=0;i<12;i++) {
    const a=(i+.5)*tau/12,s=Math.sin(a),c=Math.cos(a),p=wall(9.95*s,-1+9.95*c,s,c);
    if(detail){m.arch(...p(0,37.6,.12),angle(p),2.2,6,pane(m,p,i,37),edge);const b=i*tau/12;column(m,10.5*Math.sin(b),36.4,-1+10.5*Math.cos(b),.5,8.8,edge,edge,6);}
    else if(i%2)panel(m,p,0,37.6,2.4,5.4,.14,pane(m,p,i,37));
  }
  shell(m,0,-1,46.6,10.2,8.4,copper,{n:detail?24:12,rows:detail?6:3,rib:trim,ribs:2,top:.72});
  lathe(m,0,-1,[[54.6,4.7],[55.6,4.4,trim],[56,3,trim],[59,2.8,stone],[59.4,3.2,trim],[61,1,copper],[61.4,.6,gold],[62,.1,gold]],detail?12:8);
}

// Pest is at -Z, Buda at +Z. Zero is the river.
const deck=[[-187.5,8.4],[-150,10.4],[-101,12],[0,13.2],[101,12],[150,10.4],[187.5,8.4]];
export function chainRoad(z) {
  let i=1;
  while(i<deck.length-1&&z>deck[i][0])i++;
  const [a,p]=deck[i-1],[b,q]=deck[i];
  return p+(q-p)*(z-a)/(b-a);
}
export function chainBridge(m) {
  const {box,beam,face,detail,night}=m, stone=0xb9ae97, edge=0xd2c8b1, wet=0x7b7463, iron=0x5d6b64, light=night?glow(0xffe0a0):0x6c7a72, asphalt=0x55585b;
  wash(m,[dark,wet,asphalt,iron],.85,0xffdda0,.004);
  // River piers and the triumphal arches above them.
  for(const s of sides) {
    const z=s*101,y=chainRoad(z);
    m.skin([[-9.6,-9,z+5.4],[9.6,-9,z+5.4],[16,-9,z],[9.6,-9,z-5.4],[-9.6,-9,z-5.4],[-16,-9,z]],[[-9.6,7,z+5.4],[9.6,7,z+5.4],[16,7,z],[9.6,7,z-5.4],[-9.6,7,z-5.4],[-16,7,z]],wet);
    for(const k of sides)box(k*6.75,7,z,6.1,27,8.6,stone);
    box(0,24.4,z,7.4,7,8.6,stone);
    const n=detail?8:4;
    for(const f of sides) {
      const p=wall(0,z+f*4.3,0,f);
      for(let i=0;i<n;i++) {
        const at=(t,o)=>{const a=Math.PI*t/n;return [(3.7+o)*Math.cos(a),20.7+(3.7+o)*Math.sin(a)];},[a,b]=at(i,0),[c,d]=at(i+1,0);
        face(stone,p(a,b),p(a,24.5),p(c,24.5),p(c,d));
        if(detail){const [e,g]=at(i,.8),[h,l]=at(i+1,.8);face(edge,p(a,b,.2),p(e,g,.2),p(h,l,.2),p(c,d,.2));}
      }
      if(detail)for(const k of sides)for(let j=0;j<6;j++)panel(m,p,k*6.75,8+j*2.7,6.4,.35,.12,edge);
      panel(m,p,0,25.6,3.4,3.6,.3,edge);
    }
    for(let i=0;i<n;i++) {
      const at=t=>{const a=Math.PI*t/n;return [3.7*Math.cos(a),20.7+3.7*Math.sin(a)];},[a,b]=at(i),[c,d]=at(i+1);
      face(stone,[a,b,z+4.3],[c,d,z+4.3],[c,d,z-4.3],[a,b,z-4.3]);
    }
    box(0,31.4,z,21.8,1.2,10.8,edge);
    box(0,32.6,z,20.4,2.6,9.4,stone);
    box(0,35.2,z,21.6,1,10.6,edge);
    if(detail)for(const f of sides)for(let i=-8;i<=8;i++)box(i*1.25,30.4,z+f*4.7,.5,1,.7,edge);
    // Abutment. Its two lions lie at the end of the bridge.
    const e=s*187.5,o=chainRoad(e);
    box(0,-9,s*181,16.6,9+o-.6,13,stone);
    for(const k of sides)for(const q of [177,186.4]) {
      const x=k*7.6,w=s*q;
      box(x,-4,w,2.4,4+o+2,4.6,edge);
      if(q<180)continue;
      if(detail) {
        box(x,o+2,w+s*.2,1.2,1.3,3.6,stone);
        box(x,o+2.6,w+s*1.7,1.5,1.9,1.4,stone,1,1);
        box(x,o+2,w+s*2.3,1.4,.5,1.4,stone);
      } else box(x,o+2,w,1.3,2,3.6,stone);
    }
  }
  // Deck with stiffening girders, footways outside the chains.
  const cuts=detail?50:12;
  for(let i=0;i<cuts;i++) {
    const a=-187.5+375*i/cuts,b=-187.5+375*(i+1)/cuts,p=chainRoad(a),q=chainRoad(b);
    face(asphalt,[-7.4,q,b],[7.4,q,b],[7.4,p,a],[-7.4,p,a]);
    face(iron,[-7.4,p-1.3,a],[7.4,p-1.3,a],[7.4,q-1.3,b],[-7.4,q-1.3,b]);
    for(const s of sides) {
      const t=[[s*7.4,q-1.3,b],[s*7.4,p-1.3,a],[s*7.4,p,a],[s*7.4,q,b]];
      face(iron,...(s>0?t:t.reverse()));
      beam([s*7.3,p+1.1,a],[s*7.3,q+1.1,b],.09,iron);
      beam([s*4.9,p+1.2,a],[s*4.9,q+1.2,b],.16,iron);
      if(detail){beam([s*4.9,p+.1,a],[s*4.9,q+1.2,b],.08,iron);beam([s*4.9,q+.1,b],[s*4.9,p+1.2,a],.08,iron);}
    }
  }
  // Two chains on each side, one above the other, and the hangers.
  const top=30.6;
  const chain=(z,o)=>{
    const d=Math.abs(z),y=chainRoad(z);
    if(d<=101)return y+1.8+o+(top-13.8-1.8)*(z/101)**2+(1-(z/101)**2)*.4;
    const t=(d-101)/86.5;
    return top-.6+o-(top-.6-(chainRoad(187.5)+.6))*(t*1.34-.34*t*t);
  };
  const seg=detail?36:10;
  for(const s of sides)for(const o of detail?[0,1.1]:[.5]) {
    for(const [z0,z1,k] of [[-101,101,seg],[-187.5,-101,seg/2],[101,187.5,seg/2]])for(let i=0;i<k;i++) {
      const a=z0+(z1-z0)*i/k,b=z0+(z1-z0)*(i+1)/k;
      beam([s*5.3,chain(a,o),a],[s*5.3,chain(b,o),b],.26,light);
    }
  }
  if(detail)for(const s of sides)for(let z=-180;z<=180;z+=4.5) {
    if(Math.abs(Math.abs(z)-101)<4.6)continue;
    const y=chainRoad(z);
    if(chain(z,0)>y+.4)beam([s*5.3,y,z],[s*5.3,chain(z,.6),z],.07,iron);
    if(Math.round(z/4.5)%4===0){beam([s*7.2,y,z],[s*7.2,y+4.4,z],.08,dark);box(s*7.2,y+4.4,z,.6,.9,.6,night?glow(0xffd58c):dark,.3,.3);}
  }
}

// The two bell towers look at the square from -Z.
export function stephenBasilica(m) {
  const {box,detail,night}=m, gold=gilt(m), stone=0xcdbf9f, edge=0xe2d8bf, roof=0x5f6a68;
  wash(m,[dark,roof],.75,0xffe2ae,.0018);
  const two={rows:[[3,5],[13,7]],bay:7,size:.36,shape:'round',trim:edge,cornice:edge,out:.6};
  block(m,0,-3,54,48,-4,22,stone,{...two,only:[1,3]});
  hip(m,0,-3,54.8,48.6,22,3,roof,6);
  block(m,0,-6,28.6,66,-4,33,stone,{rows:[],cornice:edge,out:.6});
  ridged(m,0,-6,66.6,29.4,33,7,'z',roof,{end:stone});
  block(m,0,0,57,28,-4,33,stone,{rows:[[4,5],[14,12]],bay:9,size:.34,shape:'round',trim:edge,cornice:edge,out:.6,only:[1,3]});
  ridged(m,0,0,57.6,28.8,33,7,'x',roof,{end:stone});
  // Round choir with a colonnade.
  const n=detail?24:12;
  lathe(m,0,27,[[-4,21.6],[19,21.6,stone],[19.8,22.4,edge],[21,22.2,edge],[25,13,roof]],n);
  lathe(m,0,27,[[-4,24.8],[1,24.8,edge],[1,21.5,edge]],n);
  lathe(m,0,27,[[18.4,21.5],[18.4,24.5,edge],[20.2,24.7,edge],[21,22.2,edge]],n);
  lathe(m,0,27,[[22,11.4],[31,11.4,stone],[31.8,12,edge],[32.8,11.8,edge],[37.4,3,roof],[37.8,.2,roof]],n);
  for(let i=-5;i<=5;i++) {
    const a=i*Math.PI/11,p=wall(21.5*Math.sin(a),27+21.5*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail) {
      m.arch(...p(0,6,.2),angle(p),2.6,8,pane(m,p,0,6),edge);
      const b=a+Math.PI/22;column(m,23.6*Math.sin(b),1,27+23.6*Math.cos(b),.75,17.4,edge,edge,8);
    } else if(i%2)panel(m,p,0,6,3,8,.25,pane(m,p,0,6));
  }
  for(const s of sides) {
    block(m,s*20.6,25,6.8,6.8,-4,29,stone,{rows:[[21,5]],bay:7,size:.36,shape:'round',trim:edge,day:dark,cornice:edge,out:.4});
    lathe(m,s*20.6,25,[[29,3],[33,2.8,stone],[33.6,3.2,edge],[36.4,2,copper],[38,.5,copper],[40,.06,gold]],8);
  }
  // Dome on its drum.
  box(0,33,0,29,8,29,stone,27,27);
  lathe(m,0,0,[[40,13.6],[42,13.4,edge],[42.4,11.8,stone],[54,11.8,stone],[54.8,13,edge],[56,12.8,edge],[57,12,edge]],detail?32:16);
  for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16,s=Math.sin(a),c=Math.cos(a),p=wall(11.75*s,11.75*c,s,c);
    if(detail){m.arch(...p(0,44,.12),angle(p),2.2,7.4,pane(m,p,i,44),edge);const b=i*tau/16;column(m,12.5*Math.sin(b),42.4,12.5*Math.cos(b),.5,12,edge,edge,6);}
    else if(i%2)panel(m,p,0,44,2.6,6.6,.14,pane(m,p,i,44));
  }
  shell(m,0,0,57,12,20.6,roof,{n:detail?32:16,rows:detail?8:4,rib:0x8d9793,ribs:2,top:.8});
  lathe(m,0,0,[[77.2,4.1],[78.2,4.3,edge],[78.6,3,edge],[84.6,2.8,stone],[85.2,3.5,edge],[86,3.3,edge],[88.4,2,roof],[90,.7,roof],[90.6,1,gold],[92,.8,gold],[92.6,.2,gold],[96,.12,gold]],detail?12:8);
  if(detail)for(let i=0;i<8;i++){const a=i*tau/8,p=wall(2.75*Math.sin(a),2.75*Math.cos(a),Math.sin(a),Math.cos(a));m.arch(...p(0,79.4,.1),angle(p),1.1,4.4,dark,edge);}
  m.beam([-1.1,94.6,0],[1.1,94.6,0],.14,gold);
  // West front: great arch, pediment with its mosaic, two towers.
  box(0,-4,-34,38,37,12.8,stone);
  ridged(m,0,-34.4,13.6,38.6,33,7.6,'z',roof,{end:edge});
  const p=wall(0,-40.4,0,-1);
  box(0,31.8,-34.8,39,1.4,14.8,edge);
  if(detail) {
    m.arch(...p(0,1,.25),angle(p),12.6,26,0x8b7d63,edge);
    m.arch(...p(0,1,.4),angle(p),4.6,10,dark,edge);
    panel(m,p,0,13,8,1.4,.5,edge);
    m.arch(...p(0,15,.4),angle(p),7,9,pane(m,p,0,15),edge);
    for(const s of sides)for(const u of [8.4,11.6]){const q=p(s*u,0,.3);column(m,q[0],2,q[2],.9,29.8,edge,edge,8);}
    box(0,-4,-40.9,26,6,1,edge);
    for(let i=0;i<5;i++)box(0,-4,-42-i*1.2,26-i*.6,6-i*.9,1.2,edge);
    for(let i=-2;i<=2;i++)figure(m,i*5,34.4+(2-Math.abs(i))*1.4,-41.4,2.4,edge);
  } else {panel(m,p,0,1,11,24,.2,0x8b7d63);panel(m,p,0,1,4.6,9,.4,dark);panel(m,p,0,15,6,8,.4,pane(m,p,0,15));}
  for(const s of sides) {
    const x=s*24.4,z=-32.8;
    block(m,x,z,10.8,10.8,-4,50,stone,{rows:[[4,6],[15,8],[28,6]],bay:11,size:.3,shape:'round',trim:edge,cornice:edge,out:.6});
    block(m,x,z,9.4,9.4,50,64,stone,{rows:[[52.6,8]],bay:10,size:.38,shape:'round',trim:edge,day:dark,cornice:edge,out:.7});
    if(detail)for(const [q] of walls(x,z,10.8,10.8)){dial(m,q,42.4,1.7,night?glow(0xefe6c4):0xe8e1cc,edge,dark);for(const k of sides){panel(m,q,k*4.6,0,1.1,49,.3,edge);}}
    lathe(m,x,z,[[64,4.6],[66,4.2,edge],[66.4,3.7,roof],[69.4,3.6,roof],[72,2.6,roof],[73.6,1.4,roof],[74,1.3,edge],[76.4,1.1,edge],[77,1.4,roof],[78.4,.3,roof],[80,.06,gold]],detail?12:8);
    if(detail)for(const a of sides)for(const b of sides)figure(m,x+a*4.4,64.6,z+b*4.4,2.6,edge);
  }
}

// West front at -Z. The bastion runs along the edge of the hill at +Z.
export function matthiasChurch(m) {
  const {box,beam,face,detail}=m, gold=gilt(m), stone=0xd6cdb8, edge=0xeae3d2, roof=0xb98f58, red=0xa24a34, green=0x4f7a55, brown=0x5a4638;
  wash(m,[dark,roof,red,green,brown],.75,0xffe4b2,.002);
  // Nave and aisles under one patterned roof, choir at +Z.
  box(0,-6,5,27,23,49,stone);
  box(0,-6,34,15,27,10,stone);
  const main=ridged(m,0,5.2,49.6,27.6,16.6,14.4,'z',roof,{end:stone});
  const bands=[[.06,.07,red],[.24,.06,green],[.4,.07,brown],[.56,.06,red],[.72,.07,green]];
  zigzag(m,main,-24,24,detail?20:6,detail?bands:[[.1,.12,red],[.42,.12,green],[.74,.1,brown]],.06);
  lathe(m,0,34,[[-6,7.6],[21,7.6,stone],[21.6,8.2,edge],[31,.5,roof],[31.6,.3,gold]],8);
  for(const s of sides) {
    const p=wall(s*13.5,0,s,0);
    for(let i=0;i<4;i++) {
      const z=-6+i*8,u=s>0?-z:z;
      if(detail){lancet(m,p,u,3.4,3.4,10.6,pane(m,p,u,3),edge,.35,2);box(s*14.4,-6,z+4,2,20,1.2,stone,.9,1);spire(m,s*14.4,z+4,14,.6,5.4,edge,4,edge);}
      else panel(m,p,u,3.4,3.4,9.6,.12,pane(m,p,u,3));
    }
  }
  if(detail)for(let i=-1;i<=1;i++){const a=i*tau/8,p=wall(7.05*Math.sin(a),34+7.05*Math.cos(a),Math.sin(a),Math.cos(a));lancet(m,p,0,5,2.6,13,pane(m,p,i,5),edge,.3,2);}
  // Chapels to the north.
  block(m,16.8,2,7.4,23,-6,9,stone,{rows:[[2.4,4.4]],bay:5,size:.4,shape:'pointed',trim:edge,only:[1]});
  ridged(m,16.8,2,23.6,7.8,9,5,'z',roof,{end:stone});
  block(m,-14.6,-7,5,7,-6,9,stone,{rows:[]});
  // Front with its rose, and the lower tower of Béla.
  const f=wall(0,-21.15,0,-1);
  box(0,-6,-20.4,14,25,1.4,stone);
  face(stone,f(-7,19,.15),f(7,19,.15),f(0,31.6,.15));
  ridged(m,0,-20.3,1.8,14,19,12.4,'z',roof);
  if(detail){rose(m,f,14.6,3.2,edge,18);lancet(m,f,0,.1,3.6,7.6,dark,edge,.6,3);for(const s of sides)beam(f(s*7,19,.3),f(0,31.6,.3),.35,edge);}
  else {panel(m,f,0,11.4,5.4,6,.3,dark);panel(m,f,0,.1,3.6,7,.3,dark);}
  box(9.6,-6,-15.2,9.4,28,9.6,stone);
  for(const [p] of walls(9.6,-15.2,9.4,9.6))for(const y of [4,14])if(detail)lancet(m,p,0,y,2.4,6,pane(m,p,0,y,dark),edge,.3,2);
    else panel(m,p,0,y,2.4,5,.12,dark);
  lathe(m,9.6,-15.2,[[22,6.2],[22.8,6.4,edge],[36.4,.3,red],[37,.7,gold],[38,.1,gold]],8);
  // The great tower: a square shaft, an octagon and a pierced spire.
  const x=-8.6,z=-14.9;
  box(x,-6,z,10,38,10,stone);
  for(const a of sides)for(const b of sides){box(x+a*4.8,-6,z+b*4.8,2,35,2,stone,1.3,1.3);spire(m,x+a*4.8,z+b*4.8,29,.9,10,edge,4,edge);}
  for(const [p] of walls(x,z,10,10))for(const [y,h] of [[3,7],[13,7],[23,7]])if(detail)lancet(m,p,0,y,2.8,h,pane(m,p,0,y,dark),edge,.35,2);
    else panel(m,p,0,y,2.8,h-1,.12,dark);
  lathe(m,x,z,[[32,4.4],[50,4.1,stone],[50.8,4.9,edge],[51.6,4.7,edge]],8);
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,s=Math.sin(a),c=Math.cos(a),p=wall(x+3.86*s,z+3.86*c,s,c);
    if(detail) {
      lancet(m,p,0,34,1.8,6.4,dark,edge,.25,2);lancet(m,p,0,42,1.8,7,dark,edge,.25,2);
      m.face(edge,p(-1.5,51,.6),p(1.5,51,.6),p(0,56,.5));
    } else if(i%2)panel(m,p,0,36,1.8,11,.12,dark);
    if(detail)spire(m,x+4.5*Math.sin(i*tau/8),z+4.5*Math.cos(i*tau/8),51.4,.6,8,edge,4,edge);
  }
  lathe(m,x,z,[[51.6,3.9],[75.6,.35,stone],[76,.9,edge],[76.8,.8,edge],[77.4,.3,gold],[78.4,.4,gold],[80,.05,gold]],8);
  if(detail)for(let i=0;i<8;i++)for(let j=1;j<8;j++) {
    const a=i*tau/8,r=3.9-j*.445;
    m.tower(x+r*Math.sin(a),51.6+j*3,z+r*Math.cos(a),.28,.9,.05,edge,4);
  }
  bastion(m,stone,edge);
}

// Walls, seven round towers with stone cones, and the statue of the king.
function bastion(m,stone,edge) {
  const {box,beam,detail}=m, d=7.5;
  const at=(x,z)=>[-(z+d),x];
  const run=(a,b,w,h)=>{
    const [x,z]=at(...a),[u,v]=at(...b),l=Math.hypot(u-x,v-z),dx=(u-x)/l,dz=(v-z)/l,q=(k,o)=>[x+dx*k-dz*o,z+dz*k+dx*o];
    const ring=y=>[q(0,w/2),q(l,w/2),q(l,-w/2),q(0,-w/2)].map(([x,z])=>[x,y,z]);
    m.skin(ring(-15),ring(h),stone);
    for(const s of sides) {
      const [cx,cz]=q(l/2,s*w/2),p=wall(cx,cz,-dz*s,dx*s),n=Math.max(1,Math.round(l/4.4));
      for(let i=0;i<n;i++)if(detail)m.arch(...p((i+.5)*l/n-l/2,.4,.1),angle(p),2.4,Math.min(4,h-1),dark,edge);
        else if(i%2===0)panel(m,p,(i+.5)*l/n-l/2,.4,3,3,.1,dark);
      panel(m,p,0,h-.5,l,.5,.25,edge);
    }
  };
  const turret=(p,r,y,h)=>{
    const [x,z]=at(...p);
    lathe(m,x,z,[[-15,r*1.1],[y-3.4,r,stone],[y-3,r*1.12,edge],[y,r,stone],[y+.5,r*1.18,edge],[y+h,.12,edge]],detail?12:8);
    if(detail)for(let i=0;i<8;i++){const a=i*tau/8,q=wall(x+r*.99*Math.sin(a),z+r*.99*Math.cos(a),Math.sin(a),Math.cos(a));m.arch(...q(0,y-2.7,.06),angle(q),r*.42,2.2,dark,edge);if(y>9)m.arch(...q(0,y-8,.06),angle(q),r*.36,2.4,dark,edge);}
  };
  run([46,-97],[73,-95],7.5,5);
  run([75,-90],[66,-57],8,5);
  run([64,-57],[60,-38],8,5);
  run([60,-37.5],[51,-35.5],3.4,4);
  run([50.6,-35],[53.4,-15],2.6,4);
  run([53.4,-15],[50,2],2.6,4);
  run([50,2.6],[63,5.6],4,4);
  run([63.4,5],[71,38],7,5);
  run([71,40],[48,44.5],4.6,5);
  turret([45.4,45],4.6,7.4,8);
  turret([74.4,41.2],4.4,8,8);
  turret([64.4,6],3.6,8.4,8);
  turret([62.4,-39],5,14,12);
  turret([69,-60],3.2,8.6,7.6);
  turret([78,-90.6],5.6,9.4,10);
  turret([45.6,-97],3.4,7.4,7);
  // Saint Stephen on horseback, in the lower court.
  const [x,z]=at(48.6,25.9);
  box(x,-9.5,z,4.4,10.6,6.4,edge,3.4,5.2);
  box(x,2.1,z,.9,1.2,2.8,0x56665c);beam([x,1.1,z-1],[x,2.3,z-1],.2,0x56665c);beam([x,1.1,z+1],[x,2.3,z+1],.2,0x56665c);
  figure(m,x,3.1,z,2.2,0x56665c);
}

// Moscow: Saint Basil's, Christ the Saviour, the Bolshoi, the State
// University and Ostankino. Axes and heights: docs/map/world-landmarks.md.
import { angle, block, column, gilt, glow, hip, lathe, pane, panel, prism, quadriga, ridged, sides, tau, wall, walls, wash } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';

const dark=0x2d3035;
const bulb=[[0,.6],[.05,.78],[.13,.94],[.23,1],[.34,.94],[.46,.76],[.58,.52],[.7,.3],[.82,.15],[1,.05]];

/** Onion dome on a neck of radius .6 r. colours run round the dome, twist:
 * how many of them a stripe moves on per ring. alt 'net' sets them in a
 * chequer of lozenges, 'zigzag' in jagged bands. Returns the height of its tip. */
export function onion(m,x,z,y,r,h,colours,{twist=0,n=m.detail?16:6,alt}={}) {
  const rows=m.detail?bulb:[bulb[0],bulb[3],bulb[5],bulb[7],bulb[9]],step=i=>twist*i;
  const at=(i,j)=>{const a=(i+step(j))*tau/n;return [x+rows[j][1]*r*Math.sin(a),y+(rows[j][0]+(alt==='zigzag'&&j&&j<rows.length-1?(i%2?.025:-.025):0))*h,z+rows[j][1]*r*Math.cos(a)];};
  for(let j=0;j<rows.length-1;j++)for(let i=0;i<n;i++)
    m.face(colours[(alt==='zigzag'?j:alt==='net'?i+j:i)%colours.length],at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1));
  return y+h;
}

/** Orthodox cross facing Z, h high. */
export function cross(m,x,y,z,h,col=gilt(m)) {
  m.beam([x,y,z],[x,y+h,z],h*.035,col);
  if(!m.detail&&h<5)return;
  m.beam([x-h*.24,y+h*.68,z],[x+h*.24,y+h*.68,z],h*.03,col);
  if(m.detail){m.beam([x-h*.12,y+h*.84,z],[x+h*.12,y+h*.84,z],h*.025,col);m.beam([x-h*.14,y+h*.4,z],[x+h*.14,y+h*.32,z],h*.025,col);}
}

/** Round-headed gable that runs back into a roof: face with a rim, vault and
 * back. p: the wall it stands on, depth: metres it reaches inwards. */
export function lobe(m,p,u,y,w,h,depth,col,rim,back=true) {
  const n=m.detail?5:4,at=(i,k,o)=>{const a=Math.PI*i/n;return p(u+w/2*k*Math.cos(a),y+h*k*Math.sin(a),o);};
  for(let i=0;i<n;i++) {
    if(m.detail)m.face(rim,at(i,1,.12),at(i+1,1,.12),at(i+1,.84,.12),at(i,.84,.12));
    m.face(rim,at(i,1,.12),at(i,1,-depth),at(i+1,1,-depth),at(i+1,1,.12));
    if(i<n-1) {
      const k=m.detail?.84:1;
      m.face(col,at(0,k,.12),at(i+1,k,.12),at(i+2>n?n:i+2,k,.12));
      if(back)m.face(col,at(0,1,-depth),at(i+2,1,-depth),at(i+1,1,-depth));
    }
  }
}

/** A ring of such gables at the foot of a drum, as on Russian churches. */
export function kokoshniks(m,x,z,r,y,w,h,n,col,edge,turn=0) {
  for(let i=0;i<n;i++) {
    const a=(i+turn)*tau/n;
    lobe(m,wall(x+r*Math.sin(a),z+r*Math.cos(a),Math.sin(a),Math.cos(a)),0,y,w,h,r*.3,col,edge,false);
  }
}

// The bell tower is at +X +Z, the stairs to the galleries at -X.
export function saintBasil(m) {
  const {box,detail}=m, gold=gilt(m), brick=0xa3503f, white=0xe8e1d2, green=0x3f7a58, tile=0x5b7f74;
  wash(m,[dark],.72,0xffe2b8,.003);
  const red=0xb23a32, blue=0x2f5f9e, yellow=0xd9a93a, ivory=0xece5d4, lime=0x6f9a4a, teal=0x3a8a84;
  // Vaulted ground floor with its white arches and the covered gallery.
  prism(m,[[-19.8,-11],[-12,-16.2],[12.6,-16.2],[18.8,-11],[18.8,11.6],[12.8,16.8],[-12,16.8],[-19.8,11.6]].reverse(),-4,6.4,brick);
  box(0,6.4,.2,33,5,27,brick);
  hip(m,0,.2,34.6,28.6,11.4,1.8,tile,2.2);
  for(const [p] of walls(-.5,.3,38.6,33)) {
    const n=detail?7:3;
    for(let i=0;i<n;i++) {
      const u=(i-(n-1)/2)*24/n;
      if(detail){m.arch(...p(u,.2,.15),angle(p),2.3,4.2,dark,white);}
      else panel(m,p,u,.4,3.6,4,.15,dark);
    }
  }
  if(detail)for(const [p,w] of walls(0,.2,33,27)){for(let i=0;i<9;i++)panel(m,p,(i-4)*w/9.4,7.4,w/16,2.6,.1,i%2?white:dark);panel(m,p,0,10.4,w,.7,.2,white);}
  // Pillar church: base, drum with two rings of gables, helm, onion, cross.
  const pillar=(x,z,r,y0,y1,top,h,colours,o,n=8)=>{
    lathe(m,x,z,[[y0,r],[y1,r,brick],[y1+.5,r*1.1,white],[y1+1.1,r*1.05,white]],n);
    if(detail) {
      for(let i=0;i<8;i++) {
        const a=(i+.5)*tau/8,k=r*.925,p=wall(x+k*Math.sin(a),z+k*Math.cos(a),Math.sin(a),Math.cos(a));
        panel(m,p,0,y1-4.6,r*.2,2.8,.1,dark);
        panel(m,p,0,y1-7,r*.66,.35,.14,white);
        m.face(green,p(-r*.3,y1-1.6,.12),p(r*.3,y1-1.6,.12),p(0,y1-.4,.12));
      }
      kokoshniks(m,x,z,r*.94,y1+1,r*.72,r*.62,8,brick,white,.5);
      kokoshniks(m,x,z,r*.76,y1+1+r*.42,r*.58,r*.55,8,brick,white);
    }
    lathe(m,x,z,[[y1+1,r*.93],[y1+1+r*.4,r*.75,detail?green:brick],[y1+1+r*.8,r*.55,detail?green:brick],[top-h-.5,r*.52,white],[top-h,r*.6,gold]],detail?12:6);
    if(detail)for(let i=0;i<6;i++){const a=i*tau/6,p=wall(x+r*.52*Math.sin(a),z+r*.52*Math.cos(a),Math.sin(a),Math.cos(a));panel(m,p,0,y1+1.2+r*.8,r*.16,top-h-2.2-y1-r*.8,.06,dark);}
    onion(m,x,z,top-h,r*(o.wide||.86),h,colours,o);
    cross(m,x,top-.3,z,3.4);
  };
  pillar(0,-13.6,4.7,6,29,46,8.6,[blue,ivory],{twist:0});
  pillar(0,14.2,4.7,6,29,46,8.6,[red,ivory],{alt:'zigzag'});
  pillar(14.4,0,4.7,6,29,47,9,[green,0xc9d3a4],{twist:.9});
  pillar(-15,.8,4.7,6,30,48,9.4,[red,green],{alt:'net'});
  pillar(-8.6,-7.3,3.2,10,20,35,6.6,[yellow,green],{alt:'net'});
  pillar(8.4,-7.6,3.2,10,20,35,6.6,[teal,0x7c2f33],{alt:'net'});
  pillar(8.8,7.2,3.2,10,20,35,6.6,[0x27463a,0x1b2b26],{twist:-.7});
  pillar(-8.2,7.7,3.2,10,20,35,6.6,[0xc08a3c,lime],{alt:'net'});
  // Chapel over the grave of Basil.
  lathe(m,16.5,-8.2,[[-4,3.6],[10,3.6,brick],[10.6,4,white],[13.4,2,green],[15.4,1.7,white],[15.8,2,gold]],8);
  onion(m,16.5,-8.2,15.8,2.5,5.4,[yellow,green],{twist:1});cross(m,16.5,21,-8.2,2.4);
  // Middle church with its tent roof.
  lathe(m,0,0,[[10,7.6],[24,7.6,brick],[24.6,8.2,white],[25.4,8,white],[25.6,6.9,brick],[33,6.9,brick],[33.6,7.4,white],[34.4,7.2,white]],8);
  if(detail) {
    kokoshniks(m,0,0,7,25.4,4,4.2,8,brick,white,.5);
    kokoshniks(m,0,0,6.6,34.2,3.8,3.8,8,brick,white,.5);
    kokoshniks(m,0,0,5.6,37,3,3.2,8,brick,white);
  }
  lathe(m,0,0,[[34.2,6.6],[38,5.2,brick],[39,4.6,white],[54,1.35,0xa86a52],[54.6,1.7,white],[57.4,1.4,white],[57.8,1.8,gold]],8);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,s=Math.sin(a),c=Math.cos(a);
    m.beam([4.65*s,39,4.65*c],[1.4*s,54,1.4*c],.2,white);
    const b=(i+.5)*tau/8,q=t=>{const r=(4.6-3.25*t)*.925;return wall(r*Math.sin(b),r*Math.cos(b),Math.sin(b),Math.cos(b));};
    for(let j=0;j<4;j++)panel(m,q((j+.4)/4.4),0,40.4+j*3.2,.8-.12*j,1.5,.12,i%2?green:yellow);
  }
  onion(m,0,0,57.8,1.9,4,[gold],{});cross(m,0,61.4,0,3.6);
  // Bell tower with its own tent.
  const [x,z]=[23.4,14.6];
  box(x,-4,z,9.4,14,9.4,brick);box(x,10,z,10,.8,10,white);
  for(let i=0;i<8;i++){const a=(i+.5)*tau/8;box(x+3.5*Math.sin(a),10.8,z+3.5*Math.cos(a),1.2,6.4,1.2,i%2?brick:white);}
  lathe(m,x,z,[[10.8,2.2],[17,2.2,dark],[17.2,4.5,white],[18.2,4.4,white],[31,.8,0x5a8f6a],[31.4,1.1,white],[33,.8,white]],8);
  onion(m,x,z,33,1.25,2.8,[gold],{});cross(m,x,35.6,z,2.4);
  box(20.6,-4,8,5,9,7,brick);hip(m,20.6,8,5.6,7.6,5,2.4,tile,2.6);
  // Stair porches with green tent roofs.
  for(const s of sides) {
    box(-15.6,-4,s*21,6.4,9,9,brick);
    for(const a of sides)for(const b of sides)box(-15.6+a*2.6,5,s*23.4+b*2.4,.9,4,.9,white);
    box(-15.6,9,s*23.4,6.8,.6,6.4,white);box(-15.6,9.6,s*23.4,6.6,6,6.2,green,.7,.7);
    lathe(m,-15.6,s*23.4,[[15.6,.5],[16,.7,gold],[17.4,.08,gold]],8);
  }
}

// The river terrace runs round all four equal arms.
export function christSaviour(m) {
  const {box,detail}=m, gold=gilt(m), stone=0xe4e0d5, edge=0xf0ece2, granite=0x9c938a, bronze=0x7a5a3a;
  wash(m,[dark],.78,0xffecc8,.0012);
  // Raised terrace, corners from the survey.
  prism(m,[[-81,-42],[-81,42.4],[-66.4,60],[-52,79],[13,79],[62,78],[108,42.7],[108,25],[108,-29],[108,-43],[80,-43],[67.6,-80],[24,-80],[-23,-80],[-60.6,-80],[-67,-42]],-6,4,granite);
  // Arms with three arches each, smaller square corners.
  const body=(x,z,w,d,h)=>{box(x,3,z,w,h-3.4,d,stone);box(x,h-1.4,z,w+1.2,1.4,d+1.2,edge);if(detail)box(x,14.6,z,w+.7,.7,d+.7,edge);box(x,3,z,w+1.4,2.6,d+1.4,granite);};
  body(0,0,75.6,34,42);body(0,0,34,75.6,42);body(0,0,56,56,40);
  for(const s of sides)for(const k of sides) {
    const p=k>0?wall(0,s*37.8,0,s):wall(s*37.8,0,s,0);
    // Three gables with round tops, bronze doors and tall windows.
    for(const u of [-11.4,0,11.4]) {
      const w=u?10:12.4,h=u?47:50;
      if(detail) {
        lobe(m,p,u,40,w,h-40,7,stone,edge);
        m.arch(...p(u,7,.2),angle(p),u?4:5.4,u?8.6:10,bronze,edge);
        m.arch(...p(u,20,.2),angle(p),u?3.4:4.6,u?14:17,pane(m,p,u,20),edge);
        m.arch(...p(u,41.4,.2),angle(p),w*.5,(h-40)*.6,bronze,edge);
      } else {
        lobe(m,p,u,40,w,h-40,7,stone,stone);
        panel(m,p,u,7,u?4:5.4,8,.2,bronze);panel(m,p,u,20,u?3.6:4.8,14,.2,pane(m,p,u,20));
      }
    }
    if(detail)for(const u of [-17,-5.8,5.8,17]){const q=p(u,0,.4);m.tower(q[0],5.4,q[2],.9,35,.85,edge,8);}
    if(detail)for(let i=0;i<3;i++){const o=2+i*1.4;const a=p(0,0,o);k>0?box(a[0],3,a[2],34-i*2,3.4-i*.8,1.4,edge):box(a[0],3,a[2],1.4,3.4-i*.8,34-i*2,edge);}
    for(const u of [-1,1]) {
      const c=k>0?wall(u*23,s*28,0,s):wall(s*28,u*23,s,0);
      if(detail){m.arch(...c(0,20,.15),angle(c),2.6,11,pane(m,c,u,20),edge);m.arch(...c(0,7,.15),angle(c),2.6,6,pane(m,c,u,7),edge);}
      else panel(m,c,0,20,2.8,10,.15,pane(m,c,u,20));
    }
  }
  box(0,40,0,46,6,46,stone);hip(m,0,0,46,46,46,3,gold,9);
  // Four belfries with small domes.
  for(const a of sides)for(const b of sides) {
    const x=a*23.4,z=b*23.4;
    lathe(m,x,z,[[40,5.6],[42,5.4,edge],[42.4,4.7,stone],[54,4.7,stone],[54.8,5.4,edge],[55.6,5.2,edge]],8);
    for(let i=0;i<8;i++){const t=(i+.5)*tau/8,p=wall(x+4.36*Math.sin(t),z+4.36*Math.cos(t),Math.sin(t),Math.cos(t));if(detail)m.arch(...p(0,44,.12),angle(p),2,8,dark,edge);else if(i%2)panel(m,p,0,44,2.2,7.6,.12,dark);}
    onion(m,x,z,55.6,5.5,10,[gold],{n:detail?16:10});cross(m,x,65,z,4.4);
  }
  // Great drum and dome.
  lathe(m,0,0,[[46,18.6],[50,18.2,edge],[50.6,16.6,stone],[66,16.6,stone],[67,18.2,edge],[68.6,17.9,edge],[70,16.2,gold]],detail?32:16);
  for(let i=0;i<16;i++) {
    const a=(i+.5)*tau/16,p=wall(16.5*Math.sin(a),16.5*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail){m.arch(...p(0,53,.15),angle(p),3,10.6,pane(m,p,i,53),edge);const b=i*tau/16;column(m,17.2*Math.sin(b),50.6,17.2*Math.cos(b),.6,15.6,edge,edge,6);}
    else if(i%2)panel(m,p,0,53,3.4,10,.2,pane(m,p,i,53));
  }
  const n=detail?32:14,rows=detail?[[70,16.4],[73,17.2],[76.4,17],[80,15.4],[83.4,12.6],[86.4,9],[89,5.4],[91.4,2.8],[94,1.2]]:[[70,16.4],[74,17.2],[80,15.4],[85.4,10.4],[89.6,4.8],[94,1.2]];
  lathe(m,0,0,rows.map(([y,r])=>[y,r,gold]),n);
  if(detail)for(let i=0;i<16;i++)for(let j=1;j<rows.length;j++){const a=i*tau/16,q=([y,r])=>[(r+.1)*Math.sin(a),y,(r+.1)*Math.cos(a)];m.beam(q(rows[j-1]),q(rows[j]),.22,0xc99a2e);}
  lathe(m,0,0,[[93.6,1.2],[95.4,1.5,gold],[96.4,.3,gold]],8);cross(m,0,95.8,0,7.6);
}

// The portico with Apollo's chariot is at -Z.
export function bolshoi(m) {
  const {box,detail}=m, stone=0xe3d3b4, edge=0xf0e6d0, roof=0x6f7f7a, green=0x54756a;
  wash(m,[dark,roof,green],.8,0xffe4b6,.002);
  const o={rows:[[2.4,4],[9,6],[17,2.4]],bay:5.4,size:.34,trim:edge,lip:.35,cornice:edge,out:.7};
  for(const s of sides) {
    block(m,s*28,-12.4,11.4,79.6,-4,21.4,stone,{...o,only:[s>0?1:3,2,0]});
    ridged(m,s*28,-12.4,80,12,21.4,2.4,'z',roof,{a:5,b:5});
    box(s*35.4,-4,-12.6,4.4,9.4,53,stone);hip(m,s*35.4,-12.6,5,53.6,5.4,1.4,roof,2.2);
    if(detail){const p=wall(s*37.6,-12.6,s,0);for(let i=0;i<9;i++)m.arch(...p((i-4)*5.6,0,.1),angle(p),2.8,4.4,pane(m,p,i,0),edge);}
    block(m,s*25.4,41,14.4,28.4,-4,17,stone,{...o,rows:o.rows.slice(0,2),only:[s>0?1:3,0]});
    hip(m,s*25.4,41,15,29,17,2,roof,5);
  }
  // Auditorium and stage under one gable, with blind arches at the sides.
  box(0,-4,-12.4,45,36.4,79.4,stone);
  box(0,31.6,-12.4,46.6,1.4,81,edge);
  ridged(m,0,-12.4,81,46.6,33,6.4,'z',roof,{end:edge});
  for(const s of sides)if(detail){const p=wall(s*22.5,-12.4,s,0);for(let i=0;i<10;i++)panel(m,p,(i-4.5)*7.6,25,2.6,4.4,.1,pane(m,p,i,25));}
  block(m,0,44,36,34,-4,26,stone,{...o,only:[0]});hip(m,0,44,36.8,34.8,26,2,roof,9);
  const f=wall(0,-52.1,0,-1);
  if(detail) {
    // Upper front behind the portico: windows, frieze and round niches.
    for(const u of [-19,-13,13,19])panel(m,f,u,25,2.4,4,.1,pane(m,f,u,25));
    panel(m,f,0,23.4,45,.6,.3,edge);panel(m,f,0,30,45,.5,.3,edge);
  }
  // Portico of eight columns and its pediment.
  box(0,-4,-56.6,37,5,9,edge);
  for(let i=0;i<8;i++)if(detail)column(m,(i-3.5)*4.8,1,-59.4,.95,14.6,edge,edge,12);else if(i%2===0)box((i-3.1)*4.8,1,-59.4,2,14.6,2,edge);
  for(const u of [-14.4,-4.8,4.8,14.4]){if(detail)m.arch(...f(u,1,.1),angle(f),3,6.6,dark,edge);else panel(m,f,u,1,5,10,.1,dark);if(detail)panel(m,f,u,10,2.4,4,.1,pane(m,f,u,10));}
  box(0,15.6,-56.6,38,2.8,9.4,edge);
  ridged(m,0,-56.6,9.6,38.4,18.4,5,'z',roof,{end:edge});
  box(0,22.4,-58.6,8,2.2,4.6,edge);
  if(detail)quadriga(m,[0,24.6,-59],Math.PI,.62,green);else box(0,24.6,-59.4,5,3.6,3,green,3,1.6);
  if(detail)for(let i=0;i<3;i++)box(0,-4,-61.8-i*1.2,38,4.4-i*1.3,1.2,edge);
}

// The great stair and portico are at -Z, towards the river.
export function moscowUniversity(m) {
  const {box,detail,night}=m, gold=gilt(m), stone=0xd8cbb0, edge=0xe8dfca, base=0x9c7a66, roof=0x8a8578;
  wash(m,[dark,roof],.66,0xffdfae,.0014);
  const strips=(x,z,w,d,y,h,bay,only=[0,1,2,3])=>walls(x,z,w,d).forEach(([p,len],i)=>{
    if(!only.includes(i))return;
    const n=Math.max(1,Math.round((len-2)/(detail?bay:bay*3.4)));
    for(let j=0;j<n;j++) {
      const u=(j+.5)*(len-2)/n-(len-2)/2,k=Math.max(1,Math.round(h/(detail?13:40)));
      for(let r=0;r<k;r++)panel(m,p,u,y+r*h/k+.8,(len-2)/n*(detail?.46:.4),h/k-1.7,.1,pane(m,p,u,y+r*9,0x4c4e4c));
    }
  });
  const slab=(x,z,w,d,y,h,only,bay=5,trim=true)=>{
    box(x,y,z,w,h-y,d,stone);
    const s=Math.max(5,y+1);strips(x,z,w,d,s,h-s-2,bay,only);
    if(trim)box(x,h-.6,z,w+1,1.5,d+1,edge);
    if(y<0&&detail)box(x,y,z,w+.8,8,d+.8,base);
  };
  const crest=(x,z,w,d,y,n,h)=>{
    if(!detail)return;
    walls(x,z,w,d).forEach(([p,len])=>{const k=Math.max(2,Math.round(len/n));for(let i=0;i<=k;i++){const q=p(i*len/k-len/2,0,-.6);m.tower(q[0],y,q[2],.7,h,.08,edge,4);}});
  };
  const all=[0,1,2,3];
  // Middle block in three steps, with the four corner turrets.
  slab(0,0,66,34,-4,100,all);slab(0,0,34,54,-4,100,all);slab(0,0,54,44,-4,108,all);
  crest(0,0,54,44,109,9,4);
  for(const a of sides)for(const b of sides) {
    const x=a*23.6,z=b*21.6;
    slab(x,z,9,9,96,112,all,3);
    lathe(m,x,z,[[112.8,4],[116,3.2,edge],[117,1.6,edge],[124,.2,gold]],8);
  }
  slab(0,0,36,36,108,134,all,4);crest(0,0,36,36,135,6,5);
  lathe(m,0,0,[[134.6,14],[145,13.4,stone],[146,14.4,edge],[147,14,edge],[147.2,11.4,stone],[164,10.6,stone],[165,11.8,edge],[166,11.4,edge],[168,7.4,edge],[182,5.4,stone],[183,6.2,edge],[184,3.6,edge]],detail?16:8);
  if(detail)for(let i=0;i<16;i++){const a=(i+.5)*tau/16,p=wall(10.9*Math.sin(a),10.9*Math.cos(a),Math.sin(a),Math.cos(a));panel(m,p,0,149,2,13,.35,pane(m,p,i,149,0x4c4e4c));m.tower(13.4*Math.sin(a),147,13.4*Math.cos(a),.7,5,.08,edge,4);}
  // Gilded spire, sheaves and star.
  lathe(m,0,0,[[184,3.2],[186,2.7,gold],[228,.5,gold],[229,1.3,gold],[230.6,.5,gold]],detail?10:6);
  const star=night?glow(0xffd06a):0xf0c040;
  for(let i=0;i<5;i++)for(const s of sides) {
    const a=i*tau/5,r=4.8,q=(t,k)=>[k*Math.sin(t),235+k*Math.cos(t),0],c=[0,235,s*.8],l=[q(a-tau/10,2),q(a,r),q(a+tau/10,2)];
    for(let j=0;j<2;j++)m.face(star,...(s>0?[c,l[j+1],l[j]]:[c,l[j],l[j+1]]));
  }
  // Foyer and portico towards the river, club at the back.
  slab(0,-52,34,58,-4,27,[1,3]);
  slab(0,-82,42,16,-4,22,[1,3]);
  box(0,-4,-94,46,6.4,10,base);
  for(let i=0;i<8;i++)if(detail)column(m,(i-3.5)*4.6,2.4,-91.6,1.1,15.6,edge,edge,10);else if(i%2)box((i-4)*4.6,2.4,-91.6,2.4,15.6,2.4,edge);
  box(0,18,-89.6,38,3.6,7,edge);
  const door=wall(0,-90,0,-1);if(detail)for(let i=-3;i<=3;i++)panel(m,door,i*4.6,2.6,2.4,10,.1,dark);
  for(let i=0;i<(detail?4:2);i++)box(0,-4,-101-i*7,56-i*2,5.4-i*(detail?1.2:2.4),7,edge);
  slab(0,52,58,50,-4,23,all);slab(0,46,42,38,23,28,all);
  // Side wings, each a spine with a cross block and two clock towers.
  for(const s of sides) {
    slab(s*59,0,54,16,-4,56,[0,2]);
    slab(s*94,-2.6,16,116.6,-4,56,[1,3],6);
    slab(s*109,-1.6,18,28,-4,60,[0,1,2]);
    slab(s*59,0,54,12,56,62,[0,2]);
    for(const k of sides) {
      const x=s*105,z=k*51;
      slab(x,z,20,20,-4,64,all);
      crest(x,z,20,20,65,5,3);
      slab(x,z,14.6,14.6,64,82,all,4);
      if(detail)for(const [p] of walls(x,z,14.6,14.6))dial(m,p,76,3,night?glow(0xe8e2cc):0xe2dcc8,gold,dark);
      lathe(m,x,z,[[82.6,6.4],[86,5.6,edge],[87,3,edge],[94,.9,gold],[104,.1,gold]],8);
      // Lower residential wings.
      slab(s*114,k*48,10,10,-4,35,[1,3]);
      slab(s*132,k*51,38,20,-4,35,all,6);
      slab(s*166,k*72,66,16,-4,35,all,6);
      slab(s*214,k*78,20,32,-4,45,all);
      crest(s*214,k*78,20,32,46,6,3);
      hip(m,s*214,k*78,14,24,46,4,edge,5);
    }
  }
}

// Television tower: ten legs, a thin prestressed shaft and a steel mast.
export function ostankino(m) {
  const {beam,face,detail,night}=m, stone=0xb7b8b4, glass=night?glow(0xf2dcae):0x4d5a62, band=night?glow(0x6fa8ff):0x8d959b, red=night?glow(0xc93a34):0xb8443c, white=0xd8dadb;
  wash(m,[dark],.6,0xdfe6ff,.0006);
  const n=detail?30:10,ring=(r,y)=>Array.from({length:n},(_,i)=>[r*Math.sin(i*tau/n),y,r*Math.cos(i*tau/n)]);
  const cone=y=>30.3*(1-y/63)+9*(y/63);
  // Openings between the legs, taller than the entrance hall.
  const legs=10,q=(t,y,o=0)=>{const a=t*tau/legs,r=cone(y)+o;return [r*Math.sin(a),y,r*Math.cos(a)];};
  for(let i=0;i<legs;i++) {
    const w=y=>.26+.24*Math.max(0,(y-4)/14)**1.6,ys=detail?[-4,4,9,13,16,18]:[-4,8,18];
    for(let j=0;j<ys.length-1;j++) {
      const y=ys[j],v=ys[j+1];
      face(stone,q(i-w(y),y),q(i+w(y),y),q(i+w(v),v),q(i-w(v),v));
      for(const s of sides){const e=[q(i+s*w(y),y),q(i+s*w(y),y,-2.6),q(i+s*w(v),v,-2.6),q(i+s*w(v),v)];face(stone,...(s>0?e:e.reverse()));}
    }
  }
  m.skin(ring(cone(0)-3.2,-4),ring(cone(17.9)-2.8,17.9),glass);
  const sk=(a,b,col,cap=false)=>m.skin(ring(a[0],a[1]),ring(b[0],b[1]),col,cap);
  for(const [a,b] of detail?[[18,30],[30,45],[45,63]]:[[18,63]])sk([cone(a),a],[cone(b),b],stone);
  if(detail)for(let i=0;i<30;i++)for(const y of [22,28,34,40]){const a=(i+.5)*tau/30,r=cone(y+.8)+.02,p=wall(r*Math.sin(a),r*Math.cos(a),Math.sin(a),Math.cos(a));panel(m,p,0,y+1,.9,.9,.22,i%3?dark:glass);}
  // Shaft with its rings of aerials and the two groups of decks.
  const shaft=y=>9-(y-63)*(9-4.05)/(385-63),stage=(y0,y1)=>sk([shaft(y0),y0],[shaft(y1),y1],stone);
  stage(63,385);
  const deck=(y,h,r,col)=>{lathe(m,0,0,[[y,shaft(y)],[y+h*.18,r,stone],[y+h*.82,r,col],[y+h,r*.96,stone],[y+h+.2,shaft(y)+.2,stone]],detail?20:10);};
  for(const y of detail?[86,104,129,133,148]:[104,133])deck(y,2.4,y>140?11.2:10.4,band);
  for(const y of detail?[197,206,216,226]:[206])deck(y,2,8,band);
  deck(243,9.6,9.4,glass);
  if(detail){for(const y of [269,277,285])deck(y,2,7.6,band);}
  deck(321,4.4,8.4,stone);deck(326,5,9.4,glass);deck(331.6,4.6,9.4,glass);deck(336.8,5,11.2,glass);deck(343,5,9.4,glass);deck(349,9,9.2,band);
  if(detail)for(let i=0;i<20;i++){const a=i*tau/20;beam([9.6*Math.sin(a),341.8,9.6*Math.cos(a)],[9.6*Math.sin(a),344,9.6*Math.cos(a)],.12,white);}
  deck(360,3,7.4,stone);
  // Steel mast in narrowing red and white sections.
  const mast=[[385,3.9],[410,2.6],[437,2],[455,1.6],[470,1.3],[487,1],[504,.8],[520,.5],[540,.12]];
  sk([4.05,385],[4.9,385.6],white,false);sk([4.9,385.6],[3.9,387.4],white,true);
  for(let i=1;i<mast.length;i++){const [y,r]=mast[i-1],[v]=mast[i];lathe(m,0,0,[[y,r],[v,i===8?.1:r*.94,i%2?white:red]],detail?8:4);}
  if(detail)for(const y of [410,437,470])lathe(m,0,0,[[y-.4,1.4],[y,2.9,white],[y+.7,2.8,white]],8);
}

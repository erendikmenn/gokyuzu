// Warsaw: Palace of Culture and Science, Royal Castle, National Stadium.
// Axes and heights: docs/map/world-landmarks.md.
import { block, column, figure, gilt, glow, hip, lathe, pane, panel, range, sides, spire, tau, wall, walls, wash } from './landmark-stonework.js';
import { dial } from './landmark-classical.js';

const dark=0x2d3035;

// The main entrance on Marszałkowska street is at +X, the round congress
// hall at -X.
export function palaceOfCulture(m) {
  const {box,detail,night}=m, gold=gilt(m), stone=0xc9bda1, edge=0xddd3bb, roof=0x77766f;
  wash(m,[dark,roof],.7,0xffdcae,.0016);
  // Tall strips of windows between the pilasters of every storey block.
  const strips=(x,z,w,d,y,h,bay,only=[0,1,2,3])=>walls(x,z,w,d).forEach(([p,len],i)=>{
    if(!only.includes(i))return;
    const n=Math.max(1,Math.round((len-2)/(detail?bay:bay*3)));
    for(let j=0;j<n;j++) {
      const u=(j+.5)*(len-2)/n-(len-2)/2,k=Math.max(1,Math.round(h/(detail?11:30)));
      for(let r=0;r<k;r++)panel(m,p,u,y+r*h/k+.6,(len-2)/n*(detail?.5:.42),h/k-1.4,.1,pane(m,p,u,y+r*7,0x4a4c4a));
    }
  });
  // Stepped crest of small obelisks, as on Polish Renaissance attics.
  const crest=(x,z,w,d,y,n,h)=>{
    box(x,y,z,w+.8,1.2,d+.8,edge);
    if(!detail)return;
    walls(x,z,w,d).forEach(([p,len])=>{
      const k=Math.max(2,Math.round(len/n));
      for(let i=0;i<k;i++){const q=p((i+.5)*len/k-len/2,0,-.6);m.tower(q[0],y+1.2,q[2],.8,h,.1,edge,4);}
    });
  };
  const slab=(x,z,w,d,y,h,only,bay=4.6)=>{box(x,y,z,w,h-y,d,stone);strips(x,z,w,d,Math.max(1,y+.6),h-Math.max(1,y+.6)-1.6,bay,only);};
  // Podium with the four corner halls and the wings that lead to them.
  slab(0,0,66,146,-4,18,[]);
  slab(42,0,20,43,-4,18,[0,1,2]);
  for(const s of sides) {
    slab(s*46,-65,28,16,-4,18,[0,2]);slab(s*46,65,28,16,-4,18,[0,2]);
    for(const k of sides) {
      const x=s*67.4,z=k*95.2;
      slab(x,z,37,56,-4,18,[0,1,2,3],5.4);
      slab(x,z,29,68,-4,16,[0,2],5.4);
      crest(x,z,37,56,18,7,2.4);
      box(x,18,z,27,5,50,stone);
      if(detail)strips(x,z,27,50,18.4,4.4,5);
      hip(m,x,z,27.6,50.6,23,2.6,roof,7);
    }
    slab(-72,s*46,12,28,-4,18,[1,3]);
  }
  slab(-56,0,48,60,-4,18,[]);
  box(-37,18,0,16,5,36,stone);
  box(38,18,0,18,5,23,stone);
  if(detail)strips(38,0,18,23,18.2,4.6,4);
  crest(0,0,66,146,18,8,2.4);
  // Congress hall.
  const n=detail?32:14;
  lathe(m,-84,-1.5,[[-4,40.5],[17,40.5,stone],[17.6,41.2,edge],[18.6,41,edge],[19,32,roof],[23,31.4,stone],[23.6,32,edge],[24.4,31.6,edge],[28,8,roof],[28.4,2,roof]],n);
  for(let i=0;i<n;i++) {
    const a=-Math.PI/2+(i+.5-n/2)*Math.PI*1.1/n,p=wall(-84+40.35*Math.sin(a),-1.5+40.35*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail||i%2)panel(m,p,0,2,2.4,13,.18,pane(m,p,0,2,0x4a4c4a));
    if(detail&&i%2)figure(m,-84+40.6*Math.sin(a),18.6,-1.5+40.6*Math.cos(a),3,edge);
  }
  // Arms north and south of the tower.
  for(const s of sides) {
    slab(0,s*45,29,46,18,30,[0,1,2,3]);
    crest(0,s*45,29,46,30,6,2);
    slab(0,s*70,19,6,-4,24,[s>0?0:2]);
  }
  // Porch with its columns on the east side.
  const door=wall(52,0,1,0);
  box(54.6,-4,0,5.2,5.4,30,edge);
  if(detail) {
    for(let i=-3.5;i<=3.5;i++)column(m,55.6,1.4,i*3.6,1,14,edge,edge,10);
    for(let i=0;i<4;i++)box(58+i*1.3,-4,0,1.3,4.6-i*1.1,34,edge);
    for(const u of [-7.2,-3.6,0,3.6,7.2])panel(m,door,u,1.6,2,6,.2,dark);
    for(const s of sides){box(62,-4,s*22,4.4,7,4.4,edge);figure(m,62,3,s*22,5,stone);}
  }
  box(55.4,15.4,0,3.6,3.2,30,edge);
  // Tower: four corner turrets, shaft, two set-backs, clock and needle.
  for(const a of sides)for(const b of sides) {
    const x=a*22.6,z=b*26.8;
    slab(x,z,17.6,17.6,18,58,[0,1,2,3],4);
    crest(x,z,17.6,17.6,58,5,2.6);
    box(x,59,z,11,6,11,stone);
    if(detail)strips(x,z,11,11,59.4,5,3.6);
    crest(x,z,11,11,65,4,2);
  }
  slab(0,0,43,37,18,112,[0,1,2,3]);
  slab(0,0,37,43,18,112,[0,1,2,3]);
  crest(0,0,41,41,112,5.4,3.4);
  slab(0,0,35,35,112,134,[0,1,2,3]);
  crest(0,0,35,35,134,5,3.6);
  slab(0,0,25,25,135,146,[0,1,2,3],3.6);
  crest(0,0,25,25,146,4.4,3);
  slab(0,0,17,17,146,170,[]);
  for(const [p] of walls(0,0,17,17)) {
    dial(m,p,156,3.3,night?glow(0xe8e4d4):0xd9d3c2,edge,dark);
    if(detail)for(const s of sides)panel(m,p,s*6.4,148,1.6,20,.35,edge);
  }
  crest(0,0,17,17,170,3.4,3);
  slab(0,0,12.4,12.4,171,184,[0,1,2,3],3);
  crest(0,0,12.4,12.4,184,3,2.4);
  box(0,185,0,9,5,9,stone,6.4,6.4);
  lathe(m,0,0,[[190,2.8],[200,2,edge],[200.6,2.5,edge],[201.4,2.2,edge],[226,.5,gold],[227,1.1,gold],[228.4,.9,gold],[237,.08,gold]],detail?10:6);
  if(detail)for(const s of sides)for(const k of sides)spire(m,s*6.6,k*6.6,184,.9,10,edge,6,gold);
}

// Castle Square is at -Z, the river at +Z.
export function warsawRoyalCastle(m) {
  const {box,detail,night}=m, gold=gilt(m), brick=0xa9604b, trim=0xd9cdb4, tile=0xa2573f, green=0x79a893;
  wash(m,[dark,tile,green],.7,0xffdcb0,.003);
  const o={rows:[[1.6,2.4],[5.2,2.6],[8.8,2]],bay:4.6,size:.32,trim,lip:.3,cornice:trim};
  // Pentagon: square, south, north and the two wings above the Vistula.
  range(m,[-49.6,-27.6],[44.4,-27.6],15,-4,12,7,brick,tile,{...o,hips:[7,7]});
  range(m,[-41,-20.4],[-40,38],15,-4,12,7,brick,tile,{...o,ends:false});
  range(m,[37,-20.4],[37.6,24],14.6,-4,12,7,brick,tile,{...o,ends:false});
  const river={...o,rows:[[1.6,3],[6,4.4],[12,2.4]],only:[-1,1]};
  const cream=0xd6c194,pale=0xe9e0c8;
  range(m,[104.4,-1],[3.6,47.4],17,-11,15.2,5.4,cream,tile,{...river,trim:pale,cornice:pale,hips:[7,0]});
  range(m,[6,47.6],[-43,39],14.4,-11,14.4,5.4,cream,tile,{...river,trim:pale,cornice:pale});
  // Three projections of the river front.
  for(const [a,b] of [[[79,3.6],[86,20]],[[14,34],[20.6,49.2]],[[-43,31],[-44,45.8]]]) {
    range(m,a,b,13,-11,16,6.4,cream,tile,{rows:[[1.6,3],[6,4.4],[12.4,2.4]],bay:4.4,size:.34,trim:pale,cornice:pale,hips:[5,5]});
    if(detail){const [x,z]=b;lathe(m,x-(b[0]-a[0])*.35,z-(b[1]-a[1])*.35,[[20,1.7],[23.4,1.6,pale],[24,2,pale],[26,1,green],[27.6,.5,green],[29.4,.1,gold]],8);}
  }
  // Władysław's tower in the court.
  lathe(m,.6,36,[[-4,3.8],[17,3.8,brick],[17.6,4.2,trim],[18.2,4,trim],[20.4,3,green],[21.4,1.8,green],[24.4,1.6,trim],[25,2,green],[27.4,.5,green],[30,.06,gold]],8);
  // Corner turrets on the square.
  for(const s of sides) {
    const x=s>0?42:-47.4;
    lathe(m,x,-33,[[8.4,1.6],[10.4,2.6,trim],[17,2.6,brick],[17.6,3,trim],[19.6,1.8,green],[21,.9,green],[22.6,.8,green],[25,.05,gold]],8);
  }
  // Sigismund's tower above the gate.
  const x=-4.5,z=-29.4;
  box(x,-4,z,9.4,31,11.4,brick);
  if(detail)for(const [p,w] of walls(x,z,9.4,11.4)) {
    for(const s of sides)for(let i=0;i<9;i++)panel(m,p,s*(w/2-.6),1+i*2.8,i%2?1.4:.9,1.4,.12,trim);
    for(const y of [14,20])panel(m,p,0,y,1.5,2.6,.14,dark);
  }
  box(x,26.6,z,10.2,.9,12.2,trim);
  const gate=wall(x,-35.1,0,-1);
  if(detail){m.arch(...gate(0,0,.12),Math.atan2(gate(0,0,1)[0]-gate(0,0)[0],gate(0,0,1)[2]-gate(0,0)[2]),3.6,5.6,dark,trim);panel(m,gate,0,7,3,3,.2,trim);}
  else panel(m,gate,0,0,3.6,5,.12,dark);
  lathe(m,x,z,[[27.4,5.2],[37,5,brick],[37.6,5.6,trim],[38.4,5.4,trim]],8);
  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2,p=wall(x+4.7*Math.sin(a+Math.PI/8),z+4.7*Math.cos(a+Math.PI/8),Math.sin(a+Math.PI/8),Math.cos(a+Math.PI/8));
    dial(m,p,33.4,1.7,night?glow(0xefe6c4):0x2c3640,gold,gold);
  }
  lathe(m,x,z,[[38.4,5.2],[40.6,4.4,green],[42.4,3,green],[43.4,2.5,green],[47,2.3,trim],[47.6,3,green],[49.4,2.4,green],[51,1.2,green],[54,.7,green],[57.6,.25,green],[58,.7,gold],[58.8,.5,gold],[60,.06,gold]],8);
  if(detail)for(const a of sides)for(const b of sides)spire(m,x+a*4.6,z+b*5.6,27.4,.6,5,trim,4,gold);
}

// Long axis along Z. The mesh facade is woven in the national colours.
export function nationalStadium(m) {
  const {beam,face,detail,night}=m, red=night?glow(0xd8262c):0xb8333a, silver=night?glow(0xd9dde2):0xb9bec4, mast=0xc8ccd0, seat=0x9aa1a8, pitch=0x4f7f45, cloth=0xdfe3e4, concrete=0x8f9294;
  wash(m,[dark],.5,0xdfe8ff,.003);
  const X=132.5,Z=152.5,n=detail?72:24, rows=i=>detail?i%4?seat:red:0xa18188;
  // A rounded rectangle between an ellipse and a box.
  const at=(i,k,y,dx=0)=>{const a=i*tau/n,s=Math.sin(a),c=Math.cos(a),f=(Math.abs(s)**2.5+Math.abs(c)**2.5)**(-1/2.5);return [(X*k+dx)*s*f,y,(Z*k+dx)*c*f];};
  const strip=(i,A,B,col)=>face(col,at(i,...A),at(i+1,...A),at(i+1,...B),at(i,...B));
  for(let i=0;i<n;i++) {
    // Podium, set-back lower storey, woven facade in two bands.
    strip(i,[1.03,-4],[1.03,5],concrete);
    strip(i,[1.03,5],[.9,5.1],0x85888a);
    strip(i,[.9,5],[.92,15],detail&&i%2?dark:0x5d6368);
    strip(i,[.92,15],[.95,15.1],concrete);
    const k=detail?i:i*3,wave=(k%6<3)!==(Math.floor(k/9)%2===0);
    strip(i,[.95,15],[.975,25],wave?red:silver);
    strip(i,[.975,25],[1,37],wave?silver:red);
    face(silver,at(i,1,37),at(i+1,1,37),at(i+1,.985,37.2),at(i,.985,37.2));
    strip(i,[.985,37],[.985,41],0x6a7075);
    // Fabric roof rising to the inner ring, then the glazed collar.
    face(cloth,at(i,.985,41),at(i+1,.985,41),at(i+1,.52,45),at(i,.52,45));
    face(0xb8c4ca,at(i,.52,45),at(i+1,.52,45),at(i+1,.45,45.6),at(i,.45,45.6));
    face(0x9aa3a8,at(i+1,.985,40.8),at(i,.985,40.8),at(i,.45,44.8),at(i+1,.45,44.8));
    face(0xc6cbce,at(i+1,.45,44.8),at(i,.45,44.8),at(i,.45,45.6),at(i+1,.45,45.6));
    // Two tiers of seats.
    face(rows(i),at(i+1,.95,38),at(i+1,.66,20),at(i,.66,20),at(i,.95,38));
    face(concrete,at(i+1,.66,20),at(i+1,.66,17),at(i,.66,17),at(i,.66,20));
    face(rows(i),at(i+1,.68,17),at(i+1,.44,3),at(i,.44,3),at(i,.68,17));
  }
  for(let i=0;i<n;i++)face(pitch,[0,2.9,0],at(i,.45,2.9),at(i+1,.45,2.9));
  // Leaning masts, the cable wheel and the hanging needle.
  const masts=detail?36:12;
  for(let i=0;i<masts;i++) {
    const k=i*n/masts,foot=at(k,.99,5),top=at(k,1.055,49),low=at(k,.985,41);
    beam(foot,top,.7,mast);
    if(detail) {
      beam(top,low,.25,mast);
      beam(top,at(k,.45,46.4),.16,mast);
      if(i%2)beam(at(k,.45,46),[0,72,0],.2,mast);
      if(i%4===1)beam(at(k,.45,45),[0,38,0],.2,mast);
    } else if(i%3===0)beam(at(k,.45,46),[0,72,0],.3,mast);
  }
  lathe(m,0,0,[[33,.3],[38,3.4,mast],[47,3.6,cloth],[48,2,cloth],[70,1.6,mast],[72,2,mast],[74,1.4,mast],[99.4,.2,mast],[100,.05,night?glow(0xff4a3a):red]],detail?12:8);
}

// Rio de Janeiro: Christ the Redeemer, the Sugarloaf, the Maracanã, the Lapa
// arches, the cathedral, the Museum of Tomorrow, the Candelária, the
// Copacabana Palace, the Municipal Theatre and the museum of Niterói.
// Axes and heights: docs/map/world-landmarks.md.
import { angle, block, figure, flag, gilt, glow, hip, inset, lathe, lot, pane, panel, pipe, prism, range, ridged, shell, sides, spire, tau, wall, walls, wash, windows } from './landmark-stonework.js';

const dark=0x2c2f33, granite=0x8d857a, white=0xeeece4;

const rock=[0x78726a,0x6a655e,0x5c5852], forest=[0x324529,0x35492b,0x304328], leaves=[0x3d5427,0x344a22,0x465e2b,0x4e652f];
// Corcovado is not lit at night. The moon gives its hills one tone of blue
// and leaves the trees black. Anything finer is lost in the eight bits of a
// dark colour and turns into a patchwork.
const moonlit=[[0x376a86],[0x375a72],[0x06090a]];
const noise=(a,b,c=0)=>{const s=Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453;return s-Math.floor(s);};

// The game's relief cuts the narrow peaks of Rio off by up to 190 m. This
// puts the missing rock back. levels: [height, its radius in 18 directions,
// from +Z towards +X]. The last ring lies below the relief on every side.
// wooded: whether forest holds on a face, by its run per metre of height,
// its level and its direction. Near by the rock is rough, its edge with the
// forest ragged, and crowns of trees stand on the green and a few on the
// ledges, except where clear.
function peak(m,levels,clear,wooded=run=>run>.66,[stone,ground,crowns]=[rock,forest,leaves]) {
  const k=m.detail?2:1,rows=m.detail?3:1,n=18*k,last=(levels.length-1)*rows;
  const at=(row,i)=>{
    i%=n;
    const j=Math.min(Math.floor(row/rows),levels.length-2),t=row/rows-j,c=Math.floor(i/k),[[y,r],[v,q]]=[levels[j],levels[j+1]];
    const round=r=>i%k?(r[c]+r[(c+1)%18])/2:r[c],d=round(r)+(round(q)-round(r))*t;
    const o=m.detail&&row&&row<last?(noise(row,i)-.5)*Math.min(5,d*.07):0;
    return [(d+o)*Math.sin(i*tau/n),y+(v-y)*t,(d+o)*Math.cos(i*tau/n)];
  };
  for(let row=1;row<=last;row++)for(let i=0;i<n;i++) {
    const j=Math.ceil(row/rows),c=Math.floor(i/k),rough=t=>m.detail?noise(i,row,t)-.5:0;
    const e=(c+1)%18,[[y,r],[v,q]]=[levels[j-1],levels[j]],run=(q[c]+q[e]-r[c]-r[e])/2/(y-v);
    const holds=(t,f)=>wooded(run+f*rough(t),(row-.5)/rows+3*f*rough(t),c+3*f*rough(t));
    // Water has drawn dark streaks down the bare granite.
    const a=at(row,i),b=at(row,i+1),c1=at(row-1,i+1),d=at(row-1,i),tone=t=>holds(t,.16)?ground[(c*7+j*5+t)%ground.length]:stone[Math.floor(stone.length*(.7*noise(i,7)+.3*noise(i,row,t)))];
    m.face(tone(0),a,b,c1);m.face(tone(1),a,c1,d);
    if(!m.detail||run<.05||!holds(4,.3))continue;
    const area=Math.hypot(b[0]-a[0],b[2]-a[2])*Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2]),trees=area/(212-.4*a[1]);
    for(let t=Math.floor(trees+noise(i,row,2));t-->0;) {
      const u=noise(i,row,t+3),v=noise(i,row,t+50),[x,y,z]=[0,1,2].map(q=>(a[q]*(1-u)+b[q]*u)*v+(d[q]*(1-u)+c1[q]*u)*(1-v));
      const size=3.4+3.4*noise(i,row,t+90)-y/150;
      if(!clear(x,y+size,z))tree(m,x,y,z,size,crowns[Math.floor(crowns.length*noise(i,row,t+130))]);
    }
  }
  for(let i=1;i<n-1;i++)m.face(ground[0],at(0,0),at(0,i),at(0,i+1));
}

// A crown with five sides, its foot in the slope.
function tree(m,x,y,z,r,col) {
  const ring=Array.from({length:5},(_,i)=>{const a=(i+x%1)*tau/5;return [x+r*Math.sin(a),y+r*.3,z+r*Math.cos(a)];}),top=[x,y+r*1.05,z],foot=[x,y-r*1.3,z];
  for(let i=0;i<5;i++){const a=ring[i],b=ring[(i+1)%5];m.face(col,foot,b,a);m.face(col,a,b,top);}
}

// The statue looks east over the bay, towards -Z.
export function cristoRedentor(m) {
  const {box,face,beam,skin,detail,night}=m, stone=0xd6d2c4, fold=0xb9b5a8, stairs=0xa9a294, base=0x373737;
  m.floodlight(0xf4f2ff,(code,x,y)=>code===stone||code===fold?.8:code===stairs||code===base?.3:0);
  // Where the relief begins, in the same 18 directions: no trees below.
  const relief=[-150,-335,-400,-430,-425,-412,-414,-401,-372,-285,-195,-167,-150,-170,-178,-172,-140,-100];
  peak(m,[
    [-1.6,[24,21,18,15,13,14,15,17,20,22,20,17,15,13,13,15,18,21]],
    [-12,[56,46,36,29,25,24,25,29,35,39,36,32,29,29,30,34,40,48]],
    [-35,[99,75,58,48,41,37,38,40,46,52,52,49,47,48,52,59,68,83]],
    [-70,[165,120,91,76,64,57,56,57,63,73,76,74,74,77,85,96,111,136]],
    [-115,[249,178,134,112,94,82,80,80,85,99,106,107,110,114,127,145,167,204]],
    [-170,[351,249,186,156,131,114,109,107,112,131,143,148,152,160,178,204,235,204]],
    [-230,[351,326,244,204,171,148,141,136,141,165,184,148,152,209,234,268,235,204]],
    [-300,[351,415,310,260,217,187,178,171,176,206,184,148,152,209,234,268,235,204]],
    [-445,[351,518,387,324,270,233,220,210,215,206,184,148,152,209,234,268,235,204]],
  ],(x,top,z)=>Math.hypot(x,z-6)<31&&top>-24||top>-2||top<relief[Math.round(Math.atan2(x,z)/tau*18+18)%18],(run,j,c)=>run>.66||c<.6&&run>.3||j>6.9&&run>.4&&c<5,night?moonlit:undefined);
  // Terraces with their parapets, the wide stairs and the lift house behind.
  const deck=(z,rx,rz,y0,y1)=>{
    const n=detail?20:10,ring=(k,y)=>Array.from({length:n},(_,i)=>[rx*k*Math.sin(i*tau/n),y,z+rz*k*Math.cos(i*tau/n)]);
    skin(ring(1.04,y0),ring(1,y1),stairs);
    if(detail)for(let i=0;i<n;i++){const a=ring(.98,y1+1)[i],b=ring(.98,y1+1)[(i+1)%n];beam(a,b,.12,fold);beam([a[0],y1,a[2]],a,.1,fold);}
  };
  deck(-3,11,12.5,-9,.6);deck(17,7.5,8.5,-11,-1);
  for(let i=0;i<(detail?6:2);i++)box(0,-4,8.6+i*(detail?.9:2.4),7,4.5-i*(detail?.28:.7),detail?1:2.5,stairs);
  box(-7.4,-10,22,4.4,12.6,4.4,0xc9c4b6);
  // Pedestal of black granite, 8 m, with the chapel door behind.
  box(0,0,0,9.6,1.2,9.6,base);box(0,1.2,0,8.4,6,8.4,base,7.6,7.6);box(0,7.2,0,8.4,.8,8.4,base,7.4,7.4);
  panel(m,wall(0,4.3,0,1),0,.6,2,3.6,.12,night?glow(0xffd9a0):0x6b5c45);
  // Robe: a slim skirt in long folds, wider at the chest.
  const n=detail?24:8;
  const robe=(y,w,d,z=0,k=.06)=>Array.from({length:n},(_,i)=>{const a=i*tau/n,r=1+(detail&&i%2?k:-k)*(detail?1:0);return [w*r*Math.sin(a),y,z+d*r*Math.cos(a)];});
  const rows=[[8,3.05,2.7,0,.05],[9,2.75,2.4,0,.06],[14,2.65,2.25,0,.06],[20,2.9,2.3,-.05,.05],[24,3.1,2.3,-.1,.04],[28.4,3.3,2.2,-.1,.03],[31.4,3.5,2,-.05,.02],[32.6,2.6,1.6,0,0],[33.2,1.15,1.1,-.2,0]];
  for(let i=1;i<rows.length;i++)skin(robe(...rows[i-1]),robe(...rows[i]),stone,i===rows.length-1);
  // The end of the cloak hangs over the left side, a sash crosses the waist.
  if(detail) {
    for(let i=0;i<5;i++)beam([-2.4+i*.42,31,-1.9],[1.2+i*.34,17.5+i*.9,-2.45+i*.06],.2,fold);
    for(const s of sides)for(let i=0;i<3;i++)beam([s*(1+i*.75),9,-2.35+i*.32],[s*(1+i*.8),i?24:21,-2.3+i*.34],.13,fold);
  }
  // Head bowed a little, hair to the shoulders.
  const head=(y,w,d,z)=>Array.from({length:detail?12:6},(_,i,k=detail?12:6)=>[w*Math.sin(i*tau/k),y,z+d*Math.cos(i*tau/k)]);
  const h=[[32.8,1.05,1,-.1],[34,1.35,1.3,-.15],[35.6,1.45,1.45,-.35],[37,1.2,1.25,-.4],[37.8,.6,.65,-.35],[38,.15,.15,-.3]];
  for(let i=1;i<h.length;i++)skin(head(...h[i-1]),head(...h[i]),stone,i===h.length-1);
  if(detail){box(0,34.2,-1.6,1.1,2.1,.5,fold,.9,.4);box(0,33.4,-1.45,.8,.9,.5,fold);}
  // Arms 28 m from hand to hand, the sleeves open towards the ground.
  for(const s of sides) {
    const arm=(x,y0,y1,d,z)=>[[x,y0,z-d*.7],[x,(y0+y1)/2,z-d],[x,y1,z-d*.5],[x,y1,z+d*.5],[x,(y0+y1)/2,z+d],[x,y0,z+d*.7]];
    const cuts=[arm(s*2.4,27.4,32.3,1.5,0),arm(s*5.2,27.9,32.1,1.35,0),arm(s*8.3,27.6,31.9,1.15,0),arm(s*10.6,28.4,31.7,.85,0),arm(s*11.4,29.6,31.5,.6,0)];
    for(let i=1;i<cuts.length;i++)skin(...(s>0?[cuts[i-1],cuts[i]]:[cuts[i],cuts[i-1]]),stone,false);
    const [a,b,c,d,e,f]=cuts.at(-1),cap=(...q)=>face(fold,...(s>0?q:q.reverse()));
    cap(a,b,c,d);cap(a,d,e,f);
    pipe(m,[s*11,30.7,0],[s*12.9,30.8,0],.5,stone,6,.4);
    box(s*13.4,30.4,0,1.3,.55,.95,stone,1.1,.8);
    if(detail)for(let i=0;i<4;i++)beam([s*(3.6+i*2),31.6,-1.2+i*.12],[s*(3+i*1.9),27.9,-1.45+i*.14],.13,fold);
  }
}

// The summit is seen from the Morro da Urca along +X.
export function paoDeAcucar(m) {
  const {box,beam,detail,night}=m, roof=0xcfd3d2, glass=0x5b7078, wallColour=0xd8d2c4;
  wash(m,[...forest,...leaves],.5,0xffe2b8,0);
  // One mass: steep to the west, a long shoulder to the sea in the east.
  peak(m,[
    [0,[20,22,26,34,40,36,27,21,18,18,20,24,34,44,40,30,23,21]],
    [-5,[37,40,47,57,64,60,49,40,36,35,38,44,53,58,56,49,42,38]],
    [-14,[53,57,66,77,84,81,69,58,52,51,54,60,66,68,67,63,58,54]],
    [-30,[70,75,86,102,110,106,91,77,70,68,71,74,75,75,76,75,73,71]],
    [-60,[90,97,113,137,152,144,119,99,88,86,88,88,86,84,85,88,91,91]],
    [-110,[114,123,148,190,223,205,157,126,111,108,109,106,102,99,101,106,111,113]],
    [-170,[133,145,177,241,304,267,189,146,127,124,126,126,123,120,122,127,132,133]],
    [-230,[151,165,203,281,365,315,216,165,144,140,143,144,143,140,142,147,151,151]],
    [-300,[169,185,229,323,436,367,244,185,160,156,159,159,156,152,155,161,167,169]],
    [-400,[187,205,254,363,500,418,276,208,181,176,177,172,165,160,163,172,182,186]],
  ],(x,top,z)=>top>-.5||x<-8&&Math.abs(z-31+x/4)<12,(run,j,c)=>j<2||j<3&&c>1&&c<7);
  // Cable car station on the southern lip and the round roof over the square
  // behind it, as surveyed. The trees leave a lane for the cables.
  const hall=[[-7.5,34.9],[1.5,32.8],[.7,29.1],[9.7,27],[8.1,20.2],[-.9,22.2],[-2.1,17.1],[-11.2,19.2]];
  prism(m,hall,-16,1,wallColour,wallColour);prism(m,inset(hall,.5),1,5.2,glass,glass);prism(m,inset(hall,-.7),5.2,6,roof,roof);
  const shade=[[-1.4,3.7],[5.1,14.8],[12.8,14.5],[18.8,18.8],[18.9,25],[20.3,28.3],[26.9,32],[30.4,27.8],[28.4,22],[30.1,17.9],[26.6,15.6],[30.5,13.5],[22.4,3.9],[10.4,.7]];
  prism(m,shade,3.8,4.3,roof,roof);
  for(const [x,z] of [[4,6],[9,12],[20,7],[25,14.5],[22,21],[25.8,28.4]])beam([x,-6,z],[x,3.9,z],.4,wallColour);
  // Two carrying cables to the map's own station on the Morro da Urca, and a
  // cabin on each.
  const from=[-8,4,27.5], to=[-712,-185,201], sag=12, n=detail?20:5;
  const at=(t,o)=>[from[0]+(to[0]-from[0])*t+o*.31,from[1]+(to[1]-from[1])*t-4*sag*t*(1-t),from[2]+(to[2]-from[2])*t+o*.95];
  for(const o of [-3.2,3.2]) {
    for(let i=0;i<n;i++)beam(at(i/n,o),at((i+1)/n,o),detail?.09:.22,0x33373a);
    if(!detail)continue;
    const [x,y,z]=at(o<0?.34:.66,o);
    beam([x,y,z],[x,y-3,z],.12,0x44484a);
    box(x,y-6,z,6.4,3.2,2.8,night?glow(0xffe4ae):0x9fb4bd);box(x,y-2.8,z,6.6,.3,3,roof);box(x,y-6.3,z,6.6,.4,3,0xd8a83c);
  }
}

// The pitch runs along Z. A white roof of cables and cloth rings it.
export function maracana(m) {
  const {box,face,beam,detail,night}=m, cloth=night?0xb9c6d8:0xf0f1ee, valley=night?0x9aa9bf:0xd9dcdb, concrete=0xc2bdb1, shade=0x7f7b73, lower=[0xe0c14b,0xe0c14b,0xd8b23c,0xdfe4e6,0x2f6fae], upper=[0x2f6fae,0x2f6fae,0x3d7ab5,0x5a90c2,0xdfe4e6], grass=0x4b8a3b;
  wash(m,[dark],.9,0xdbe6ff,.0006);
  const n=detail?120:40;
  // The bowl of 1950 is an ellipse. Like the pitch and the opening of the new
  // roof it leans by 9.4 degrees from the axis of the site.
  const lean=9.4*Math.PI/180,cl=Math.cos(lean),sl=Math.sin(lean);
  const ellipse=(a,b,t,turn=0)=>{const r=1/Math.hypot(Math.sin(t-turn)/a,Math.cos(t-turn)/b);return [r*Math.sin(t),r*Math.cos(t)];};
  const outer=k=>i=>ellipse(142*k,159.5*k,i*tau/n,-lean),inner=k=>i=>ellipse(62*k,78*k,i*tau/n,-lean);
  const strip=(f,g,y0,y1,col)=>{for(let i=0;i<n;i++){const [a,b]=f(i),[c,d]=f(i+1),[u,v]=g(i),[w,e]=g(i+1);face(typeof col==='function'?col(i):col,[a,y0,b],[c,y0,d],[w,y1,e],[u,y1,v]);}};
  const between=(k)=>i=>{const [a,b]=inner(1)(i),[c,d]=outer(.965)(i);return [a+(c-a)*k,b+(d-b)*k];};
  const cut=detail?[0,.33,.66,1]:[0,1],lift=k=>32-8.4*k**1.25;
  for(let j=1;j<cut.length;j++)for(let i=0;i<n;i++) {
    // Every second radius is a valley cable, about a metre lower.
    const p=(q,k)=>{const [x,z]=between(k)(q);return [x,lift(k)-(q%2?1.1*Math.sin(Math.PI*Math.min(.85,.2+k*.65)):0),z];};
    face(i%2?valley:cloth,p(i,cut[j]),p(i+1,cut[j]),p(i+1,cut[j-1]),p(i,cut[j-1]));
  }
  for(let i=0;i<n;i++) {
    const a=between(0)(i),b=between(0)(i+1),c=between(1)(i),d=between(1)(i+1),y=q=>q%2?1:0;
    beam([a[0],31.9-y(i)*.6,a[1]],[b[0],31.9-y(i+1)*.6,b[1]],detail?.45:.9,night?glow(0xe6efff):0xc6cacb);
    beam([c[0],23.4,c[1]],[d[0],23.4,d[1]],detail?1:1.4,0xb7bbbc);
  }
  // Outer wall: open galleries between ribs below the old concrete visor.
  const w=outer(.945),v=outer(1);
  strip(outer(.95),outer(.95),-5,0,concrete);
  for(const [y0,y1,col,k] of [[0,3.4,shade,.93],[3.4,5,concrete,.955],[5,9.6,shade,.93],[9.6,11,concrete,.96],[11,15.4,shade,.935],[15.4,17,concrete,.965]])strip(outer(k),outer(k),y0,y1,col);
  strip(outer(.965),v,17,20.4,concrete);strip(v,outer(.97),20.4,21.2,concrete);strip(outer(.965),outer(.965),20,23.4,shade);
  if(detail)for(let i=0;i<n;i+=2){const [a,b]=w(i),[c,d]=v(i);beam([a*1.012,0,b*1.012],[a*1.02,17,b*1.02],.55,concrete);beam([a*1.02,16,b*1.02],[c*.995,20.2,d*.995],.5,concrete);}
  // Low service buildings around the foot, as surveyed.
  for(const [h,plan] of [[8,[[-187.1,-41.4],[-184.8,-55.7],[-133.2,-47.7],[-136.7,-33.2]]],[8,[[69,137.5],[69.3,150.4],[58.8,158.1],[31.3,167.8],[26.1,168.1],[16.2,157.9],[39.8,152]]],
    [8,[[-67.7,143.2],[-80,149.3],[-97.4,136.6],[-110,122.7],[-107.2,110.4],[-90.3,127.9]]],[8,[[67.9,-142.7],[80.7,-147.8],[107.5,-126.5],[111.1,-120.2],[107.4,-108.7],[89.5,-127]]],
    [8,[[-68.2,-137.3],[-67.7,-149.3],[-58.1,-156.6],[-28,-165.6],[-19.9,-157],[-45.4,-149.9]]],[4,[[128.6,-131.3],[91.8,-156.9],[95.7,-162],[129.7,-132.9]]],[4,[[-118.1,-142.4],[-78,-160.6],[-76,-155.5],[-116.5,-138.3]]]])lot(m,plan,-5,h,concrete,0x9a968c,{bay:6,rows:[[1,2.4]],size:.5,shortest:20});
  // Stands down to the pitch, with stairs in between.
  const rim=i=>{const t=i*tau/n,r=(Math.abs(Math.sin(t+lean)/43)**4+Math.abs(Math.cos(t+lean)/63)**4)**(-1/4);return [r*Math.sin(t),r*Math.cos(t)];};
  const mid=i=>{const [a,b]=rim(i),[c,d]=outer(.93)(i);return [a+(c-a)*.42,b+(d-b)*.42];};
  // Yellow seats below, blue ones above, mixed with others as if at random.
  const stand=(f,g,y0,y1,set,rows=detail?3:1)=>{const at=t=>i=>f(i).map((v,q)=>v+(g(i)[q]-v)*t);for(let j=0;j<rows;j++)strip(at(j/rows),at((j+1)/rows),y0+(y1-y0)*j/rows,y0+(y1-y0)*(j+1)/rows,i=>i%(detail?10:5)===0?0xb9b5aa:set[(i*i*3+i*j*5+j*7+(i>>2))%5]);};
  stand(mid,rim,8.4,1.4,lower);for(let i=0;i<n;i++){const [a,b]=mid(i),[c,d]=mid(i+1);face(concrete,[c,8.4,d],[a,8.4,b],[a,11,b],[c,11,d]);}stand(outer(.925),mid,22.4,11,upper);
  prism(m,Array.from({length:n},(_,i)=>rim(i)),-4,1.2,concrete,0x7b8f62);
  const lay=(x,z,w,d,y,h,col)=>prism(m,[[-w,-d],[w,-d],[w,d],[-w,d]].map(([a,b])=>{const u=x+a/2,v=z+b/2;return [u*cl-v*sl,u*sl+v*cl];}),y,y+h,col,col);
  lay(0,0,68,105,1.2,.08,grass);
  if(detail) {
    for(let i=0;i<6;i++)lay(0,-43.75+i*17.5,68,8.75,1.29,.02,0x5a9a48);
    for(const [x,z,a,b] of [[0,0,68,.3],[0,52.4,68,.3],[0,-52.4,68,.3],[33.9,0,.3,105],[-33.9,0,.3,105]])lay(x,z,a,b,1.34,.02,0xf0f2f0);
  }
  // The two monumental ramps, each under its sloping roof.
  for(const s of sides) {
    const q=(r,o)=>[s*(.984*r-.177*o),s*(.177*r+.984*o)],a=q(134,7.4),b=q(134,-7.4),c=q(231,-7.4),e=q(231,7.4);
    const up=([x,z],y)=>[x,y,z];
    m.skin([a,e,c,b].map(p=>up(p,-5)),[up(a,12.4),up(e,.6),up(c,.6),up(b,12.4)],concrete);
    const f=q(143,8.6),g=q(143,-8.6),h=q(231,-8.6),k=q(231,8.6);
    m.skin([up(f,17.6),up(k,5.6),up(h,5.6),up(g,17.6)],[up(f,18.3),up(k,6.3),up(h,6.3),up(g,18.3)],valley);
    face(shade,up(f,17.6),up(k,5.6),up(h,5.6),up(g,17.6));
    for(let i=0;i<(detail?10:3);i++)for(const o of sides){const t=i/(detail?9:2),p=q(144+86*t,o*6.9);beam(up(p,10.6-10.2*t),up(p,17.7-12*t),.5,concrete);}
  }
}

// Forty-two arches on two floors carry the tram to Santa Teresa along Z.
export function arcosDaLapa(m) {
  const {face,box,beam,detail,night}=m, wallColour=0xf2f0e9, soffit=0xc9c5ba, band=0xdcd8cc;
  wash(m,[],.75,0xfff0d2,.006);
  const L=309,N=42,p=L/N,w=1.75,seg=detail?6:4,R=p/2-.95;
  const at=(z,y,s)=>[s*w,y,z],top=17.6,floor=7.6;
  for(let i=0;i<=N;i++) {
    const z=-L/2+i*p;
    box(0,-4,z,w*2,top+4,1.9,wallColour);
    if(detail)box(0,-4,z,w*2+.7,5.4,2.3,wallColour);
  }
  for(let i=0;i<N;i++)for(const [spring,high] of [[3.9,floor+1.5],[13.4,top]]) {
    const c=-L/2+(i+.5)*p,q=k=>[c-R*Math.cos(Math.PI*k/seg),spring+R*.98*Math.sin(Math.PI*k/seg)];
    for(let k=0;k<seg;k++) {
      const [a,b]=q(k),[d,e]=q(k+1);
      face(wallColour,at(a,b,-1),at(d,e,-1),at(d,high,-1),at(a,high,-1));
      face(wallColour,at(d,e,1),at(a,b,1),at(a,high,1),at(d,high,1));
      if(detail)face(soffit,at(a,b,1),at(d,e,1),at(d,e,-1),at(a,b,-1));
    }
  }
  for(const y of [floor+.7,top])box(0,y,0,w*2+.6,.6,L+1.6,band);
  for(const s of sides)box(s*1.65,top+.6,0,.3,.8,L+1.6,wallColour);
  // Rails and the poles of the overhead wire, and the yellow tram.
  if(!detail)return;
  for(const s of sides)box(s*.55,top+.6,0,.12,.12,L,0x6e6a63);
  for(let i=0;i<10;i++)beam([-1.6,top,-140+i*31],[-1.6,top+6,-140+i*31],.08,0x55585a);
  beam([-.2,top+5.6,-L/2],[-.2,top+5.6,L/2],.03,0x33373a);
  box(0,top+1,38,2.1,1.1,8,0xe0b43a);box(0,top+3,38,2.3,.3,8.6,0xe9e2cf);
  for(let i=0;i<=5;i++)for(const s of sides)beam([s*.95,top+2,34.4+i*1.44],[s*.95,top+3,34.4+i*1.44],.06,0xe0b43a);
  panel(m,wall(0,34,0,-1),0,top+1.4,1.6,.7,.05,night?glow(0xffe9b0):0xfaf4dd);
}

// A cone without its tip. Four strips of glass climb it and meet in a cross.
export function catedralRio(m) {
  const {box,face,beam,detail,night}=m, concrete=0xa2967d, ledge=0xb7aa8f, rib=0x8f846e;
  const glass=[0x3c5f8f,0x8f3d3a,0x4d7c4f,0xb58a34];
  wash(m,[dark],.45,0xffdfae,.003);
  const top=74,at=(i,y)=>{const a=(i+.5)*tau/24,k=y/top,r=(53.4+(15.4-53.4)*k)*1.004;return [r*Math.sin(a),y,r*Math.cos(a)];};
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  for(let i=0;i<24;i++) {
    const strip=i%6===5; // the four faces on the axes
    face(strip?concrete:concrete,at(i,-5),at(i+1,-5),at(i+1,top),at(i,top));
    const out=(p,d)=>{const r=Math.hypot(p[0],p[2]);return [p[0]*(1+d/r),p[1],p[2]*(1+d/r)];};
    if(strip) {
      // Stained glass between two bold ribs, 64 m high.
      const k=(i+1)/6-1,rows=detail?16:4;
      for(let j=0;j<rows;j++) {
        const y0=8+j*62/rows,y1=8+(j+1)*62/rows-(detail?.5:0),l=y=>out(mix(at(i,y),at(i+1,y),.16),.5),r=y=>out(mix(at(i,y),at(i+1,y),.84),.5);
        const c=glass[k];face(night?glow([0x5f8fd8,0xd85f58,0x6fc278,0xf0c25c][k]):c,l(y0),r(y0),r(y1),l(y1));
      }
      for(const t of [.05,.95])for(let j=0;j<(detail?4:1);j++){const h=top/(detail?4:1),q=y=>out(mix(at(i,y),at(i+1,y),t),.7);beam(q(j*h),q((j+1)*h),1.15,ledge);}
      continue;
    }
    // Rows of deep louvres that let the wind through.
    const rows=detail?25:8;
    for(let j=0;j<rows;j++) {
      const h=70/rows,y=2+j*h,a=y0=>out(at(i,y0),.12),b=y0=>out(at(i+1,y0),.12);
      const e=detail?.04:0,l=y0=>mix(a(y0),b(y0),e),r=y0=>mix(a(y0),b(y0),1-e);
      face(dark,l(y+h*.42),r(y+h*.42),r(y+h*.92),l(y+h*.92));
      if(detail)face(ledge,l(y+h*.42),out(l(y+h*.42),.9),out(r(y+h*.42),.9),r(y+h*.42)),face(ledge,out(l(y+h*.05),.9),out(r(y+h*.05),.9),out(r(y+h*.42),.9),out(l(y+h*.42),.9));
    }
    if(detail||i%2)beam(out(at(i,0),.4),out(at(i,top),.4),.5,rib);
  }
  // Crown with the cross of glass on its flat roof.
  lathe(m,0,0,[[top,16.6],[top+3,16.2,ledge],[top+3,15,ledge],[top+1.4,15,concrete]],24);
  const sky=night?glow(0xdfeaff):0xa9c3cf;
  box(0,top+1.4,0,9.8,1.5,31,sky,8.6,30);box(0,top+1.45,0,31,1.5,9.8,sky,30,8.6);
  // Porch over the main steps.
  box(0,-4,-50,21,9.4,12,concrete);box(0,5.4,-51,24,1.1,15,ledge);
  panel(m,wall(0,-56,0,-1),0,.4,15,4.6,.1,night?glow(0xffd894):dark);
  // Round bell tower behind the church, open between its ring floors.
  const [x,z]=[-80.6,50.7],k=detail?16:8;
  lathe(m,x,z,[[-5,2.2],[73,2.2,rib]],k,false);
  for(let i=0;i<8;i++){const a=i*tau/8;beam([x+6.2*Math.sin(a),-5,z+6.2*Math.cos(a)],[x+6.2*Math.sin(a),74,z+6.2*Math.cos(a)],.55,concrete);}
  for(let j=0;j<(detail?10:5);j++){const y=(j+1)*74/(detail?10:5);lathe(m,x,z,[[y-.9,.5],[y-.9,6.9,rib],[y,6.9,ledge],[y,.5,ledge]],k);}
}

// The long roof lies along Z over the pier, its northern end over the bay.
export function museuDoAmanha(m) {
  const {box,face,beam,detail,night}=m, steel=0xeff1f0, pale=0xd3d9da, shade=0x7f8c91, under=0xb9c0c2, glass=night?glow(0xcfe4ff):0x54707c, water=0x5d8791, stone=0xd3cec1, paving=0xcfcabd, green=0x4a6a38;
  wash(m,[water,paving,green],.8,0xe6efff,.004);
  const deck=[[-8.4,168.6],[-14.6,163.5],[-22.5,43.6],[1.4,-162],[11.5,-168.5],[22.4,-160.9],[22.6,46.4],[-.9,165.1]];
  prism(m,deck,-5,1.4,paving,paving);
  // The long pool lies on the western side only.
  prism(m,inset([[-7,163],[-14.6,163],[-22.5,43.6],[1,-152],[9,-152],[-5,150]],2.6),1.3,1.6,water,water);
  // Axis of the hall leans a little against the pier.
  const X=z=>3+(-z)*.048;
  // [z, half width, height of the edge, height of the ridge]
  const line=[[-152,2,16,16.5],[-120,8,13.5,16.9],[-80,13,9.5,18],[-30,16,7.7,18.9],[30,16.6,7.5,18.9],[80,14,8.8,17.8],[118,9,12.2,16.5],[152,2,15.4,16]];
  const S=z=>{let i=1;while(i<line.length-1&&z>line[i][0])i++;const [a,b]=[line[i-1],line[i]],t=(z-a[0])/(b[0]-a[0]);return a.map((v,k)=>v+(b[k]-v)*t);};
  // Seven waves of white fins run along the roof.
  const n=detail?42:14,z0=-152,step=304/n,wave=z=>Math.abs(Math.sin(Math.PI*(z-z0)/304*7));
  const roofAt=z=>{const q=S(z),h=wave(z);return [q[0],q[1]*(.94+.1*h),q[2]-.5+h,q[3]-2.4+2.6*h];};
  for(let i=0;i<n;i++) {
    const a=roofAt(z0+i*step),b=roofAt(z0+(i+1)*step),p=(q,s,k,o=0)=>[X(q[0])+s*q[1]*k,q[3]+(q[2]-q[3])*k+o,q[0]];
    for(const s of sides) {
      // Fixed roof near the ridge, then the wings that follow the sun.
      const f=(c,...q)=>face(c,...(s>0?q.reverse():q));
      f(steel,p(b,s,.42),p(b,s,0),p(a,s,0),p(a,s,.42));
      f(under,p(a,s,.42,-.6),p(a,s,0,-.6),p(b,s,0,-.6),p(b,s,.42,-.6));
      f(under,p(a,s,1,-.1),p(a,s,.42,-.6),p(b,s,.42,-.6),p(b,s,1,-.1));
      f(shade,p(b,s,1),p(b,s,.42),p(a,s,.42),p(a,s,1));
      const lift=i%2?.9:.3,wing=[p(a,s,.44,.3),p(b,s,.44,lift+.3),p(b,s,1.18,lift+.9),p(a,s,1.06,.2)];
      f(i%2?steel:pale,wing[0],wing[3],wing[2],wing[1]);const low=wing.map(([x,y,z])=>[x,y-.25,z]);f(under,...low);f(pale,wing[2],wing[3],low[3],low[2]);f(pale,wing[0],wing[1],p(b,s,.42),p(a,s,.42));f(under,wing[1],wing[2],low[2],low[1]);f(under,wing[3],wing[0],low[0],low[3]);
      if(detail){beam(p(a,s,.44,.1),p(a,s,1.1,.1),.22,steel);beam(p(a,s,0,-.3),p(b,s,1,-.4),.2,under);}
    }
    beam(p(a,0,0),p(b,0,0),detail?.45:.7,steel);
  }
  // Glazed hall below, between z -84 and 84, on a stone base.
  const hall=(k,q=[-84,-40,0,40,84])=>[...q.map(z=>[X(z)+S(z)[1]*k,z]),...q.toReversed().map(z=>[X(z)-S(z)[1]*k,z])];
  prism(m,hall(.86),1.2,4.6,stone,stone);
  // The glass ends inside the roof slab: soffit() is its underside w metres
  // from the axis, .1 higher. The walls follow every wave of the roof.
  const soffit=(z,w)=>{const f=(z-z0)/step,i=Math.min(n-1,Math.floor(f)),b=roofAt(z0+(i+1)*step),[,h,e,r]=roofAt(z0+i*step).map((v,q)=>v+(b[q]-v)*(f-i)),k=w/h;return r+(e-r)*k-(k<.42?.5:.5-.5*(k-.42)/.58);};
  const rows=[-84,...Array.from({length:n},(_,i)=>z0+i*step).filter(z=>Math.abs(z)<83.5),84];
  const ring=y=>hall(.8,rows).map(([x,z])=>[x,y||soffit(z,S(z)[1]*.8),z]);
  m.skin(ring(4.6).reverse(),ring(0).reverse(),glass,false);
  for(const e of sides){const z=84*e,w=S(z)[1]*.8,y=soffit(z,w),q=[-w,-w/2,0,w/2,w].map(u=>[X(z)+u*e,soffit(z,Math.abs(u)),z]);for(let i=1;i<5;i++)face(glass,[X(z),y,z],q[i],q[i-1]);}
  if(detail)for(const s of sides)for(let i=0;i<=20;i++){const z=-84+i*8.4,w=S(z)[1]*.82;beam([X(z)+s*w,4.6,z],[X(z)+s*w,soffit(z,w),z],.18,steel);}
  // Gardens with palms at both ends of the pier.
  for(const q of [[[12,-152],[20,-152],[21.4,-96],[17,-96]],[[9.6,104],[12.2,98],[6,128],[1.4,150],[-1,150],[3.4,128]]])prism(m,q,1.3,1.7,green,green);
  for(const [x,z] of detail?[[15,-147],[17.5,-138],[16,-128],[19,-118],[18,-107],[9,110],[7,120],[3.6,134],[1,144]]:[]) {
    beam([x,1.5,z],[x+.3,8.4,z],.16,0x85786a);
    for(let i=0;i<7;i++){const a=i*tau/7,c=Math.sin(a),s=Math.cos(a);const q=[[x+.3,8.6,z],[x+c*1.6+s*.5,9.1,z+s*1.6-c*.5],[x+c*3,7.4,z+s*3],[x+c*1.6-s*.5,9.1,z+s*1.6+c*.5]];face(green,...q);face(green,...q.map(([u,y,v])=>[u,y-.05,v]).reverse());}
  }
  // Slanted legs carry the two long ends.
  for(const s of sides)for(const e of sides)beam([X(e*84)+s*4,1.4,e*82],[X(e*100)+s*2,S(e*100)[2]+3,e*100],.6,steel);
}

// The front with its two towers looks to the bay, at -Z.
export function candelaria(m) {
  const {box,beam,face,detail}=m, stone=0xd8cbb2, frame=0x8c7763, lead=0xc9c9c0, tile=0xb0684a, gold=gilt(m);
  wash(m,[dark,tile],.8,0xffe0b0,.004);
  const long={bay:6.2,rows:[[3,4],[11,4.2]],size:.3,trim:frame,shape:'round',cornice:frame,out:.4};
  block(m,0,3.4,37,65,-5,17.4,stone,{...long,only:[0,1,3]});
  block(m,0,4.9,42.4,16.4,-5,17.4,stone,{...long,only:[1,3],bay:5});
  box(0,17.6,3.4,35.6,.12,63.6,tile);
  // High nave, crossing and choir.
  block(m,0,6,15,59,17,24,stone,{bay:6,rows:[[18.6,3]],size:.3,trim:frame,cornice:frame,out:.3});
  ridged(m,0,6,59.6,15.6,24.2,3.6,'z',tile,{end:stone});
  block(m,0,4.9,38,13,17,24,stone,{bay:5,rows:[[18.6,3]],size:.3,trim:frame,cornice:frame,out:.3,only:[1,3]});
  ridged(m,0,4.9,38.6,13.6,24.2,3.6,'x',tile,{end:stone});
  // Dome of Lisbon marble on its drum, 63 m to the cross.
  const n=detail?24:10,z=4.9,marble=0xe6e1d2;
  box(0,22,z,17,6,17,stone);
  lathe(m,0,z,[[28,8.3],[29,8.3,marble],[29,7.6,marble],[38,7.6,marble],[38.6,8.5,marble],[39.6,8.4,marble],[39.8,7.5,marble]],n);
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8,p=wall(7.5*Math.sin(a),z+7.5*Math.cos(a),Math.sin(a),Math.cos(a));
    if(detail){m.arch(...p(0,30.6,.12),angle(p),2.4,5.6,pane(m,p,i,31),frame);for(const s of sides)box(...(([x,,y])=>[x,29,y])(p(s*2.3,0,.5)),.7,9,.7,marble);figure(m,...p(0,39.8,.5),2.6,marble);}
    else if(i%2)panel(m,p,0,30.6,3,5.6,.3,dark);
  }
  shell(m,0,z,39.8,7.4,10.4,marble,{n,rows:detail?6:3,rib:lead,ribs:3,top:.88});
  lathe(m,0,z,[[49.8,1.9],[54.6,1.7,marble],[55.2,2.2,marble],[57.6,.4,lead],[58.4,.5,gold],[59,.15,gold]],8);
  beam([0,58.6,z],[0,63,z],.14,gold);beam([-1.2,61.4,z],[1.2,61.4,z],.14,gold);
  // Main front in two orders, with a pediment between the towers.
  const Z=-31.6,p=wall(0,-35.8,0,-1);
  box(0,-5,Z,37.4,25.6,8.4,stone);
  for(const [y,h] of [[9.4,1],[18.6,1.2]])box(0,y,Z,38.4,h,9.4,frame);
  for(const [u,w] of [[-17.8,1.3],[-10.4,1.3],[-4.4,1.1],[4.4,1.1],[10.4,1.3],[17.8,1.3]])if(detail){panel(m,p,u,-1,w,10.4,.5,frame);panel(m,p,u,10.4,w,8.2,.5,frame);}
  for(const u of [-7.2,0,7.2])if(detail)m.arch(...p(u,.4,.2),angle(p),u?2.6:3.6,u?6:7.4,pane(m,p,u,1),frame);else panel(m,p,u,.4,3,7,.2,dark);
  windows(m,p,{w:21,n:3,rows:[[12,5]],size:.38,trim:frame,shape:'round',d:.2});
  for(const s of sides)windows(m,p,{x:s*14.2,w:6,n:1,rows:[[1,5.6],[12,5]],size:.42,trim:frame,shape:'round',d:.2});
  box(0,-5,-37.6,26,5.4,3.6,frame);
  face(stone,p(-10.6,19.8,.2),p(10.6,19.8,.2),p(0,26,.2));
  for(const s of sides)beam(p(s*11,19.8,.3),p(0,26.4,.3),.5,frame);
  ridged(m,0,-32,8,21,19.8,6,'z',tile,{end:stone});
  if(detail)m.arch(...p(0,20.8,.3),angle(p),2.4,2.8,dark,frame);
  beam(p(0,26,0),p(0,30.4,0),.14,gold);beam(p(-1,29,0),p(1,29,0),.14,gold);
  for(const s of sides) {
    const x=s*14.4;
    block(m,x,Z,8.4,8.4,19.8,27,stone,{cornice:frame,out:.5});
    block(m,x,Z,7.4,7.4,27.2,37.4,stone,{cornice:frame,out:.5});
    walls(x,Z,7.4,7.4).forEach(([q])=>{
      if(detail){m.arch(...q(0,28.4,.12),angle(q),2.8,7,dark,frame);for(const u of sides)panel(m,q,u*3.1,27.4,.8,9.4,.35,frame);m.arch(...q(0,21.8,.62),angle(q),2.2,2.4,0xf4f1e6,frame);}
      else panel(m,q,0,28.4,3,7,.1,dark);
    });
    block(m,x,Z,5.6,5.6,37.6,41.6,stone,{cornice:frame,out:.4});
    if(detail)for(const a of sides)for(const b of sides)spire(m,x+a*3.3,Z+b*3.3,37.6,.5,2.6,frame,6,frame);
    lathe(m,x,Z,[[41.8,2.8],[43.4,2.7,lead],[45,1.9,lead],[45.8,.8,lead],[46.2,1,frame],[47.6,.8,frame],[48.6,.15,gold]],8);
    beam([x,48,Z],[x,51,Z],.12,gold);beam([x-.7,50,Z],[x+.7,50,Z],.12,gold);
  }
}

// The beach and the Avenida Atlântica are at -Z.
export function copacabanaPalace(m) {
  const {box,beam,detail,night}=m, plaster=0xf5f3ec, trim=0xe5e1d6, pool=night?glow(0x67b9cc):0x3f9db4, paving=0xcdc5b4, tile=0xc2704e, court=0x454a86, green=0x8d9a5c;
  wash(m,[dark,pool,paving,tile,court,green],.75,0xfff0d0,.004);
  const rows=detail?[[1,3.4],[6,2.6],[9.8,2.5],[13.4,2.5],[17,2.5],[20.6,2.4],[24.2,2.2]]:[[1,4],[6,20]];
  const main=[[-38.6,-4.4],[-36.4,-12.5],[-34.4,-17.9],[-9.7,-15],[14.7,-11.7],[35,-9.5],[39.1,-7.7],[38.4,4.2],[36.2,19],[34.6,24.7],[9,20.6],[-4.8,17.6],[-26.4,17.1],[-38.8,15.3]];
  lot(m,main,-5,27.4,plaster,trim,{bay:3.7,rows,size:.36,trim,shortest:6});
  if(detail)for(const y of [5.2,23.4])prism(m,inset(main,-.35),y,y+.5,trim,trim);
  // Two set-back storeys, then the crest with the name.
  const attic=[[-35,-13.4],[-6.6,-10],[10.5,-8],[35.2,-4.8],[33.6,11],[-6,8.4],[-26.5,12.6],[-36,11.4]];
  lot(m,attic,27.4,33.6,plaster,trim,{bay:3.7,rows:[[28.4,1.9],[31,1.7]],size:.36,trim,shortest:8});
  for(const q of [[[-32,-11.6],[-7.4,-8.6],[-8.2,-2.4],[-32.8,-5.4]],[[-5.4,-8.6],[8.6,-6.8],[7.8,1.6],[-6.2,-.4]],[[11.2,-6.6],[34.2,-3.4],[33.2,4.4],[10.2,1.4]]])m.skin(q.toReversed().map(([x,z])=>[x,33.6,z]),inset(q,1.6).map(([x,z])=>[x,35,z]),tile);
  // Local frame of the front, which runs a few degrees off the site axis.
  const t=Math.atan2(8.4,73.5),p=wall(.4,-13.9,Math.sin(t),-Math.cos(t));
  const slab=(u,y,w,h,d,o,col)=>{const c=[[-w/2,o],[w/2,o],[w/2,o+d],[-w/2,o+d]].map(([a,b])=>{const q=p(u+a,0,b);return [q[0],q[2]];});prism(m,c,y,y+h,col,col);};
  slab(0,-5,18,41.6,7,-6.4,plaster);slab(0,36.6,19,.9,7.6,-6.7,trim);
  windows(m,(u,y,d=0)=>p(u,y,d+.62),{w:16,n:5,rows:detail?[...rows.slice(1),[28.6,2.6],[33,2.4]]:[[6,20],[28.6,6]],size:.4,trim});
  if(detail)for(let i=0;i<15;i++)panel(m,(u,y,d=0)=>p(u,y,d+.8),(i-7)*.86,31.6,.55,1,.05,night?glow(0xffe6b4):0x8b7048);
  flag(m,p(0,0,-3)[0],42,p(0,0,-3)[2],[0x2f8a4a,0xe8c840,0x2f8a4a],3.4,2.2);
  for(const s of sides){slab(s*26,-5,12,33.6,3,-2.1,plaster);windows(m,(u,y,d=0)=>p(u,y,d+.92),{x:s*26,w:11,n:3,rows,size:.4,trim});slab(s*26,28.6,12.8,.8,3.6,-2.4,trim);}
  if(detail)for(const y of [9.4,13,16.6])for(const u of [-14,-10.5,10.5,14,18,-18]){slab(u,y,2.8,.25,1,-.1,trim);beam(p(u-1.4,y+1,.85),p(u+1.4,y+1,.85),.06,trim);}
  // Entrance terrace, the rear wings around the tennis court, and the annex.
  slab(0,-5,58,8.6,6.4,.2,plaster);slab(0,3.6,59,.5,7,0,trim);
  windows(m,(u,y,d=0)=>p(u,y,d+6.7),{w:56,n:14,rows:[[.4,2.8]],size:.6,trim});
  lot(m,[[-37.6,16.8],[-26.4,17.4],[-4.8,17.9],[9,20.9],[34.4,25],[30,50.8],[32,50.9],[29.8,69],[1.2,66.2],[-16.9,62.8],[-46,59.4],[-43.4,41.4],[-41.5,41.5]],-5,10.4,plaster,paving,{bay:4,rows:[[.8,3],[5.6,2.8]],size:.4,trim,shortest:8});
  prism(m,[[-36,21.2],[-.6,25.9],[-2.8,40.2],[-38,35.8]],10.4,10.55,green,green);prism(m,[[-31,24.6],[-8,27.6],[-9.6,38],[-32.6,35]],10.5,10.65,court,court);
  for(const q of [[[1.8,62.6],[2.9,50.3],[29.8,53.6],[28.2,66.7]],[[-45.6,57],[-43.8,44.6],[-14.7,48],[-16.5,60.4]]]){lot(m,q,10.4,15,plaster,tile,{bay:4,rows:[[11.6,2.2]],size:.4,trim});m.skin(inset(q,-.3).map(([x,z])=>[x,15,z]),inset(q,4).map(([x,z])=>[x,17.2,z]),tile);}
  lot(m,[[-13.5,39.2],[4.5,41.8],[1.4,66],[-16.9,62.6]],10.4,16,plaster,trim,{bay:4,rows:[[12,2.4]],size:.4,trim});
  prism(m,[[-16.9,62.8],[-16.2,65.5],[-8.4,67.9],[-.9,68.1],[1.2,66.2]],-5,4,plaster,trim);
  // The pool in its court beside the hotel, with low terraces around it. The
  // ground climbs to the back: court and pool lie at its height there.
  prism(m,[[38,-7],[66,-4.4],[60.4,33.6],[35.6,32]],-5,6.2,paving,paving);
  prism(m,[[44,1.9],[55.6,3.5],[52.1,28.8],[40.5,27.2]],6.2,6.35,pool,pool);
  lot(m,[[29,-21.6],[74.2,-16.2],[67.2,36.3],[62.8,35.7],[69.6,-10],[40.4,-13],[30,-14.3]],-5,9.2,plaster,paving,{bay:4,rows:[[.8,2.8]],size:.5,trim,shortest:12});
  lot(m,[[39.7,-26.6],[71.9,-22.8],[71.1,-16.6],[38.9,-20.4]],-5,3.8,plaster,paving,{bay:4,rows:[[.6,2.4]],size:.5,trim,shortest:12});
  prism(m,[[39.9,-12.9],[66.3,-9.9],[65.8,-4.7],[40.6,-7.7]],-5,3.8,plaster,trim);
}

// The great steps and the eagle face the square at -Z.
export function theatroMunicipalRio(m) {
  const {box,face,beam,detail,night}=m, stone=0xe7dfcb, base=0x7a706a, copper=0x5f9c8c, gold=0xe2b03c, glass=night?glow(0xffcf86):0x3a4a50;
  wash(m,[dark],.75,0xffe0ae,.004);
  const col={bay:4.4,rows:[[7,3.6],[13,3.4]],size:.36,trim:0xf3edde,shape:'round'};
  // Wider and wider towards the stage behind.
  lot(m,[[-30.2,40],[-33.6,37],[-33.2,22.2],[-32.4,13],[-30.6,-12],[-31,-29.5],[-29.4,-34.5],[-24,-37],[4.4,-39],[8.4,-30],[12.4,-19],[17.6,4.5],[23.7,12.8],[28.9,22],[33.8,35.2],[30.9,39.4]],-5,17.6,stone,0x93a79b,col);
  // Foyer front between two round pavilions, square to the axis.
  const F=-37.4,c=-12.2,p=wall(c,F-4,0,-1);
  box(c,-5,F,17,26.4,8,stone);box(c,-5,-28,30,24.2,14,stone);
  box(c,-5,F-.2,17.6,10.6,8.8,base);box(c,5.4,F-.2,18,.7,9.2,stone);
  box(c,18.6,F,18,1.2,9.4,stone);box(c,19.8,F,17.4,1.6,8.4,stone);
  for(let i=0;i<(detail?6:3);i++)box(c,-5,F-5-i*(detail?.8:1.8),17,8.4-i*(detail?1.2:2.6),detail?1:2,0xb9b2a5);
  for(const i of [-1,0,1]) {
    const u=i*4.9;
    if(detail)m.arch(...p(u,.6,.4),angle(p),2.8,4.2,glass,stone);
    m.arch(...p(u,7.2,.12),angle(p),3,8.6,glass,gold);
  }
  for(const i of [-1.5,-.5,.5,1.5])for(const s of detail?[-.75,.75]:[0]) {
    const q=p(i*4.9+s*.62,0,1.1);
    lathe(m,q[0],q[2],detail?[[6.1,.6],[6.6,.5,stone],[16.6,.42,0xe9e4d8],[17.4,.7,gold],[18.6,.72,stone]]:[[6.1,.6],[18.6,.6,stone]],detail?8:4,false);
  }
  if(detail){for(let i=0;i<13;i++)panel(m,p,(i-6)*1.2,19,.8,.8,.75,gold);for(const i of [-1,0,1])figure(m,...p(i*6,21.4,-.6),2.6,i?stone:gold);}
  // Domes of green copper with gilded ribs over the pavilions.
  const n=detail?20:10;
  for(const s of sides) {
    const x=c+s*13,z=F+3.4,r=5.2;
    lathe(m,x,z,[[-5,r+.4],[5.6,r+.4,base],[5.6,r,stone],[18.4,r,stone],[19,r+.9,stone],[20,r+.7,stone],[20,r-.2,stone],[22.4,r-.3,stone]],n);
    for(let i=0;i<8;i++) {
      const a=(i+.5)*tau/8;if(Math.cos(a)>.5)continue;
      if(s*Math.sin(a)<-.5&&Math.cos(a)>-.5)continue;
      const q=wall(x+(r-.12)*Math.sin(a),z+(r-.12)*Math.cos(a),Math.sin(a),Math.cos(a));
      m.arch(...q(0,7.2,.25),angle(q),2.4,8.4,glass,gold);
      if(detail){const e=wall(x+r*Math.sin(a+tau/16),z+r*Math.cos(a+tau/16),0,1)(0,0);lathe(m,e[0]+.4*Math.sin(a+tau/16),e[2]+.4*Math.cos(a+tau/16),[[6,.5],[17.4,.42,0xe9e4d8],[18.4,.7,gold]],8,false);m.arch(...q(0,.4,.6),angle(q),1.8,3.8,dark,base);}
    }
    shell(m,x,z,22.4,r-.4,6.6,copper,{n,rows:detail?6:3,rib:gold,ribs:2,top:.86});
    lathe(m,x,z,[[28.9,1.4],[30.6,1.2,gold],[31,1.6,gold],[32.4,.5,gold],[33.2,.1,gold]],8);
  }
  // Low lantern roof over the foyer stairs.
  box(c,19,-26,17,2.2,13,stone);box(c,21.2,-26,12,2.6,10,copper,8,6);
  // The great dome over the auditorium: green copper under broad gilded ribs,
  // drawn out towards the stage. The eagle spreads its wings on the lantern.
  const X=-7,Z=-3,R=12,k=detail?24:12,at=(i,j)=>{const a=i*Math.PI/k,t=j/5*.86*Math.PI/2;return [X-R*Math.cos(t)*Math.cos(a),24.6+8*Math.sin(t)/Math.sin(.86*Math.PI/2),Z-R*Math.cos(t)*Math.sin(a)];};
  lathe(m,X,Z,[[17.4,R+.4],[24,R+.4,stone],[24.6,R+1,stone],[24.6,R-.2,stone]],detail?24:12);
  box(X,17.4,Z+6.5,2*R+.8,7.2,13,stone);
  const back=([x,y])=>[x,y,Z+13];
  for(let j=0;j<5;j++) {
    for(let i=0;i<k;i++){face(copper,at(i+1,j),at(i,j),at(i,j+1),at(i+1,j+1));if(i%2===0)beam(at(i,j),at(i,j+1),detail?.34:.5,gold);}
    face(copper,at(0,j),back(at(0,j)),back(at(0,j+1)),at(0,j+1));face(copper,back(at(k,j)),at(k,j),at(k,j+1),back(at(k,j+1)));
    for(const t of detail?[0,.25,.5,.75,1]:[0,.5,1])for(const i of t?[0,k]:[k]){const q=o=>{const [x,y,z]=at(i,o);return [x,y,z+13*t];};beam(q(j),q(j+1),detail?.34:.5,gold);}
  }
  face(copper,at(0,5),back(at(0,5)),back(at(k,5)),at(k,5));{const q=Array.from({length:k+1},(_,i)=>at(i,5));for(let i=2;i<=k;i++)face(copper,q[0],q[i],q[i-1]);}
  // Gable which closes the vault towards the stage.
  {const q=[...[0,1,2,3,4,5].map(j=>back(at(k,j))),...[5,4,3,2,1,0].map(j=>back(at(0,j)))];for(let i=2;i<q.length;i++)face(stone,q[0],q[i-1],q[i]);}
  lathe(m,X,Z,[[32.2,2.3],[34,2,stone],[34.3,2.6,gold],[35,1,gold],[35.3,.9,gold]],detail?12:6);
  pipe(m,[X,35.6,Z+.6],[X,37,Z-.8],.55,gold,6,.3);
  for(const s of sides){const q=[[X+s*.3,35.8,Z],[X+s*3,38,Z+.4],[X+s*1.6,35.4,Z+.8]];if(s<0)q.reverse();face(gold,...q);face(gold,...q.toReversed().map(([x,y,z])=>[x,y,z+.06]));}
  // High stage house behind it.
  const stage=[[-22.6,14],[13.1,8.6],[17.2,33.4],[-18.6,39]];
  prism(m,stage,17.4,28.6,stone,copper);
  const lift=(k,y)=>inset(stage,k).map(([x,z])=>[x,y,z]);
  m.skin(lift(-.5,28.6),lift(6.5,33),copper);
}

// A white saucer on a stem above the bay. The ramp comes from -Z.
export function macNiteroi(m) {
  const {box,face,beam,skin,detail,night}=m, shellColour=0xf3f3ee, red=0xb5403a, floor=0xc9c4b6, pool=night?glow(0x6fb0c4):0x5f97a5, glass=night?glow(0xffe2a6):0x353c42;
  wash(m,[dark,red],.75,0xf2f4ff,.004);
  const n=detail?48:20;
  // Forecourt on the headland and the pool below the stem.
  lathe(m,0,0,[[-8,33],[-4,31.5,0x8b8375],[0,31,0x8b8375],[.1,31,floor]],n);
  lathe(m,0,0,[[0,15],[.7,15,floor],[.7,14.3,floor],[.4,14.3,pool]],n);
  lathe(m,0,0,[[.3,4.5],[4.6,4.6,shellColour],[6,6.4,shellColour],[7.4,12,shellColour],[8.6,17,shellColour],[9,17.6,shellColour]],n,false);
  // Sloping band of windows under the wide white rim.
  lathe(m,0,0,[[9,17.4],[11.9,21,glass]],n,false);
  if(detail)for(let i=0;i<n;i++){const a=i*tau/n,q=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];beam(q(17.5,9),q(21.1,11.9),.14,shellColour);}
  lathe(m,0,0,[[11.9,21],[12,21.8,shellColour],[14.8,25,shellColour],[15.1,25,shellColour],[15.5,22,shellColour],[16,8,shellColour],[16,.3,shellColour]],n);
  // Ramp: surveyed from the street in the north, in two bends up to the door.
  const way=[[-7,-63],[3,-62],[8,-60],[10,-56],[6,-48],[2,-44],[.5,-38],[4,-28.5],[9,-31],[13,-37],[15,-42],[13,-45.6],[10,-46.4],[7,-44],[6.4,-39],[11,-27],[8.5,-15.5]],path=[];
  const k=detail?4:1,mix=(a,b,c,d,f)=>b+f/2*(c-a+f*(2*a-5*b+4*c-d+f*(3*b-a-3*c+d)));
  for(let i=0;i<way.length-1;i++)for(let j=0;j<k;j++)path.push([0,1].map(o=>mix(way[Math.max(0,i-1)][o],way[i][o],way[i+1][o],way[Math.min(way.length-1,i+2)][o],j/k)));
  path.push(way.at(-1));
  const len=[0];for(let i=1;i<path.length;i++)len.push(len[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));
  const climb=i=>2.5+6.8*(len[i]/len.at(-1))**1.3;
  const edge=i=>{const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=-(b[1]-a[1])/l*1.6,v=(b[0]-a[0])/l*1.6,[x,z]=path[i],y=climb(i);return [[x+u,y,z+v],[x-u,y,z-v]];};
  const drop=(p,d)=>[p[0],p[1]+d,p[2]];
  for(let i=1;i<path.length;i++) {
    const [a,b]=edge(i-1),[c,d]=edge(i);
    face(red,a,c,d,b);face(shellColour,drop(a,-.7),drop(b,-.7),drop(d,-.7),drop(c,-.7));
    for(const [e,f] of [[a,c],[d,b]]){face(shellColour,drop(e,-.7),drop(f,-.7),drop(f,1.05),drop(e,1.05));const o=(p,q)=>[p[0]+(q[0]-p[0])*.06,p[1],p[2]+(q[2]-p[2])*.06],g=o(e,e===a?b:c),h=o(f,f===c?d:a);face(shellColour,drop(h,0),drop(g,0),drop(g,1.05),drop(h,1.05));}
  }
  if(detail)for(const i of [42,60]){const [x,z]=path[i];lathe(m,x,z,[[-4,.8],[climb(i)-.7,.8,shellColour]],10,false);}
}

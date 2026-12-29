// Midtown Manhattan. Plans in metres along the street grid (+X towards
// Fifth Avenue at the Empire State Building). Roofs must respect the courts.
import { glow, panel, prism, sides, wall } from './landmark-architecture.js';

const limestone=0xd4c8b3, ashlar=0xb7ae9e, granite=0x91887d, roof=0x807d76;
const crown=0xddd4c3, nickel=0xb8c1c6, steel=0x58626a, glass=0x475663, bronze=0xa58a61;

// A quarter starts on the south elevation and finishes on the east one.
// Mirror the measured setbacks, including the returns inside the two wings.
function plan(quarter,x=0,z=0) {
  const half=[...quarter,...quarter.slice().reverse().map(([u,v])=>[u,-v])];
  return [...half,...half.map(([u,v])=>[-u,-v])].map(([u,v])=>[x+u,z+v]);
}

function elevations(outline,draw) {
  for(let i=0;i<outline.length;i++) {
    const [x,z]=outline[i],[u,v]=outline[(i+1)%outline.length];
    const length=Math.hypot(u-x,v-z);
    draw(wall((x+u)/2,(z+v)/2,(z-v)/length,(u-x)/length),length,i);
  }
}

// The continuous wall extends into the DEM. Only the granite toe follows
// the street at each corner, even if the survey arrives after the tower.
function foundation(m,outline,top,col) {
  prism(m,outline,-16,top,col,roof);
  const curb=(h,d)=>outline.map(([x,z])=>{
    const r=Math.hypot(x,z);
    return [x+d*x/r,h,z+d*z/r];
  });
  m.drape(()=>m.skin(curb(-2,.24),curb(1.2,-.08),granite,false));
}

function lamp(m,rgb,day) {
  return m.night?glow(rgb):day;
}

function offices(m,p,width,y,top,seed) {
  // The two end walls and four projecting wings carry the full 42 rows
  // between the 30th and 72nd floor. Deep piers continue past the spandrels.
  const bays=Math.round(width/3), pitch=width/bays, h=(top-y)/42;
  panel(m,p,0,y+.21,width-.46,top-y-.61,.06,glass);
  for(let i=0;i<42;i++) {
    const base=y+i*h;
    panel(m,p,0,base,width-.38,h*.36,.13,i%3?0x837f76:0x958f82);
    const key=(seed*53+i*17+i*i*3)%67;
    if(key<11) {
      const u=((key*5+seed)%bays+.5)*pitch-width/2;
      panel(m,p,u,base+.4*h,pitch*.53,h*.55,.16,
        lamp(m,key%3?0xc6a57a:0x95a8b0,key%2?0x768894:0x394652));
    }
  }
  for(let i=0;i<=bays;i++) {
    const end=i===0||i===bays,w=pitch*(end?.34:.45);
    const x=i*pitch-width/2+(i===0?w/2:i===bays?-w/2:0);
    const d=end?.67:i%3?.26:.49;
    panel(m,p,x,y,w,top-y,d,limestone);
    if(!end&&i!==bays/2)continue;
    // Return the edge of each major pilaster into the glass.
    for(const s of sides) {
      const a=x+s*w/2;
      if(s>0)m.face(ashlar,p(a,y,d),p(a,y),p(a,top),p(a,top,d));
      else m.face(ashlar,p(a,y),p(a,y,d),p(a,top,d),p(a,top));
    }
  }
}

// A dark channel behind the ribs groups windows at the shorter setbacks.
// Keep the rhythm of the window bays at distance without drawing every pane.
function flutes(m,p,w,y,top,n,seed) {
  for(let j=0;j<n;j++) {
    const x=w*((j+.5)/n-.5);
    panel(m,p,x,y+.7,w/n*.46,top-y-1.5,.07,(j+seed)%3?steel:glass);
    const key=(j*7+seed*3)%17;
    if(key<3&&y<290) {
      const floor=(j*3+seed)%Math.floor((top-y)/3.45);
      panel(m,p,x,y+1.05+floor*3.45,w/n*.4,1.82,.14,lamp(m,0xc5a77b,0x70808b));
    }
  }
}

function empireBase(m) {
  const base=[[-64.15,26.7],[64.1,26.7],[64.1,-32.5],[-64.15,-32.5]];
  foundation(m,base,17,ashlar);
  elevations(base,(p,w,i)=>{
    panel(m,p,0,15.6,w,1.4,.24,limestone);
    if(!m.detail)return;
    for(const y of [1.2,7.25,11.68])
      panel(m,p,0,y,w-.9,y<2?4.5:2.57,.09,y<2?glass:steel);
    const n=Math.round(w/8.6);
    for(let k=0;k<=n;k++) {
      const x=(w-1.8)*(k/n-.5);
      panel(m,p,x,.7,1.74,14.9,.2,limestone);
    }
    if(i!==1)return;
    // Bronze storefronts and the taller, tripartite Fifth Avenue portal.
    const h=14.7;
    m.footing(()=>{
      panel(m,p,0,-1.4,12,h+1.4,.38,granite);
      panel(m,p,0,0,10.2,h-1.1,.45,lamp(m,0x907451,glass));
      for(const x of [-4.95,-1.65,1.65,4.95])panel(m,p,x,0,.39,h-.92,.56,bronze);
      panel(m,p,0,4.7,10.6,.58,.62,lamp(m,0xe7c794,bronze));
    },p(0,0)[0],p(0,0)[2],h);
  });
}

function empireSteps(m) {
  // OSM outer plans at the 21st, 25th, 30th, 72nd and 81st floors, then
  // the clipped corners of the upper galleries. The tower is off the centre
  // of the block. Keep its axis just west of the surveyed aerial.
  const courses=[
    [17,75,[[14.1,20.7],[14.1,25.1],[35.45,25.1],[35.45,20.7],[46.95,20.7]]],
    [75,90,[[14.1,20.7],[14.1,25.1],[35.45,25.1],[35.45,7.4],[33.9,7.4]]],
    [90,115,[[27.85,20.7],[27.85,14.25],[33.9,14.25]]],
    [115,255,[[9.1,14.25],[9.1,20.7],[27.85,20.7]]],
    [255,290,[[11.1,14.25],[11.1,18.65],[25.8,18.65]]],
    [290,310,[[20.45,14.25],[22.6,12.22]]],
    [310,320,[[19.53,13.45],[21.62,11.9]]],
    [320,330,[[16.94,10.35],[18.55,9.1]]],
  ];
  for(const [y,top,quarter] of courses) {
    const outline=plan(quarter,-.43,-.13);
    prism(m,outline,y,top,y>=255?crown:limestone,roof);
    elevations(outline,(p,w,i)=>{
      if(w<6.5)return;
      if(y===115&&i%6!==5&&m.detail)offices(m,p,w,y,top,i);
      else if(y>=115)flutes(m,p,w,y,top,Math.round(w/(m.detail?4.9:7.4)),i);
    });
    if(top===320) {
      // One unbroken rail, also around the four clipped corners.
      const rail=plan([[19.47,13.31],[21.48,11.84]],-.43,-.13);
      const edge=h=>rail.map(([x,z])=>[x,h,z]);
      m.skin(edge(320.88),edge(321.12),nickel,false);
      if(m.detail)elevations(rail,(p,w)=>{
        const count=Math.ceil(w/6.6);
        for(let j=0;j<count;j++)panel(m,p,(j/count-.5)*w,320,.17,1.05,0,steel);
      });
    }
  }
  // Continuous elevations where the successive plans line up vertically.
  // The entrance wings flank one deep slot in the podium on each avenue.
  for(const s of sides) {
    const along=(x,z)=>wall(x-.43,s*z-.13,0,s);
    const end=x=>wall(s*x-.43,-.13,s,0);
    if(m.detail) {
      flutes(m,end(46.95),41.4,17,75,11,1+s);
      flutes(m,end(33.9),28.5,90,115,7,4+s);
      flutes(m,along(0,20.7),28.2,17,115,8,3+s);
      for(const t of sides) {
        flutes(m,along(t*41.2,20.7),11.5,17,75,3,5+s);
        flutes(m,along(t*24.78,25.1),21.35,17,90,6,5+t);
        flutes(m,wall(s*35.45-.43,t*16.25-.13,s,0),17.7,75,90,4,7+t);
        flutes(m,along(t*21,20.7),13.7,90,115,4,6+t);
      }
    } else {
      flutes(m,end(46.95),41.4,17,75,5,s+1);
      flutes(m,along(0,20.7),28.2,17,115,4,s+3);
      for(const t of sides)flutes(m,along(t*24.78,25.1),21.35,17,90,3,5+t);
    }
  }
}

// A stack of frusta. Adjacent sections share an edge so only
// the exposed top needs a cap.
function spire(m,n,sections) {
  let prev;
  for(const [y,r,col] of sections) {
    const ring=Array.from({length:n},(_,i)=>{
      const a=2*Math.PI*(i+.5)/n;
      return [Math.sin(a)*r,y,Math.cos(a)*r];
    });
    if(prev)m.skin(prev,ring,col,y===sections.at(-1)[0]);
    prev=ring;
  }
}

function empireMast(m) {
  const {detail,face}=m;
  const n=detail?8:6;
  spire(m,n,[[330,9.1],[338,7.5,ashlar],[343,6.7,crown],[368,4.82,nickel],
    [373,4.49,steel],[378,4.49,lamp(m,0xb8aa8c,glass)],[381,3.3,nickel]]);
  // Fluted mooring mast with a continuous rib on each octagonal facet.
  for(let i=0;i<n;i++) {
    const a=2*Math.PI*i/n,p=wall(0,0,Math.sin(a),Math.cos(a));
    const k=Math.cos(Math.PI/n);
    face(crown,p(-.6,338,7.5*k+.18),p(.6,338,7.5*k+.18),p(.26,378,4.49*k+.12),p(-.26,378,4.49*k+.12));
    if(detail)face(steel,p(.75,343,6.7*k+.07),p(1.72,343,6.7*k+.07),p(1.18,368,4.82*k+.07),p(.5,368,4.82*k+.07));
  }
  const beacon=lamp(m,0xef3825,0x9b3729);
  spire(m,4,[[381,2.1],[400.3,1.79,steel],[401,1.79,beacon],
    [421.35,1.08,nickel],[422,1.08,beacon],[442.1,.47,nickel],[443.18,.42,beacon]]);
}

export function empireState(m) {
  m.floodlight(0xffedd4,(code,x,y)=>{
    if(code!==crown&&code!==ashlar&&code!==nickel)return 0;
    if(y>=381)return .14;
    if(y>=330)return .77;
    if(y>=290)return .66;
    return y>=255?.34:0;
  });
  empireBase(m);
  empireSteps(m);
  empireMast(m);
}

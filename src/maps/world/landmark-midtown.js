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
// the street. Add joints where a long wall crosses a sharp change of grade
// on the 1200-sample page, keeping the upper courses perfectly horizontal.
function foundation(m,outline,top,col,joints) {
  prism(m,outline,-16,top,col,roof);
  const street=outline.flatMap((p,i)=>[p,...(joints[i]||[])]);
  const curb=(h,d)=>street.map(([x,z])=>{
    const r=Math.hypot(x,z);
    return [x+d*x/r,h,z+d*z/r];
  });
  m.drape(()=>m.skin(curb(-2,.24),curb(1.2,-.08),granite,false));
}

function lamp(m,rgb,day) {
  return m.night?glow(rgb):day;
}

// A single pane behind the projecting piers reads as two or three adjacent
// windows. Keep alternate groups at distance, with taller panes so that
// the same rooms still register when a whole storey is less than a pixel.
const roomLights=[0xefc38d,0xbecfd6,0xd7ac7e,0xf6dca8,0xa5b9c3];
function suites(m,p,w,bays,sill,h,rows,seed) {
  const pitch=w/bays,step=w<20?5:3;
  // Keep the window head below the next setback, even on the last floor.
  const height=(m.detail?.54:.82)*h;
  let key=(seed+1)*97;
  for(let i=0;i<rows;i+=step) {
    key=key*48271%2147483647;
    const floor=i+key%step;
    if(floor>=rows)break;
    if(!m.detail&&i%(2*step)===0)continue;
    const n=2+((key>>4)&1),first=(key>>6)%(bays-n+1);
    const x=(first+n/2)*pitch-w/2;
    panel(m,p,x,sill+(floor+.54)*h-height,(n-.55)*pitch,height,.14,
      lamp(m,roomLights[(key>>10)%roomLights.length],key%2?0x798c99:0x334350));
  }
}

function offices(m,p,width,y,top,seed) {
  // Between floors 30 and 72 the four projecting wings show each storey.
  // Pair the spandrels on the two long returns, keeping the floor pitch
  // for the individual lit panes. Piers continue past the spandrels.
  const bays=Math.round(width/3),pitch=width/bays,h=(top-y)/42;
  const step=width>30?2:1;
  panel(m,p,0,y+.21,width-(m.detail?.46:pitch*.55),top-y-.31,.06,glass);
  if(m.detail)for(let i=0;i<42;i+=step)
    panel(m,p,0,y+i*h,width-.38,h*.36,.21,i%3?0x706e69:0x948d81);
  suites(m,p,width,bays,y+.4*h,h,42,seed);
  for(let i=0;i<=bays;i++) {
    const end=i===0||i===bays,w=pitch*(end?.34:.45);
    if(end&&!m.detail)continue;
    const x=i*pitch-width/2+(i===0?w/2:i===bays?-w/2:0);
    const d=end?.67:i%3?.26:.49;
    panel(m,p,x,y,w,top-y,d,end||i%3===0?limestone:0xbcb4a5);
    if(!end)continue;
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
  if(!m.detail) {
    if(y<115&&w<20)return;
    n=y>=115?Math.round(w/11.5):w<30?1:Math.floor(w/12);
  }
  const pitch=w/n;
  for(let j=0;j<n;j++) {
    const x=(j+.5)*pitch-w/2;
    panel(m,p,x,y+.7,pitch*.46,top-y-1.5,.07,(j+seed)%3?glass:0x657682);
  }
  if(y>=290||w<18||n<2)return;
  const groups=m.detail&&top-y>90?2:1,floors=Math.floor((top-y)/(groups*3.45));
  for(let i=0;i<groups;i++) {
    const key=seed*13+y+i*7,first=key%(n-1);
    const floor=i*floors+key%floors;
    for(let j=first;j<=first+1;j++)
      panel(m,p,(j+.5)*pitch-w/2,y+1.05+floor*3.45,pitch*.4,1.82,.14,
        lamp(m,roomLights[key%roomLights.length],0x718692));
  }
}

function empireBase(m) {
  const base=[[-64.15,26.7],[64.1,26.7],[64.1,-32.5],[-64.15,-32.5]];
  foundation(m,base,17,ashlar,{1:[[64.1,-.8]],2:[[46.28,-32.5],[-33.9,-32.5]]});
  elevations(base,(p,w,i)=>{
    panel(m,p,0,15.6,w,1.4,.24,limestone);
    panel(m,p,0,1.2,w-.9,4.5,.09,glass);
    if(m.detail) {
      for(const y of [7.25,11.68])panel(m,p,0,y,w-.9,2.57,.09,steel);
      const n=Math.round(w/12.6);
      for(let k=0;k<=n;k++) {
        const x=(w-1.8)*(k/n-.5);
        panel(m,p,x,.7,1.74,14.9,.2,limestone);
      }
      if(i%2===0)panel(m,p,0,1.4,9.2,3.9,.14,lamp(m,0xe3b478,0x637681));
    }
    if(i!==1)return;
    // Bronze storefronts and the taller, tripartite Fifth Avenue portal.
    const h=14.7;
    m.footing(()=>{
      panel(m,p,0,-1.4,12,h+1.4,.38,granite);
      panel(m,p,0,0,10.2,h-1.1,.45,glass);
      panel(m,p,0,0,9.78,4.7,.5,lamp(m,0xf1c588,0x65737c));
      for(const x of [-4.95,-1.65,1.65,4.95])panel(m,p,x,0,.39,h-.92,.56,bronze);
      panel(m,p,0,4.7,10.6,.58,.62,lamp(m,0xe7c794,bronze));
    },p(0,0)[0],p(0,0)[2],0,h);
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
    // Separate the receding courses in daylight, preserving the crown wash.
    const recessed=!m.night&&(y===255||y===310);
    prism(m,outline,y,top,y<255?limestone:recessed?ashlar:crown,roof);
    elevations(outline,(p,w,i)=>{
      if(w<6.5)return;
      if(y===115&&i%6!==5)offices(m,p,w,y,top,i);
      else if(y>=115)flutes(m,p,w,y,top,Math.round(w/5.5),i);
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
    flutes(m,end(46.95),41.4,17,75,8,1+s);
    flutes(m,end(33.9),28.5,90,115,4,4+s);
    flutes(m,along(0,20.7),28.2,17,115,6,3+s);
    for(const t of sides) {
      flutes(m,along(t*41.2,20.7),11.5,17,75,2,5+s);
      flutes(m,along(t*24.78,25.1),21.35,17,90,4,5+t+s);
      flutes(m,wall(s*35.45-.43,t*16.25-.13,s,0),17.7,75,90,2,7+t);
      flutes(m,along(t*21,20.7),13.7,90,115,2,6+t);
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

// Chrysler Building, Lexington Avenue. The east side follows two different
// oblique party walls. The light courts above the low transverse plinth stay open.
const brick=0xd8d4c9, ivory=0xe5e2d8, black=0x30363a, chrome=0xc8d2d6;
const normals=[[0,1],[1,0],[0,-1],[-1,0]];

function chryslerBase(m) {
  const podium=[[-31.95,32.12],[19.21,32.12],[21.93,13.4],[22.96,6.53],
    [28.05,-12],[30.92,-21.7],[31.1,-30.46],[-31.95,-30.46]];
  foundation(m,podium,15,granite,{6:[[15.06,-30.46]]});
  const hPlan=(west,south,east,north,ne)=>[
    [west,south],[east,south],[21.93,13.4],[14.22,13.4],[14.22,-12],
    [ne,-12],[ne,north],[west,north],[west,-12],[-14.22,-12],[-14.22,13.4],[west,13.4],
  ];
  const lower=hPlan(-31.95,32.12,19.21,-30.46,28.05);
  lower.splice(6,1,[30.92,-21.7],[31.1,-30.46]);
  const middle=hPlan(-26.23,25.89,20.21,-24.73,25.65);
  const upper=hPlan(-23.32,23.02,20.79,-22.14,23.07);
  const collar=[[-14.22,20.34],[14.22,20.34],[14.22,-19.1],[-14.22,-19.1]];
  for(const [outline,y,Y] of [[lower,15,50],[middle,50,70],[upper,70,80],[collar,80,90]]) {
    prism(m,outline,y,Y,y===50||y===80?0xc3bdb0:brick,roof);
    elevations(outline,(p,w,i)=>{
      if(w<12)return;
      if(y===15) {
        if(!m.detail&&w<40)return;
        flutes(m,p,w,y,Y,Math.round(w/(w>40?4.1:5.5)),i);
        if(m.detail&&w>40)for(const h of [26.1,38.2])panel(m,p,0,h,w-.21,.94,.18,ivory);
      } else {
        if(!m.detail)return;
        const longWing=y===50&&w>30;
        // One recess on the short returns and below the 87 m frieze.
        const rows=longWing?5:w>=14&&y<80?2:1;
        const h=((y===80?87:Y)-y)/rows;
        for(let j=0;j<rows;j++)panel(m,p,0,y+(j+.21)*h,w-1.2,h*.52,.09,steel);
      }
    });
  }
  {
    const z=(podium[0][1]+podium.at(-1)[1])/2;
    const p=wall(-31.95,z,-1,0);
    if(m.detail)for(const s of sides)for(let j=0;j<5;j++)
      panel(m,p,s*(11.8+4.34*j),.45,3.07,12.95,.09,glass);
    m.footing(()=>{
      panel(m,p,0,-1,16.2,14,.2,black);
      for(let j=-3;j<=3;j++) {
        if(m.detail)panel(m,p,j*2.1,0,1.76,11.8-.48*Math.abs(j),.28,steel);
        if(Math.abs(j)<=1)panel(m,p,j*2.1,0,1.76,4.6,.35,lamp(m,j?0xd9ac73:0xf1cd97,glass));
      }
    },-31.95,z,0,13);
  }
  elevations(collar,(p,w)=>{
    panel(m,p,0,87.02,w,2.93,.19,black);
    if(!m.detail)return;
    // Bright hubcaps on the continuous black automobile frieze.
    for(const x of [-.29*w,0,.29*w]) {
      const rim=i=>{
        const a=(i+.5)*Math.PI/4;
        return p(x+1.36*Math.cos(a),88.5+1.36*Math.sin(a),.32);
      };
      for(let j=2;j<8;j++)m.face(chrome,rim(0),rim(j-1),rim(j));
      m.face(steel,p(x-.89,88.5,.4),p(x,87.61,.4),p(x+.89,88.5,.4),p(x,89.39,.4));
    }
  });
  // Four separate OSM parts at 89–91 m, projecting beyond the frieze.
  // Keep their ridged upper faces even in the distant silhouette.
  for(const s of sides)for(const t of sides) {
    const p=wall(s*14.22,t===1?20.34:-19.1,s*Math.SQRT1_2,t*Math.SQRT1_2);
    const tip=p(0,90.8,4.54);
    for(const u of sides) {
      m.face(chrome,p(0,91.16,-1.96),p(u*1.73,89.36,-1.96),tip);
      if(m.detail)m.face(nickel,p(u*1.73,89.36,-1.96),p(0,88.42,-1.96),tip);
    }
  }
}

// A pair on each elevation. The ridged neck springs from the chamfer
// beneath the 61st floor and narrows to a separate, hooked beak.
function eagle({face,detail},p,x) {
  const crest=p(x,200.45,2.54),chin=p(x,198.71,2.71),hook=p(x,198.46,4.32);
  const brow=p(x,199.86,4.11);
  for(const s of sides) {
    const root=p(x+s*1.25,198.92,-.75),eye=p(x+s*.81,199.8,2.83);
    const keel=p(x,195.58,-.75);
    const side=(col,...pts)=>face(col,...(s<0?pts:pts.reverse()));
    if(!detail) {
      side(chrome,root,hook,crest);
      side(nickel,root,keel,hook);
      continue;
    }
    side(nickel,keel,chin,eye,root);
    side(chrome,root,eye,crest,p(x,199.39,-.76));
    side(ivory,crest,eye,brow);
    side(steel,eye,chin,hook);
    side(chrome,eye,hook,brow);
    side(black,p(x+s*.82,199.77,2.51),p(x+s*.83,199.45,2.69),p(x+s*.81,199.73,2.98));
  }
}

function chryslerShaft(m) {
  const shaft=plan([[14.22,17.53]]);
  prism(m,shaft,90,185,m.detail?brick:0x78858d,roof);
  const shoulders=plan(m.detail?[[9.58,17.53],[9.58,12.61],[12.86,9.59],[14.22,9.59]]:
    [[9.58,17.53],[14.22,9.59]]);
  prism(m,shoulders,185,199,ivory,roof);
  elevations(shaft,(p,w,i)=>{
    const rows=26,h=93/rows;
    if(m.detail)for(let j=0;j<rows;j++) {
      const band=j%4===0?black:j%3===0?0x596e7a:glass;
      panel(m,p,0,91.5+j*h,w-1.95,h*.58,.08,band);
    }
    suites(m,p,w,8,91.58,h,rows,i+12);
    for(let j=-3;j<=3;j++) {
      const major=Math.abs(j)===2;
      panel(m,p,j*w/8,90,major?2.08:1.28,95,.27,major?ivory:0xc2beb3);
    }
    panel(m,p,0,185,17.23,13.49,.08,black);
    for(const j of m.detail?[-2,-1,0,1,2]:sides)
      panel(m,p,j*3.48,185,1.62,14-1.07*Math.abs(j),.17,brick);
    for(const s of sides)eagle(m,p,s*8.18);
  });
}

function chryslerCrown(m) {
  const {detail,face}=m;
  // Each band contracts towards the round lip. All four faces start and
  // finish at the same height along the diagonal seams.
  const radii=[12.12,11.1,10.04,8.62,6.82,4.96,3.86,2.84];
  const heights=[227,235,242,249,256,262,267,272];
  const xs=detail?[-1,-.77,-.26,.26,.77,1]:[-1,-.44,.44,1];
  const trim=lamp(m,0xc9d0d4,0xe6e9e7),pane=0x1a2733;
  for(const [nx,nz] of normals) {
    const p=wall(0,0,nx,nz);
    const mid=Math.sqrt(1-xs[xs.length/2]**2);
    const arc=(r,h)=>xs.map(t=>p(t*r,h-r*.83*(1-Math.sqrt(1-t*t)/mid),r));
    let sill=arc(radii[0],heights[0]);
    const foot=xs.map(t=>p(10.54*t,199,Math.abs(t)===1?10.54:14.1));
    for(let j=1;j<foot.length;j++) {
      face(j%2?nickel:chrome,foot[j-1],foot[j],sill[j],sill[j-1]);
    }
    // The narrow louvres between the eagles converge at the springing.
    for(const j of detail?[-3,-2,-1,0,1,2,3]:sides) {
      const x=j*(detail?1.92:2.85),h=24.6-1.35*Math.abs(j);
      const d=14.25-h*.072;
      face(steel,p(x-.6,200.4,14.25),p(x+.6,200.4,14.25),
        p(x+.39,200.4+h,d),p(x-.39,200.4+h,d));
    }

    for(let i=1;i<radii.length;i++) {
      const r=radii[i],y=heights[i];
      const crest=arc(.48*radii[i-1]+.52*r,y-1.02),lip=arc(r,y);
      for(let j=1;j<xs.length;j++) {
        const a=sill[j-1],b=sill[j],c=crest[j],d=crest[j-1];
        face(j%2?0xcad1d5:0xa1b1bb,a,b,c,d);
        face(trim,d,c,lip[j],lip[j-1]);
        if((j===1||j===xs.length-1)&&i>4)continue;
        // Project on the sloped steel panel and fan the points outwards.
        const point=(u,t)=>a.map((v,k)=>
          ((1-u)*v+u*b[k])*(1-t)+((1-u)*d[k]+u*c[k])*t+(k===0?nx:k===2?nz:0)*.085);
        const t=(xs[j]+xs[j-1])/2;
        face(pane,point(.15-.14*t,.11),point(.85-.14*t,.11),point(.5+.48*t,.86));
      }
      sill=lip;
    }
    for(let j=1;j<xs.length;j++)
      face(chrome,sill[j-1],sill[j],p(xs[j]*.72,282,.72),p(xs[j-1]*.72,282,.72));
  }
  spire(m,4,[[282,.72*Math.SQRT2],[303,.54,lamp(m,0x8999a1,chrome)],
    [318.9,.13,lamp(m,0x9eadb5,nickel)]]);
}

export function chrysler(m) {
  m.floodlight(0xe1ecf6,(code,x,y)=>{
    if(code!==chrome&&code!==nickel)return 0;
    return y>=199?.23:y>=185?.12:0;
  });
  chryslerBase(m);
  chryslerShaft(m);
  chryslerCrown(m);
}

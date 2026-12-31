// Buckingham Palace and the Victoria Memorial. +Z is the front towards The
// Mall. The origin is the middle of the east range.
import { gable, glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const portland=0xd9d5ca, pale=0xeae7dd, ash=0xb3aea2, shade=0x918c81;
const bath=0xcfb78a, honey=0xddc89f, umber=0xa58d63;
const lead=0x8d9396, copper=0x8fb09c, glass=0x424c55, black=0x25272b;
const gold=0xe0ad35, marble=0xf0eee8;

const front={stone:portland,trim:pale,dim:ash}, garden={stone:bath,trim:honey,dim:umber};

// Fixed pattern of occupied rooms, independent of random state and LOD.
const lit=(m,i,j)=>m.night&&(i*7+j*5)%11<2?glow(0xffd99a):glass;

// One regular range of sash windows. Rows are [sill, height, width, head].
function windows(m,p,from,to,count,rows,tone) {
  // Distant garden walls keep half their bays, drawn wider.
  const wide=!m.detail&&tone===garden?1.45:1;
  if(wide>1)count=Math.ceil(count/2);
  const step=(to-from)/count;
  for(let i=0;i<count;i++) {
    const u=from+(i+.5)*step;
    rows.forEach(([y,h,w,head=0],j)=>{
      const pane=lit(m,i+Math.round(Math.abs(from)),j);
      if(!m.detail)return panel(m,p,u,y,w*wide,h,.14,pane);
      panel(m,p,u,y-.25,w+.7,h+.5,.1,tone.trim);
      panel(m,p,u,y,w,h,.16,pane);
      if(!head)return;
      panel(m,p,u,y+h+.25,w+1.1,.32,.4,tone.trim);
      if(head===2||head===3&&i%2)m.face(tone.trim,p(u-w/2-.6,y+h+.57,.4),p(u+w/2+.6,y+h+.57,.4),p(u,y+h+1.25,.4));
    });
  }
}

function parapet(m,p,u,w,y,h,tone) {
  panel(m,p,u,y,w,h,.02,tone.dim);
  panel(m,p,u,y+h-.28,w,.28,.1,tone.trim);
  if(!m.detail)return;
  const n=Math.max(1,Math.round(w/4.6));
  for(let i=0;i<=n;i++)panel(m,p,u+(i/n-.5)*(w-.8),y,.8,h,.12,tone.trim);
}

// Rusticated base, plain walls, cornice and a leaded roof behind a parapet.
function range(m,x,z,w,d,h,tone,base=true) {
  const {box,detail}=m;
  box(x,-5,z,w,h+5,d,tone.stone);
  box(x,h-1.5,z,w+1.3,.75,d+1.3,tone.trim);
  box(x,h-.75,z,w-.5,.8,d-.5,lead);
  if(!detail)return;
  box(x,h-2.5,z,w+.35,.4,d+.35,tone.dim);
  if(base)box(x,6,z,w+.5,.5,d+.5,tone.trim);
  box(x,-5,z,w+.4,5.8,d+.4,tone.dim);
}

const four=[[1.4,3,1.35],[7.6,3.7,1.5,3],[13.1,2.7,1.45,1],[17.7,1.9,1.4]];

function eastRange(m) {
  const {box,detail,beam}=m, H=22.9;
  range(m,0,2.9,81,13.8,H,front);
  for(const s of sides)range(m,s*47.05,0,13.4,23,H+.4,front);
  range(m,0,3,18.6,18.6,H+.7,front);
  const p=wall(0,9.8), q=wall(0,12.3), back=wall(0,-4,0,-1);
  for(const s of sides) {
    windows(m,p,s>0?9.6:-40.2,s>0?40.2:-9.6,7,four,front);
    const e=wall(s*47.05,11.5);
    windows(m,e,-5.6,5.6,3,four,front);
    if(detail)for(const u of [-6.1,-2,2,6.1]) {
      panel(m,e,u,7,1.15,13.5,.32,pale);
      panel(m,e,u,19.6,1.6,.9,.42,ash);
    }
    gable(m,wall(s*47.05,12.1),13.8,5,H+.4,2.7,lead,pale);
    box(s*47.05,H,-3,9.5,2.4,9.5,portland);
    parapet(m,p,s*24.9,30.6,H,1.5,front);
    // Outer return walls continue around the forecourt pavilions.
    windows(m,wall(s*53.75,0,s,0),-10.5,10.5,5,four,front);
    windows(m,back,s>0?10:-39,s>0?39:-10,7,four,garden);
    parapet(m,back,s*25,30,H,1.5,garden);
    // Side carriage arches.
    if(detail)m.arch(...p(s*24.9,0,.2),0,3.3,5.2,black,pale);
    else panel(m,p,s*24.9,0,3.2,5,.2,black);
  }
  // The royal balcony, below the central pediment.
  windows(m,q,-6.1,6.1,3,four.slice(1),front);
  for(const u of detail?[-8.4,-6.6,-2.05,2.05,6.6,8.4]:[-7.5,-2.05,2.05,7.5]) {
    if(detail)lathe(m,u,12.75,[[7,.72],[7.5,.62,pale],[19.2,.54,pale],[20.3,.85,ash]],7,false);
    else panel(m,q,u,7,1.1,13.3,.4,pale);
  }
  box(0,6.1,13.3,13.4,.55,2.4,pale);
  panel(m,wall(0,14.5),0,6.65,13.4,1,0,ash);
  if(detail)for(let i=0;i<9;i++)panel(m,wall(0,14.5),(i-4)*1.6,6.65,.35,1,.08,pale);
  gable(m,wall(0,13),19.4,4.2,H+.7,3.3,lead,pale);
  if(detail) {
    const t=wall(0,13);
    m.face(ash,t(-7.4,H+1.1,.06),t(7.4,H+1.1,.06),t(0,H+3.45,.06));
    lathe(m,0,13.05,[[H+1.15,.8],[H+2,1,pale],[H+2.9,.3,pale]],6,false);
  }
  box(0,H+.7,5.8,20.4,3.4,5.6,portland);
  box(0,H+4.1,5.8,21,.5,6.2,pale);
  if(detail) {
    m.arch(...q(0,0,.2),0,3.7,5.7,black,pale);
    for(const s of sides)m.arch(...q(s*5.2,0,.15),0,1.9,4.4,black,pale);
    // Chimney stacks along the inner edge of the roof.
    for(const x of [-34,-22,-12,12,22,34])box(x,H,-.6,3.2,2.9,1.7,portland,2.8,1.4);
  } else panel(m,q,0,0,3.6,5.4,.2,black);
  // Flagstaff. The standard changes with the court, so the staff stays bare.
  beam([0,H+5,4.5],[0,H+17.5,4.5],.16,pale);
}

const three=[[1.3,2.9,1.35],[7.2,3.6,1.45,1],[13.2,1.8,1.35]];

function wings(m) {
  const {box,detail}=m;
  for(const s of sides) {
    // Side ranges of the quadrangle, slightly unequal in depth.
    const x=s>0?46.3:-45.6, w=s>0?11.4:12.1;
    range(m,x,-43.7,w,63.6,18.6,garden);
    for(const [k,n] of [[1,14],[-1,12]]) {
      const p=wall(x+s*k*w/2,-43.7,s*k,0), L=k>0?31:27;
      windows(m,p,-L,L,n,three,garden);
      parapet(m,p,0,62,18.6,1.35,garden);
    }
    if(detail)for(const z of [-22,-34,-46,-58,-68])box(x,18.6,z,2,3,3.6,bath,1.7,3.2);
    // Glazed corridors against the quadrangle walls.
    box(s*38.4,-3,-17.3,4,9,26,bath);
    box(s*38.6,-3,-66.5,4.6,9,27,bath);
    const end=s>0?53.8:-52.1, mid=s>0?40.8:-39.7;
    range(m,mid,-93.5,Math.abs(end-mid)*2,26.6,18.6,garden);
    const g=wall(mid,-106.8,0,-1);
    windows(m,g,-10,10,5,three,garden);
    parapet(m,g,0,24,18.6,1.35,garden);
    windows(m,wall(end,-93.5,s,0),-12,12,5,three,garden);
    // Low corner pavilions of the garden front.
    range(m,end-s*3.1,-104,6.4,10.8,18.9,garden);
  }
  // Service court and ballroom, on the southern side.
  range(m,-65,-67.4,36.6,14.8,17.2,garden);
  range(m,-58,-89.4,11.4,28.6,16.8,garden);
  range(m,-74,-92.9,18.8,36,18.2,garden);
  gable(m,wall(-74,-75),18.4,35.8,18.2,4.8,lead,bath);
  windows(m,wall(-74,-110.9,0,-1),-8,8,5,[[1.5,4.4,1.6,1],[9.4,4.2,1.5]],garden);
  windows(m,wall(-83.4,-92.9,-1,0),-16,16,8,[[1.5,4.4,1.6,1],[9.4,4.2,1.5]],garden);
  windows(m,wall(-65,-60,0,1),-16.5,16.5,9,three,garden);
}

function stateRooms(m) {
  const {box,detail}=m, H=21.4;
  range(m,0,-91.2,55,36.8,H,garden);
  const g=wall(0,-109.6,0,-1), court=wall(0,-72.8);
  const rows=[[1.6,4,1.6],[8,4.6,1.75,1],[15.7,1.8,1.7]];
  for(const s of sides) {
    windows(m,g,s>0?7.6:-20.4,s>0?20.4:-7.6,3,rows,garden);
    parapet(m,g,s*14,13,H,1.5,garden);
    windows(m,court,s>0?9:-27,s>0?27:-9,4,rows,garden);
    parapet(m,court,s*18,19,H,1.5,garden);
    // Corinthian end bays, open over a balustraded base.
    const e=wall(s*24.3,-110,0,-1);
    box(s*24.3,-4,-109.9,7.2,10.6,1.8,bath);
    box(s*24.3,18.4,-109.9,7.6,2.7,2,honey);
    panel(m,e,0,7.4,5.2,10.8,.12,umber);
    panel(m,e,0,8,1.8,4.8,.2,glass);
    for(const u of detail?[-3,-1.6,1.6,3]:[-2.8,2.8])
      m.tower(s*24.3+u,6.6,-110.5,.52,11.8,.44,honey,detail?7:4);
    box(s*24.3,H,-100,7.4,3.4,17,bath);
    box(s*24.3,H+3.4,-100,8,.4,17.6,honey);
  }
  // Curved bow under its low copper dome.
  const n=detail?28:12, r=7.05;
  lathe(m,0,-108.2,[[-4,r+1.1],[6,r+1.1,bath],[6.5,r+1.5,honey],[6.55,r,umber],[18.4,r,bath],[18.6,r+.4,honey],
    [20.6,r+.4,honey],[20.8,r+1,honey],[21.3,r+1,honey],[22.6,r,umber],[22.7,r-.6,honey],[24.7,r*.74,copper],[25.9,r*.38,copper],[26.4,.3,copper]],n,false);
  for(let i=-2;i<=2;i++) {
    const a=Math.PI+i*.56, s=Math.sin(a),c=Math.cos(a), p=wall((r+.02)*s,-108.2+(r+.02)*c,s,c);
    panel(m,p,0,7.6,1.9,5.6,.14,glass);
    if(detail) {
      panel(m,p,0,13.4,2.6,.4,.35,honey);
      panel(m,p,0,15.7,1.7,1.7,.12,umber);
    }
    panel(m,wall((r+1.1)*s,-108.2+(r+1.1)*c,s,c),0,1.4,1.8,3.8,.14,glass);
  }
  for(let i=-3;i<3;i++) {
    const a=Math.PI+(i+.5)*.56;
    m.tower((r+.55)*Math.sin(a),6.5,-108.2+(r+.55)*Math.cos(a),.5,11.9,.43,honey,detail?7:4);
  }
  // Two-storey entrance portico in the quadrangle.
  box(0,-4,-77.2,15.4,10.6,24.2,bath);
  box(0,6.6,-81,14.6,12.4,16.4,bath);
  box(0,18.8,-77.3,16.4,2.5,24.6,honey);
  gable(m,wall(0,-64.9),17,24.6,21.3,3.6,copper,honey);
  if(detail) {
    const t=wall(0,-64.9);
    m.face(umber,t(-6.7,21.7,.06),t(6.7,21.7,.06),t(0,24.35,.06));
    for(const x of [-6.5,0,6.5])m.tower(x,x?22:25,-65.6,.5,2.2,.22,honey,6);
  }
  const q=wall(0,-72.8), low=wall(0,-65.1);
  for(const u of [-4.3,0,4.3])panel(m,q,u,8,2,6,.12,glass);
  for(const u of [-4.9,0,4.9])panel(m,low,u,0,2.5,5,.12,black);
  for(const u of detail?[-7,-5.6,-1.9,1.9,5.6,7]:[-6.6,-2,2,6.6])m.tower(u,6.6,-66,.6,12.2,.5,honey,detail?8:4);
  box(0,H,-92,17,3.6,12,bath);
  box(0,H+3.6,-92,17.8,.5,12.8,honey);
  if(detail)for(const s of sides)for(const z of [-80,-88,-98])box(s*15,H,z,2,3.2,4,bath,1.7,3.6);
}

// Single-storey colonnades screening the gardens on both sides of the yard.
function screens(m) {
  const {box,detail}=m;
  for(const s of sides) {
    const len=38.4, x=s*(54+len/2), z=-12.8;
    box(x,-3,z-1.6,len,8.2,1.4,bath);
    box(x,4.7,z,len,1.5,4.8,honey);
    box(s*73,-3,z,7.4,9.7,5.6,bath);
    box(s*91,-3,z,3.4,9.6,5.4,bath);
    const n=detail?14:6;
    for(let i=0;i<n;i++) {
      const u=s*(55.6+(i+.5)*34.6/n);
      if(Math.abs(Math.abs(u)-73)<4)continue;
      m.tower(u,-1,z+1.7,.42,5.8,.36,honey,detail?6:4);
    }
  }
}

function memorial(m) {
  const {box,beam,detail}=m, z=109.5, n=detail?28:9;
  lathe(m,0,z,!detail?[[-3,9],[1.5,8.6,ash],[1.55,6.2,pale],[7.2,5,marble],[7.75,3,ash]]:[[-3,9],[.7,9,ash],[.75,8.2,pale],[1.5,8.2,marble],[1.55,6.2,pale],[3.2,5.4,marble],[6.6,4.9,marble],[7.2,5.4,ash],[7.7,5.4,pale],[7.75,3,ash]],n,false);
  for(const s of sides)box(s*16.6,-2,z,3,3.6,9,marble);
  box(0,7.7,z,4.8,1.4,4.8,marble);
  box(0,9.1,z,4.1,8.4,4.1,marble,3.6,3.6);
  box(0,17.4,z,4.9,.9,4.9,pale);
  box(0,18.3,z,3.4,1.1,3.4,marble,2,2);
  // Queen Victoria faces The Mall. Truth, Justice and Charity share the plinth.
  for(let i=0;i<4;i++) {
    const a=i*tau/4,s=Math.sin(a),c=Math.cos(a), at=(u,y,d)=>[c*u+s*d,y,z-s*u+c*d];
    if(detail)m.arch(...at(0,11.4,2.05),a,2.5,4.4,shade,pale);
    const [x,,v]=at(0,0,3);
    if(!detail) {
      m.tower(x,7.7,v,1.4,6.4,.4,marble,5);
      continue;
    }
    lathe(m,x,v,[[7.7,1.5],[10.6,1.15,marble],[12.4,.75,pale],[13.2,.85,marble],[13.6,.32,pale],[14.3,.3,marble]],8,false);
    const b=a+tau/8;
    lathe(m,3.5*Math.sin(b),z+3.5*Math.cos(b),[[7.7,1],[9.9,.7,pale],[11,.6,marble],[11.7,.22,pale]],6,false);
    // Marble prows on the diagonals of the basin.
    const [e,,f]=[6.9*Math.sin(b),0,z+6.9*Math.cos(b)];
    lathe(m,e,f,[[1.5,1.4],[3.4,1.5,marble],[5,.5,pale]],7,false);
  }
  // Winged Victory with Constancy and Courage, in gilt bronze.
  lathe(m,0,z,[[19.3,1.5],[20.1,1.25,gold],[20.4,.75,gold]],8,false);
  for(const s of sides)m.tower(s*.95,19.5,z+.3,.55,1.9,.22,gold,6);
  lathe(m,0,z,[[20.3,.75],[22,.42,gold],[23.1,.52,gold],[23.6,.2,gold],[24.3,.22,gold]],7,false);
  for(const s of sides)m.face(gold,[s*.25,22.7,z-.2],[s*1.9,24.2,z-.7],[s*1.5,22.3,z-.6],[s*.4,21.5,z-.2]);
  beam([.35,23.2,z],[.75,25.1,z+.25],.14,gold);
}

export function buckingham(m) {
  // White lamps along the forecourt and round the memorial.
  m.floodlight(0xffe3b8,(code,x,y,z)=>{
    if(code===glass||code===black||code===lead)return .03;
    if(z>80)return .95;
    if(z>-8)return .34+.4*Math.max(0,1-Math.max(0,y)/34);
    return .2;
  });
  eastRange(m);
  wings(m);
  stateRooms(m);
  screens(m);
  m.footing(()=>memorial(m),0,109.5);
}

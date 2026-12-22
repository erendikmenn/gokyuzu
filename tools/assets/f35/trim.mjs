import { tyre, aviator } from '../lib/airshow-trim.mjs';
import { cut, door, level, well } from '../lib/airframe-bay.mjs';
import { doorOutlines, plain } from './livery.mjs';
import { eye, back, belly } from './body.mjs';

const black = '#191b22', nickel = '#90959b', fog = '#aab1b8', steel = '#444957';
const tau = Math.PI * 2;
const Z = [0,0,1];

export function trim(a) {
  // Modelled around the old tailpipe, then scaled and moved up to the fuselage.
  const G=.9, at0 = z => 5.24+(z-6.28)*.86;
  const ring = (r,z,t) => [Math.cos(t)*r*G,Math.sin(t)*r*G+.026,at0(z)];
  const mat = a.paint('titanium',{rough:.4,metal:.693});
  sensor(a);
  const colors = ['#858381','#757578','#a09988','#787778','#9b9285','#85807e','#686a6b'];
  // Faceted, heat-tinted petals. Dark overlap, silver edges and a bronze
  // reflection just inside the lip help the silhouette at chase-camera size.
  a.rod(null,'solid',black,[0,.026,at0(6.28)],[0,.026,at0(6.35)],.663*G,{sides:48});
  a.grid(null,'solid','#302d31',48,1,(u,v)=>ring(.662-.13*v,6.334+.96*v,tau*u),{reverse:true,wrapU:true});
  a.rod(null,mat,'#494643',[0,.026,at0(6.31)],[0,.026,at0(7.18)],.641*G,{sides:48,endRadius:.541*G,open:true});
  const n=24;
  for (let i=0;i<n;i++) {
    const at=(fraction,r,z)=>ring(r,z,tau*(i+fraction)/n);
    const A=at(.013,.677,6.494), B=at(.987,.677,6.494);
    const C=at(.958,.555,7.328), D=at(.501,.551,7.396), E=at(.042,.555,7.328);
    const M=at(.5,.639,6.944), P=at(.492,.521,7.37);
    const color=colors[(i*3)%colors.length];
    for (const [j,k,tint] of [[A,B,'#a29889'],[B,C,color],[C,D,'#ac9d82'],[D,E,'#c3b598'],[E,A,colors[i%7]]]) {
      a.face(null,mat,tint,[j,k,M]);
    }
    a.face(null,mat,'#3d3938',[at(0,.621,6.511),at(0,.516,7.309),P,at(1,.516,7.309),at(1,.621,6.511)]);
    a.face(null,mat,'#b7a791',[E,D,P,at(0,.516,7.309)]);
    a.face(null,mat,'#9c8a72',[D,C,at(1,.516,7.309),P]);
    a.rod(null,mat,steel,A,E,.008,{sides:5});
    for (const u of [.258,.73]) a.ellipsoid(null,mat,'#aea9a2',at(u,.678,6.603),[.018,.018,.025],{sides:6,rings:4});
    a.rod(null,mat,'#746355',at(.52,.484,6.531),at(.52,.51,7.25),.008,{sides:6});
  }
  for (const [r,z,t,tint] of [[.677,6.453,.029,steel],[.689,6.49,.019,fog],[.674,6.548,.024,steel],
    [.52,6.71,.024,'#614734'],[.463,6.44,.043,'#343137'],[.407,6.42,.008,'#79573e'],[.247,6.39,.044,'#332c30']]) {
    a.ring(null,mat,tint,[0,.026,at0(z)],Z,r*G,t*G,{sides:48,rings:6});
  }
  a.node('nozzle_1',[0,.026,at0(7.25)]);
  for (const [id,xyz] of [['beacon_top',[0,1.009,-.12]],['beacon_bottom',[0,-.945,-.2]],['tail',[0,.675,4.95]]]) {
    a.node('light_'+id,xyz);
    a.ellipsoid(null,'solid',nickel,xyz,[.073,.038,.092],{sides:14,rings:6});
    a.ellipsoid(null,'solid',id==='tail'?'#ece9e5':'#a9342b',xyz,[.048,.055,.059],{sides:14,rings:6});
  }
}

// The faceted window of the targeting sensor under the nose: dark coated panes in
// a slim frame, an angular fairing behind.
export function sensor(a) {
  const mat='titanium', frame='#8f959b';
  // Two rings of corners (starboard half mirrored): where it meets the belly, and its flat floor.
  const top=[[0,-6.98],[.17,-6.80],[.225,-6.46],[.15,-6.12],[0,-6.0]], low=[[0,-6.80],[.105,-6.71],[.135,-6.47],[.085,-6.27],[0,-6.2]];
  const roof=(x,z)=>belly(x,z)+.012, floor=-.625;
  const T=top.map(([x,z])=>[x,roof(x,z),z]), L=low.map(([x,z])=>[x,floor+(z>-6.3?.03:0),z]);
  const flip=(p,s)=>[p[0]*s,p[1],p[2]];
  for (const s of [-1,1]) for (let i=0;i<4;i++) {
    const quad=[T[i],T[i+1],L[i+1],L[i]].map(p=>flip(p,s));
    const mid=quad.reduce((m,p)=>m.map((v,k)=>v+p[k]/4),[0,0,0]);
    const pane=i<3, out=[s*.012,-.006,(mid[2]+6.5)*.02];
    a.face(null,'solid',pane?frame:'#5b626b',quad,{reverse:s<0});
    if (pane) a.face(null,mat,['#6a6a86','#74708c','#5c6a86'][i],quad.map(p=>p.map((v,k)=>v+(mid[k]-v)*.14+out[k]*.5)),{reverse:s<0});
  }
  const base=[...L,...L.slice(1,-1).reverse().map(p=>flip(p,-1))];
  a.face(null,'solid',frame,base,{reverse:false});
  const mid=[0,floor,-6.5];
  a.face(null,mat,'#666a86',base.map(p=>p.map((v,k)=>v+(mid[k]-v)*.12-(k===1?.004:0))),{reverse:false});
}

// Floor, sloping rear bulkhead and the deck behind it, following the rails. Without
// them the glass opens into the hollow hull. Part of the exterior cabin only: the
// flight deck hides it.
function tub(a, part) {
  const front=-5.95, bulk=-2.94, rear=-2.6, floor=.235;
  const rail=(z)=>back(z,1,0);
  const deck=(z)=>rail(z)[1]-.03;
  a.grid(part,'solid','#15181d',14,2,(u,v)=>{
    const z=front+(bulk-.16-front)*u;
    return [rail(z)[0]*.915*(2*v-1),floor,z];
  });
  a.grid(part,'solid',([,y])=>y>.62?'#2c3036':'#1c2026',8,3,(u,v)=>{
    const y=floor+(deck(bulk)-floor)*(1-v), z=bulk-.16*v;
    return [rail(z)[0]*(.915+.085*(1-v))*(2*u-1),y,z];
  });
  a.grid(part,'solid','#2b2e33',10,2,(u,v)=>{
    const z=bulk+(rear-bulk)*u;
    return [rail(z)[0]*(2*v-1),deck(z),z];
  });
  for(const s of [-1,1]) a.box(part,'solid','#3b4046',[s*.15,.6,-3.1],[.045,.72,.05],{rotation:[.2,0,0]});
}

export function cabin(a) {
  const part = a.node('interior_lite');
  const pilot = a.node('pilot',[0,0,0],part);
  aviator(a,pilot,eye);
  tub(a,part);
  const box=(color,p,size,radius=0,rotation)=>a.box(part,'solid',color,p,size,{radius,rotation});
  box('#272c34',[0,.39,-3.94],[.78,.32,1.68],.07);
  box('#1e2229',[0,.878,-3.357],[.507,.93,.23],.062,[.17,0,0]);
  box('#50545a',[0,1.254,-3.283],[.393,.36,.235],.062);
  box('#25282b',[0,1.247,-3.388],[.34,.322,.126],.044);
  box('#252a31',[0,.918,-4.583],[.824,.384,.315],.06,[.08,0,0]);
  box('#171c22',[0,1.106,-4.581],[.812,.064,.308],.03);
  box('#323f46',[0,.95,-4.417],[.754,.23,.029]);
  a.ellipsoid(part,'solid','#232730',[0,.769,-4.853],[.445,.235,.626],{sides:24,rings:12});
  for (const s of [-1,1]) {
    box(steel,[s*.388,.72,-3.899],[.168,.196,1.17],.038);
    a.rod(part,'solid','#bdad78',[s*.202,1.048,-3.498],[s*.123,.741,-3.805],.024,{sides:10});
    a.rod(part,'solid','#43484b',[s*.205,1.374,-3.255],[s*.266,.724,-3.238],.023,{sides:9});
    for(let i=0;i<7;i++) box(i===4?'#c9a943':nickel,[s*.418,.833,-4.312+i*.088],[.022,.03,.024]);
  }
}

// The legs swing forward about the X axis through their hip (see model.js) and
// stow inside the door outlines.
const roof = { nose:.13, main:.09 };
const mirror = outline => outline.map(([x,z])=>[-x,z]);

function bays(a) {
  const hull=a.root, doors=[];
  for (const s of [-1,1]) for (const name of ['nose','main']) {
    const outline=s<0?mirror(doorOutlines[name]):doorOutlines[name], main=name==='main';
    // The wing root reaches into the main wells. Nothing shows it from outside.
    if (main) cut(hull,'solid',outline,{top:.12});
    const skin=cut(hull,'skin',outline,{top:.12,sheet:main?-.76:-.4});
    const y=level(skin), [x,z0]=outline[0], z=(z0+outline[1][1])/2;
    const cover=a.node('gear_door_'+name+(s<0?'_L':'_R'),[x,y(x,z),z]);
    door(a,cover,'skin',skin,outline,{plain,thick:.026,frames:main?5:4,rim:'#6d747d',inside:'#dfe3e0'});
    if (main) well(a,hull,'solid',outline,y,{roof:roof.main,tint:'#d5d8d5',frame:'#b4bab9'});
    else doors.push(y);
  }
  const half=doorOutlines.nose;
  well(a,hull,'solid',[...half.slice(0,3),...mirror(half).slice(0,2).reverse(),half[3]],
    (x,z)=>doors[x<0?0:1](x,z),{roof:roof.nose,tint:'#d5d8d5',frame:'#b4bab9'});
}

// Compact custom supports for the shared game wheels. Each entire moving leg is
// grouped into a single rigid draw, including the small fittings.
export function wheels(a) {
  bays(a);
  for(const s of [0,-1,1]) {
    const main=!!s, end=main?(s<0?'main_L':'main_R'):'nose';
    const x=s*1.384,z=main?1.245:-4.62,base=-1.91;
    const radius=main?.393:.277, half=main?.14:.089;
    const lx=s*1.13, hip=[lx,main?-.66:-.57,main?1.40:-4.212];
    const hub=[x,base+radius,z];
    a.node('contact_'+end,[x,base,z]);
    const root=a.node('gear_'+end,hip);
    const pivot=main?root:a.node('gear_nose_steer',hip,root);
    const wheel=a.node('wheel_'+end,hub,pivot);
    tyre(a,wheel,hub,radius,half);
    const tube=(p,q,r,color=fog,sides=14)=>a.rod(pivot,'solid',color,p,q,r,{sides});
    // Along the leg from the hip (0) to axle height (1), `ahead` in front of it.
    const foot=[lx,main?hub[1]:-1.28,z];
    const leg=(t,ahead=0,out=0)=>[lx+out,hip[1]+t*(foot[1]-hip[1]),hip[2]+t*(foot[2]-hip[2])-ahead];
    const wide=main?.08:.16, front=main?.24:.27;
    // The trunnion lies on the hinge axis, so its ends stay put.
    tube(leg(0,0,-wide),leg(0,0,main?.14:wide),.056,steel);
    tube(leg(0),leg(.62),.076,'#dfe1de',18);
    tube(leg(.62),leg(.665),.086,steel,18);
    tube(leg(.665),leg(1),.05,'#c6cbcd',16);
    for(const t of [.14,.36,.55]) tube(leg(t),leg(t+.026),.084,t===.36?steel:fog,16);
    // Folding drag brace, retraction jack and torque links.
    tube(leg(.55,.055),leg(.28,front),.03,'#dfe1de');
    tube(leg(.28,front),leg(.05,front*1.5),.034);
    tube(leg(.28,front,-.045),leg(.28,front,.045),.027,steel,10);
    tube(leg(.18,.05),leg(.33,front*.8),.018,'#d9dcdc',8);
    for(const t of [.59,.93]) tube(leg(t,.045),leg(.76,.15),.025,nickel,8);
    tube(leg(.76,.15,-.04),leg(.76,.15,.04),.022,steel,8);
    a.cable(pivot,'solid','#303543',[leg(.05,.03,-.082),leg(.35,.02,-.094),leg(.62,.05,-.09),leg(.8,.09,-.065),leg(.97,.03,-.055)],.012,{sides:6});
    if (main) {
      tube([lx-s*.07,hub[1],z],[x+s*(half+.02),hub[1],z],.047,steel);
      // Brake stack between the leg and the rim.
      tube([lx+s*.06,hub[1],z],[x-s*.09,hub[1],z],radius*.4,'#5b6168',20);
      tube([lx+s*.066,hub[1],z],[lx+s*.08,hub[1],z],radius*.47,'#8d9398',20);
      tube(leg(.94,-.068),leg(.72,-.068),.02,nickel,8);
    } else {
      tube([-half-.055,hub[1],z],[half+.055,hub[1],z],.036,steel);
      for(const l of [-1,1]) {
        tube(foot,[l*.125,-1.39,z],.038,'#dfe1de');
        tube([l*.125,-1.39,z],[l*.125,hub[1],z],.035,'#dfe1de');
      }
      tube(leg(.5,.045),leg(.5,.17),.094,steel,20);
      tube(leg(.5,.17),leg(.5,.195),.078,'#ececd6',20);
      a.node('light_landing',leg(.5,.21),pivot);
    }
  }
}

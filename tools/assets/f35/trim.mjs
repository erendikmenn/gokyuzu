import { aircrew, seatOutside } from './aircrew.mjs';
import { cut, door, level, well } from '../lib/airframe-bay.mjs';
import { doorOutlines, plain } from './livery.mjs';
import * as THREE from 'three';
import { eye, back, under, belly } from './body.mjs';

const nickel = '#90959b', fog = '#aab1b8', steel = '#444957';
const tau = Math.PI * 2;
const Z = [0,0,1];

// The nozzle has fifteen broad flaps that overlap and end in a sawtooth. Everything that widens and narrows with the
// thrust is in one node, `nozzle_flaps`: model.js leans it about its front edge. The exit is modelled half open.
const axis=.026, hot=[5.33,6.5];
function nozzle(a, mat) {
  const on = (r,z,t) => [Math.cos(t)*r,Math.sin(t)*r+axis,z];
  const n=15, step=tau/n, part=a.node('nozzle_flaps',[0,axis,hot[0]]);
  // Dark collar with a toothed edge that the flaps come out of.
  a.grid(null,mat,'#2b2c30',60,1,(u,v)=>on(.606+.012*v,5.3+.075*v,tau*u),{wrapU:true});
  a.grid(null,'solid','#17181b',48,1,(u,v)=>on(.588-.02*v,5.22+.5*v,tau*u),{wrapU:true});   // (behind the gap at the hinges)
  for (let i=0;i<n*2;i++) {
    const t=k=>(i+k)*step/2;
    a.face(null,mat,i%2?'#34363b':'#2f3136',[on(.619,5.374,t(0)),on(.612,5.47,t(.5)),on(.619,5.374,t(1))]);
  }
  const outer=['#8e8c89','#85847f','#96938d','#8a8683','#7f7d7b'], inside=['#4a4340','#3f3a39','#463e39'];
  // Radius from front to exit, a little convex; each flap lies over the next one along its left edge.
  const radius=(v,u)=>.603-.03*v-.1*v**1.7+.017*(1-u);
  const end=u=>hot[1]-.115*Math.abs(2*u-1)**1.15;
  for (let i=0;i<n;i++) {
    const at=(u,v,inset=0)=>{ const z=hot[0]+.05+(end(u)-hot[0]-.05)*v; return on(radius((z-hot[0])/(hot[1]-hot[0]),u)-inset,z,(i-.06+1.14*u)*step); };
    const tint=new THREE.Color(outer[(i*3)%5]), pale=new THREE.Color('#a59f94'), burnt=new THREE.Color('#6f6864');
    a.grid(part,mat,([,,z])=>{
      const v=(z-hot[0])/(hot[1]-hot[0]);
      return tint.clone().lerp(burnt,.75*Math.max(0,1-Math.abs(v-.66)/.2)).lerp(pale,Math.max(0,(v-.84)/.12)*.8).toArray();
    },4,9,(u,v)=>at(u,v));
    a.grid(part,mat,inside[i%3],4,5,(u,v)=>at(u,.22+.78*v,.05),{reverse:true});
    // Thick pale end, and the raised edge over the neighbour.
    a.grid(part,mat,'#837e75',4,1,(u,v)=>at(u,1,.05*v));
    a.grid(part,mat,'#5b5754',9,1,(v,k)=>at(0,v,.022*k));
    a.grid(part,mat,'#47433f',9,1,(v,k)=>at(1,v,.02*k),{reverse:true});
    // Stiffening rib and the two bolts of the hinge.
    for (const u of [.3,.7]) a.ellipsoid(part,mat,'#a7a39b',at(u,.075,-.004),[.015,.015,.02],{sides:6,rings:4});
    a.rod(part,mat,'#6b645d',at(.5,.3,.06),at(.5,.93,.06),.009,{sides:6});
  }
  // Inside: liner, flame holder and the last turbine stage far in front.
  a.grid(null,'solid','#26242a',48,3,(u,v)=>on(.548-.03*v,5.98-1.18*v,tau*u),{wrapU:true});
  a.rod(null,'solid','#0f0f12',[0,axis,4.79],[0,axis,4.81],.53,{sides:48});
  for (const [r,z,t,tint] of [[.53,5.66,.018,'#6b4a35'],[.43,5.2,.026,'#51443d'],[.29,5.17,.026,'#4b403b'],[.52,5.32,.012,'#7a5b45'],[.15,5.02,.03,'#3d3836']]) {
    a.ring(null,mat,tint,[0,axis,z],Z,r,t,{sides:40,rings:6});
  }
  a.ellipsoid(null,mat,'#38332f',[0,axis,4.86],[.17,.17,.3],{sides:20,rings:8});
  for (let i=0;i<12;i++) a.rod(null,mat,'#4a3e38',on(.15,5.02,i*tau/12),on(.52,5.24,i*tau/12),.016,{sides:6});
  a.node('nozzle_1',[0,axis,6.36]);
}

export function trim(a) {
  const mat = a.paint('titanium',{rough:.4,metal:.693});
  sensor(a);
  nozzle(a,mat);
  windows(a,mat);
  probes(a);
  // Lights that lie almost flush: a low lens in a dark ring.
  for (const [id,xyz,up] of [['beacon_top',[0,.998,-.12],1],['beacon_bottom',[0,-.922,-.2],-1],['tail',[0,.668,4.95],1]]) {
    a.node('light_'+id,[xyz[0],xyz[1]+.03*up,xyz[2]]);
    a.ellipsoid(null,'solid','#4a5058',xyz,[.068,.012,.1],{sides:18,rings:4});
    a.ellipsoid(null,'solid',id==='tail'?'#d9d8d2':'#8f2c26',xyz,[.046,.026,.07],{sides:16,rings:6});
  }
}

// The six cameras of the distributed aperture system: a dark five-sided pane in a lighter frame. One on each side of
// the nose, one ahead of the canopy, one on the spine, two below.
function windows(a, mat) {
  const pane=(points,centre,s)=>{
    const mid=points.reduce((m,p)=>m.map((v,k)=>v+p[k]/points.length),[0,0,0]);
    const grow=(f,d)=>points.map(p=>p.map((v,k)=>mid[k]+(v-mid[k])*f+centre[k]*d));
    a.face(null,'solid','#747a82',grow(1.24,.012),{reverse:s<0});
    a.face(null,'solid','#23262b',grow(1.1,.015),{reverse:s<0});
    a.face(null,mat,'#33334a',grow(1,.018),{reverse:s<0});
  };
  // Small on the side of the nose: the camera behind the probe and a wedge of a pane ahead of it.
  const sides=[[[-6.01,.40],[-5.93,.33],[-5.86,.40],[-5.88,.52],[-5.98,.52]],[[-6.66,.52],[-6.62,.40],[-6.42,.44],[-6.40,.52]]];
  for (const s of [-1,1]) {
    for (const side of sides) pane(side.map(([z,t])=>under(z,s,t)),[s*.94,-.3,0],s);
    const low=[[-1.30,.34],[-1.12,.22],[-.94,.34],[-.99,.5],[-1.25,.5]].map(([z,x])=>[s*x,belly(x,z),z]);
    pane(low,[0,-1,0],s);
  }
  const top=(z,x)=>{ const [,w]=[0,back(z,1,1)[0]], rail=back(z,1,0)[0], t=(Math.abs(x)-rail)/(w-rail); return [x,back(z,1,Math.max(0,t))[1],z]; };
  pane([[-6.44,0],[-6.33,.095],[-6.17,.075],[-6.17,-.075],[-6.33,-.095]].map(([z,x])=>top(z,x)),[0,.9,-.4],-1);
  pane([[-2.16,0],[-2.04,.1],[-1.86,.08],[-1.86,-.08],[-2.04,-.1]].map(([z,x])=>top(z,x)),[0,1,0],-1);
}

// Air data probes: a short mast on each side of the nose with the head pointing ahead, and one more below it.
function probes(a) {
  for (const s of [-1,1]) for (const [z,t,l] of [[-7.02,.3,.2],[-6.8,.62,.15]]) {
    const foot=under(z,s,t), out=[s*.075,-.05,.0].map((v,k)=>foot[k]+v);
    a.ellipsoid(null,'solid','#565c65',foot,[.018,.018,.036],{sides:10,rings:5});
    a.cable(null,'titanium','#9a9a98',[foot,out.map((v,k)=>v-(k===2?.012:0)),[out[0],out[1],out[2]-l*.45],[out[0],out[1],out[2]-l]],.0095,{sides:8,steps:10});
    a.rod(null,'titanium','#c7b38b',[out[0],out[1],out[2]-l],[out[0],out[1],out[2]-l-.035],.0095,{endRadius:.004,sides:8});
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
  aircrew(a,pilot,eye);
  seatOutside(a,part);
  tub(a,part);
  const box=(color,p,size,radius=0,rotation)=>a.box(part,'solid',color,p,size,{radius,rotation});
  box('#20242a',[0,.3,-4.2],[.78,.14,1.5],.03);
  box('#2b3238',[0,.95,-4.417],[.72,.27,.026],.01);
  box('#16303a',[0,.955,-4.402],[.5,.2,.006]);
  for (const [x,c] of [[-.19,'#2f6f72'],[-.065,'#34566e'],[.065,'#3a6a58'],[.19,'#2c5f77']]) box(c,[x,.97,-4.398],[.105,.13,.003]);
  // The cowl over the display: one smooth hood from the windscreen back to its lip.
  a.grid(part,'solid',([,y])=>y>.8?'#1b1e23':'#24282e',22,12,(u,v)=>{
    const z=-5.72+1.3*v, rail=back(z,1,0), t=(2*u-1), top=.735+.385*Math.sin(Math.min(1,v*1.02)*1.45)**.9;
    return [rail[0]*.93*t,rail[1]-.05+(top-rail[1]+.05)*Math.max(0,1-Math.abs(t)**2.6)**.62,z];
  });
  a.grid(part,'solid','#101317',22,1,(u,v)=>{
    const z=-4.42, rail=back(z,1,0), t=2*u-1, y=rail[1]-.05+(1.12-rail[1]+.05)*Math.max(0,1-Math.abs(t)**2.6)**.62;
    return [rail[0]*.93*t,y-(y-.72)*v,z];
  });
  for (const s of [-1,1]) {
    box(steel,[s*.388,.72,-3.899],[.168,.196,1.17],.038);
    for(let i=0;i<7;i++) box(i===4?'#c9a943':nickel,[s*.418,.833,-4.312+i*.088],[.022,.03,.024]);
  }
}

// The nose leg swings forward about the X axis through its hip. A main leg leans in as it folds forward and turns about
// itself, so that the wheel lies flat over it in the flank (see model.js).
const roof = { nose:.13, main:.285 };
const blend = (a,b,t) => a+(b-a)*t;
const mirror = outline => outline.map(([x,z])=>[-x,z]);

// The pieces seen from below: the wing root and the fuselage run on behind the skin of the flank.
function outermost(pieces) {
  const centre=t=>[0,1,2].map(k=>(t[0].p[k]+t[1].p[k]+t[2].p[k])/3);
  const under=([A,B,C],[x,y,z])=>{
    const [a,b,c]=[A.p,B.p,C.p], d=(b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]);
    if (Math.abs(d)<1e-10) return false;
    const u=((x-a[0])*(c[2]-a[2])-(c[0]-a[0])*(z-a[2]))/d, v=((b[0]-a[0])*(z-a[2])-(x-a[0])*(b[2]-a[2]))/d;
    return u>=0 && v>=0 && u+v<=1 && a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])<y-.03;
  };
  return pieces.filter(t=>{ const p=centre(t); return !pieces.some(o=>under(o,p)); });
}

function bays(a) {
  const hull=a.root;
  const [A,B,C,D]=doorOutlines.nose, {main,wheel}=doorOutlines;
  // The two doors of a main leg share one well.
  const wells={ nose:[A,B,C,...mirror([B,A]),D], main:[wheel[0],...main.slice(0,5),...wheel.slice(3)] };
  const levels={};
  for (const side of ['R','L']) for (const name of ['nose','main','wheel']) {
    const outline=side==='L'?mirror(doorOutlines[name]):doorOutlines[name], top=name==='nose'?.12:.24;
    if (name!=='nose') cut(hull,'solid',outline,{top});
    const skin=outermost(cut(hull,'skin',outline,{top}));
    const y=level(skin), [x,z0]=outline[0], z=(z0+outline[1][1])/2;
    (levels[name==='nose'?name:side]??=[]).push(...skin);
    const cover=a.node('gear_door_'+name+'_'+side,[x,y(x,z),z]);
    const inside='#e3e6e2', pale=new THREE.Color(inside).toArray();
    // In the flank a door is curved: its edges are taken in short steps and its ribs follow the skin.
    const flank=name!=='nose', edge=flank?outline.flatMap((p,i)=>{ const q=outline[(i+1)%outline.length], n=Math.ceil(Math.abs(q[0]-p[0])/.13)||1;
      return Array.from({length:n},(_,k)=>[blend(p[0],q[0],k/n),blend(p[1],q[1],k/n)]); }):outline;
    door(a,cover,'skin',skin,edge,{plain,thick:.032,frames:flank?0:6,rim:flank?'#5d626a':'#eceeea',inside});
    const from=cover.groups.get('skin').uv.length;
    if (flank) {
      // The hinge line, a dark tube right behind the gap.
      const inner=x-Math.sign(x)*.03, z1=outline[1][1];
      a.cable(hull,'solid','#33383e',Array.from({length:7},(_,i)=>blend(z0,z1,i/6)).map(z=>[inner,y(x,z)+.004,z]),.019,{sides:6,steps:12});
      const xs=outline.map(p=>p[0]), zs=outline.map(p=>p[1]), [x0,x1]=[Math.min(...xs)+.06,Math.max(...xs)-.06], n=name==='wheel'?5:2;
      for (let i=0;i<n;i++) {
        const mid=blend(Math.min(...zs)+.12,Math.max(...zs)-.16,n>1?i/(n-1):.5);
        a.grid(cover,'skin','#cfd3cf',6,3,(u,v,_,j)=>{ const X=blend(x0,x1,u), d=j===0||j===3?.028:.066; return [X,y(X,mid)+d,mid+(j<2?-.02:.02)]; },{reverse:true});
      }
    }
    // Hinge arms and the actuator's bracket inside the door.
    const inward=-Math.sign(x), arm=(k,color,p,size)=>a.box(cover,'skin',color,[x+inward*p[0],y(x,k)+p[1],k],size,{radius:.004});
    for (const k of [.18,.5,.82].map(t=>z0+(outline[1][1]-z0)*t)) { arm(k,'#b9bfbf',[.045,.06,0],[.09,.05,.03]); arm(k,'#8d9599',[.02,.075,0],[.05,.03,.045]); }
    const {uv,p:at,c:tint}=cover.groups.get('skin'), [px,py,pz]=cover.pivot;
    for (let i=from;i<uv.length;i++) uv[i]=plain[i%2];
    // Where the flank is steep, the flat frame inside must not come through the skin.
    if (flank) for (let i=0;i<at.length;i+=3) if (pale.every((v,k)=>Math.abs(v-tint[i+k])<1e-6)) {
      const low=y(at[i]+px,at[i+2]+pz)-py;
      at[i+1]=Math.max(at[i+1],low+.02);
    }
  }
  for (const [key,skin] of Object.entries(levels)) {
    const name=key==='nose'?key:'main', outline=key==='L'?mirror(wells.main):wells[name];
    // (its wall starts a little higher along the hinges, where the skin is steep)
    const y=level(skin), low=(x,z)=>y(x,z)+(Math.abs(x)>1.6?.05:0);
    well(a,hull,'solid',outline,low,{roof:roof[name],tint:'#dadeda',frame:'#b9c0be'});
  }
}

const rubber='#202226', wheelWhite='#e6e8e4';
// Tyre with a grooved tread, a white rim with ten round holes, and the hub cap.
function wheel(a, node, [x,y,z], r, w) {
  const round=(dx,f,t)=>[x+dx,y+Math.cos(t)*r*f,z+Math.sin(t)*r*f];
  for (const s of [-1,1]) {
    const tread=[[0,1],[.18,1],[.2,.985],[.24,.985],[.26,.999],[.52,.996],[.54,.98],[.58,.98],[.6,.992],[.85,.947],[.98,.86],[1,.72],[.95,.64],[.86,.6]];
    a.grid(node,'solid',([,Y,Zz])=>rubber,40,tread.length-1,(u,v,i,j)=>round(s*w*tread[j][0],tread[j][1],u*tau),{wrapU:true,reverse:s<0});
    const dish=[[.86,.6],[.9,.585],[.88,.55],[.7,.52],[.62,.47],[.62,.27],[.8,.24],[.86,.2],[.86,0]];
    const tones=[wheelWhite,'#f0f1ee','#c4c8c6',wheelWhite,wheelWhite,'#d5d8d5','#b9bebd','#a5abac'];
    for (let k=0;k<dish.length-1;k++) a.grid(node,'solid',tones[k],36,1,(u,v)=>round(s*w*dish[k+v][0],dish[k+v][1],u*tau),{wrapU:true,reverse:s<0});
    for (let j=0;j<10;j++) {
      const t=tau*(j+.5)/10, at=d=>round(s*w*(.62+d),.375,t);
      a.rod(node,'solid','#15171a',at(-.02),at(.012),r*.062,{sides:12});
      a.ring(node,'solid','#bfc4c2',at(.014),[1,0,0],r*.064,r*.01,{sides:14,rings:5});
      a.rod(node,'solid','#8c9396',round(s*w*.6,.49,tau*j/10),round(s*w*.7,.49,tau*j/10),r*.022,{sides:6});
    }
    a.rod(node,'solid','#7f878b',round(s*w*.84,0,0),round(s*w*.93,0,0),r*.13,{sides:18});
    a.rod(node,'solid','#d8dbd6',round(s*w*.93,0,0),round(s*w*.98,0,0),r*.075,{sides:10});
  }
}

// White legs. Each entire moving leg is
// grouped into a single rigid draw, including the small fittings.
export function wheels(a) {
  bays(a);
  for(const s of [0,-1,1]) {
    const main=!!s, end=main?(s<0?'main_L':'main_R'):'nose';
    // Wheelbase 6.02 m, track 4.34 m (published).
    const x=s*2.17,z=main?1.40:-4.62,base=-1.91;
    const radius=main?.393:.277, half=main?.14:.089;
    const lx=s*1.89, hip=[s*1.66,main?-.02:-.57,main?1.14:-4.212];
    const hub=[x,base+radius,z];
    a.node('contact_'+end,[x,base,z]);
    const root=a.node('gear_'+end,hip);
    const pivot=main?root:a.node('gear_nose_steer',hip,root);
    const rolling=a.node('wheel_'+end,hub,pivot);
    wheel(a,rolling,hub,radius,half);
    const tube=(p,q,r,color=fog,sides=14)=>a.rod(pivot,'solid',color,p,q,r,{sides});
    // Along the leg from the hip (0) to axle height (1), `ahead` in front of it.
    const foot=[lx,main?hub[1]:-1.28,z];
    const leg=(t,ahead=0,out=0)=>[hip[0]+t*(foot[0]-hip[0])+out,hip[1]+t*(foot[1]-hip[1]),hip[2]+t*(foot[2]-hip[2])-ahead];
    const wide=main?.1:.16, front=main?.24:.27;
    // The trunnion lies on the hinge axis, so its ends stay put.
    tube(leg(0,0,-wide),leg(0,0,wide),.056,steel);
    tube(leg(0),leg(.62),.078,'#eaece8',20);
    tube(leg(.62),leg(.665),.086,steel,18);
    tube(leg(.665),leg(1),.05,'#c6cbcd',16);
    for(const t of [.14,.36,.55]) tube(leg(t),leg(t+.026),.084,t===.36?steel:fog,16);
    // Folding drag brace, retraction jack and torque links.
    tube(leg(.55,.055),leg(.28,front),.03,'#dfe1de');
    tube(leg(.28,front),leg(.05,front*1.5),.034,'#dfe1de');
    tube(leg(.28,front,-.045),leg(.28,front,.045),.027,steel,10);
    tube(leg(.18,.05),leg(.33,front*.8),.018,'#d9dcdc',8);
    for(const t of [.59,.93]) tube(leg(t,.045),leg(.76,.15),.025,nickel,8);
    tube(leg(.76,.15,-.04),leg(.76,.15,.04),.022,steel,8);
    a.cable(pivot,'solid','#303543',[leg(.05,.03,-.082),leg(.35,.02,-.094),leg(.62,.05,-.09),leg(.8,.09,-.065),leg(.97,.03,-.055)],.012,{sides:6});
    // Clamps of the hose, a second line in front and a data plate.
    for(const t of [.2,.42,.68]) a.box(pivot,'solid','#9aa1a3',leg(t,.03,-.09),[.03,.018,.05],{radius:.004});
    a.cable(pivot,'solid','#b98f3a',[leg(.04,.085,.04),leg(.3,.092,.035),leg(.6,.1,.03),leg(.9,.07,.03)],.006,{sides:5});
    a.box(pivot,'solid','#30363b',leg(.25,.078),[.05,.07,.006],{radius:.002});
    if (main) {
      tube([lx-s*.07,hub[1],z],[x+s*(half+.02),hub[1],z],.047,steel);
      // Brake stack between the leg and the rim.
      tube([lx+s*.06,hub[1],z],[x-s*.09,hub[1],z],radius*.4,'#5b6168',20);
      tube([lx+s*.066,hub[1],z],[lx+s*.08,hub[1],z],radius*.47,'#8d9398',20);
      tube(leg(.94,-.068),leg(.72,-.068),.02,nickel,8);
    } else {
      // The wheel hangs on a single arm on the port side.
      tube([-half-.075,hub[1],z],[half+.02,hub[1],z],.036,steel);
      tube(foot,[-.14,-1.38,z],.05,'#dfe1de'); tube([-.14,-1.38,z],[-.14,hub[1],z],.043,'#dfe1de');
      a.ellipsoid(pivot,'solid','#dfe1de',[-.14,-1.38,z],[.05,.05,.05],{sides:12,rings:8});
      tube(leg(.5,.045),leg(.5,.17),.094,steel,20);
      tube(leg(.5,.17),leg(.5,.195),.078,'#ececd6',20);
      a.node('light_landing',leg(.5,.21),pivot);
    }
  }
}

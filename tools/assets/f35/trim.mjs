import { tyre, aviator } from '../lib/airshow-trim.mjs';
import { eye, back } from './body.mjs';

const black = '#191b22', nickel = '#90959b', fog = '#aab1b8', steel = '#444957';
const tau = Math.PI * 2;
const Z = [0,0,1];

export function trim(a,low) {
  const ring = (r,z,t) => [Math.cos(t)*r,Math.sin(t)*r+.026,z];
  if (low) {
    a.rod(null,'solid',steel,[0,.026,6.39],[0,.026,7.379],.677,{endRadius:.558,sides:18,open:true});
    a.rod(null,'solid',black,[0,.026,7.366],[0,.026,7.378],.548,{sides:18});
    return;
  }
  const mat = a.paint('titanium',{rough:.4,metal:.693});
  const colors = ['#858381','#757578','#a09988','#787778','#9b9285','#85807e','#686a6b'];
  // Faceted, heat-tinted petals. Dark overlap, silver edges and a bronze
  // reflection just inside the lip help the silhouette at chase-camera size.
  a.rod(null,'solid',black,[0,.026,6.28],[0,.026,6.35],.663,{sides:48});
  a.grid(null,'solid','#302d31',48,1,(u,v)=>ring(.662-.13*v,6.334+.96*v,tau*u),{reverse:true,wrapU:true});
  a.rod(null,mat,'#494643',[0,.026,6.31],[0,.026,7.18],.641,{sides:48,endRadius:.541,open:true});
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
    a.ring(null,mat,tint,[0,.026,z],Z,r,t,{sides:48,rings:6});
  }
  a.node('nozzle_1',[0,.026,7.25]);
  for (const [id,xyz] of [['beacon_top',[0,1.009,-.12]],['beacon_bottom',[0,-.959,-.2]],['tail',[0,.717,5.77]]]) {
    a.node('light_'+id,xyz);
    a.ellipsoid(null,'solid',nickel,xyz,[.073,.038,.092],{sides:14,rings:6});
    a.ellipsoid(null,'solid',id==='tail'?'#ece9e5':'#a9342b',xyz,[.048,.055,.059],{sides:14,rings:6});
  }
}

// Floor, sloping rear bulkhead and the deck behind it, following the rails. Without
// them the glass opens into the hollow hull. Part of the exterior cabin only: the
// flight deck hides it.
function tub(a, part) {
  const front=-5.86, bulk=-2.86, rear=-2.075, floor=.235;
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
  for(const s of [-1,1]) {
    a.box(part,'solid','#3b4046',[s*.17,.6,-3.02],[.045,.72,.05],{rotation:[.23,0,0]});
    a.box(part,'solid','#3b4046',[s*.27,deck(-2.6)+.012,-2.58],[.12,.03,.36],{radius:.01});
  }
  a.box(part,'solid','#474c52',[0,deck(-2.6)+.03,-2.6],[.2,.07,.28],{radius:.02});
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

// Compact custom supports for the shared game wheels. Each entire moving leg is
// grouped into a single rigid draw, including the small fittings.
export function wheels(a) {
  for(const s of [0,-1,1]) {
    const main=!!s, end=main?(s<0?'main_L':'main_R'):'nose';
    const x=s*1.384,z=main?1.245:-4.62,base=-2.08;
    const radius=main?.393:.277;
    const hip=[s*.994,-.642,main?1.312:-4.212];
    const hub=[x,base+radius,z], collar=[s*1.14,-1.375,z+.05];
    a.node('contact_'+end,[x,base,z]);
    const root=a.node('gear_'+end,hip);
    const pivot=main?root:a.node('gear_nose_steer',hip,root);
    const wheel=a.node('wheel_'+end,hub,pivot);
    tyre(a,wheel,hub,radius,main?.14:.089);
    const tube=(p,q,r,color=fog)=>a.rod(pivot,'solid',color,p,q,r,{sides:14});
    tube(hip,collar,.084,'#cdcfcc');
    const p = [collar[0],collar[1]+.168,collar[2]+.047];
    tube([s*.969,-.786,z+.7],p,.042);
    tube(p,[collar[0],-1.484,z],.053,nickel);
    tube([s*1.077,-1.038,z-.034],p,.05,steel);
    tube([x-.184,hub[1],z],[x+.184,hub[1],z],.044,steel);
    for(let j=0;j<3;j++) {
      const y=collar[1]+.043*j;
      tube([collar[0],y,collar[2]],[collar[0],y+.027,collar[2]],.096,j===1?steel:fog);
    }
    const fork=main?[s]:[-1,1];
    for(const side of fork) {
      const foot=[main?s*1.14:side*.146,hub[1],z];
      const joint=[foot[0],-1.49,z];
      tube(collar,joint,main?.072:.042);
      tube(joint,foot,main?.068:.047,'#c1c5c8');
      tube(foot,hub,.047);
      tube([foot[0],-1.49,z-.018],[s*.89,main?-.8:-.413,z-.618],.032);
    }
    a.cable(pivot,'solid','#303543',[hip,[collar[0]+.107,-1.097,z+.07],[collar[0]+.09,-1.35,z+.159],
      [collar[0]+.069,-1.46,z],[collar[0],hub[1]+.016,z]],.013,{sides:6});
    if (!main) {
      tube([0,-1.212,z+.116],[0,-1.212,z-.072],.114,steel);
      tube([0,-1.212,z-.078],[0,-1.212,z-.105],.088,'#ececd6');
      a.node('light_landing',[0,-1.212,z-.134],pivot);
    }
  }
  for (const s of [-1,1]) for (const main of [true,false]) {
    const p=[s*(main?1.433:.353),main?-.812:-.629,main?1.255:-4.552];
    const cover=a.node('gear_door_'+(main?'main_':'nose_')+(s<0?'L':'R'),p);
    const w=main?.567:.31, l=main?1.441:1.293;
    const q=[p[0]-s*w*.5,p[1],p[2]];
    a.box(cover,'solid','#585d69',q,[w,.057,l],{radius:.021});
    a.box(cover,'solid','#b7bdbd',[q[0],q[1]+.029,q[2]],[w*.883,.032,l*.933]);
    for(const dz of [-.436,0,.436]) a.box(cover,'solid',nickel,[q[0],q[1]+.05,q[2]+dz],[w*.79,.023,.044]);
  }
}

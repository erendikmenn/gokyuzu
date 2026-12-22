// The pilot and seat seen from outside, through the glass. Their clothes match the flight deck's (pilot.mjs).
// The helmet is the kind that carries the flight symbols on its visor: a dark shell without a boom or goggles, a
// broad visor and a housing above it.
const suit='#3d5167', fold='#2f4155', vest='#5a5f52', webbing='#927a5b', leather='#22282e', shell='#2a2d31';
const tau=2*Math.PI, sides=[-1,1];
const lerp=(a,b,t)=>a+(b-a)*t;

// A folded sleeve or leg along a bent line. radii: one per point.
function limb(a, node, color, line, radii, { sides:n=12, steps=14, wrinkle=.06 } = {}) {
  const at=t=>{
    const x=t*(line.length-1), i=Math.min(line.length-2,Math.floor(x)), f=x-i;
    const [p,q,r,s]=[-1,0,1,2].map(k=>line[Math.max(0,Math.min(line.length-1,i+k))]);
    const point=q.map((v,k)=>v+.5*f*(r[k]-p[k]+f*(2*p[k]-5*v+4*r[k]-s[k]+f*(3*(v-r[k])+s[k]-p[k]))));
    return [point,lerp(radii[i],radii[i+1],f)];
  };
  a.grid(node,'solid',color,n,steps,(u,v)=>{
    const [p,r]=at(v), [b]=at(Math.max(0,v-.01)), [c]=at(Math.min(1,v+.01));
    const d=c.map((x,k)=>x-b[k]), l=Math.hypot(...d)||1, f=d.map(x=>x/l);
    // Frame: sideways and "up" of the limb.
    let s=[-f[2],0,f[0]]; const sl=Math.hypot(...s); s=sl>.05?s.map(x=>x/sl):[1,0,0];
    const w=[s[1]*f[2]-s[2]*f[1],s[2]*f[0]-s[0]*f[2],s[0]*f[1]-s[1]*f[0]];
    const t=u*tau, k=r*(1+wrinkle*Math.sin(v*steps*1.9+2.1*Math.sin(t))*Math.sin(Math.PI*v)**.4);
    return p.map((x,j)=>x+k*(Math.cos(t)*s[j]+Math.sin(t)*w[j]));
  },{wrapU:true});
}

function helmet(a, node, c) {
  a.paint('visor',{rough:.1,metal:.78});
  // Azimuth from straight ahead, height from the chin to the crown.
  const point=(q,e,d=0)=>{
    const y=Math.sin(e), h=Math.cos(e), back=Math.max(0,-Math.cos(q));
    const rx=.133+.008*Math.max(0,-y)+d, rz=.158+.016*back+d, ry=(y>0?.152:.165)+d;
    return [c[0]+rx*h*Math.sin(q),c[1]+ry*y,c[2]-rz*h*Math.cos(q)];
  };
  a.grid(node,'solid',shell,32,18,(u,v)=>point(u*tau,lerp(-1.05,Math.PI/2-.001,v)),{wrapU:true,reverse:true});
  a.grid(node,'solid','#17191c',32,2,(u,v)=>{ const p=point(u*tau,-1.05-.18*v); return p.map((x,k)=>k===1?x:lerp(c[k],x,1-.12*v)); },{wrapU:true});
  // Visor and its edge seal, then the housing over the brow.
  const brow=q=>.5+.1*Math.cos(q), low=q=>-.42+.22*(Math.abs(q)/1.3)**2-.12*Math.max(0,1-Math.abs(q)/.4);
  const visor=(u,v,d)=>{ const q=lerp(-1.32,1.32,u); return point(q,lerp(low(q),brow(q),v),d); };
  a.grid(node,'visor','#2c3a44',26,10,(u,v)=>visor(u,v,.011),{reverse:true});
  for (const v of [0,1]) a.cable(node,'solid','#101215',Array.from({length:19},(_,i)=>visor(i/18,v,.006)),.0065,{sides:6,steps:30});
  for (const u of [0,1]) a.cable(node,'solid','#101215',Array.from({length:6},(_,i)=>visor(u,i/5,.006)),.0065,{sides:6,steps:8});
  a.grid(node,'solid','#34383d',22,5,(u,v)=>{ const q=lerp(-1.05,1.05,u); return point(q,lerp(brow(q)-.02,.98,v),.004+.026*Math.sin(Math.PI*v)**.6*Math.cos(q*.9)); },{reverse:true});
  a.box(node,'solid','#1b1d20',[c[0],c[1]+.128,c[2]-.092],[.05,.026,.05],{radius:.01,rotation:[-.6,0,0]});
  for (const s of sides) {
    a.ellipsoid(node,'solid','#33373c',[c[0]+s*.127,c[1]-.03,c[2]+.01],[.024,.062,.055],{sides:16,rings:8});
    a.ellipsoid(node,'solid','#8c9094',[c[0]+s*.149,c[1]+.012,c[2]-.02],[.006,.014,.014],{sides:10,rings:5});
    a.ellipsoid(node,'solid','#101215',[c[0]+s*.075,c[1]+.088,c[2]-.127],[.013,.011,.013],{sides:10,rings:6});
  }
  // Oxygen mask, its hose and the straps.
  limb(a,node,'#2b2f31',[[c[0],c[1]-.052,c[2]-.128],[c[0],c[1]-.078,c[2]-.176],[c[0],c[1]-.105,c[2]-.198]],[.062,.053,.03],{sides:14,steps:6,wrinkle:0});
  a.ellipsoid(node,'solid','#43484b',[c[0],c[1]-.108,c[2]-.196],[.026,.028,.026],{sides:12,rings:7});
  for (const s of sides) a.cable(node,'solid','#3b3f41',[[c[0]+s*.045,c[1]-.066,c[2]-.15],[c[0]+s*.1,c[1]-.062,c[2]-.105],[c[0]+s*.134,c[1]-.055,c[2]-.03]],.008,{sides:5,steps:8});
}

export function aircrew(a, node, eye) {
  const c=[0,eye[1]-.012,eye[2]+.055];
  helmet(a,node,c);
  limb(a,node,'#23303d',[[0,1.05,-3.55],[0,1.12,-3.6],[0,1.18,-3.63]],[.088,.074,.078],{steps:6,wrinkle:.03});
  // Chest and vest: wide sections from the lap to the shoulders.
  const rows=[[.56,-3.57,.17,.12],[.66,-3.57,.18,.135],[.78,-3.555,.188,.14],[.9,-3.54,.2,.142],[.99,-3.525,.198,.126],[1.045,-3.52,.155,.1],[1.08,-3.53,.09,.075]];
  a.grid(node,'solid',([,y])=>y<.7?suit:vest,24,rows.length-1,(u,v,i,j)=>{
    const [y,z,w,d]=rows[j], t=u*tau, k=(1-.06*Math.abs(Math.sin(2*t)));
    return [Math.cos(t)*w*k,y,z+Math.sin(t)*d*k];
  },{wrapU:true,reverse:true});
  for (const s of sides) {
    const X=x=>s*x;
    // Shoulder and upper arm in one piece from inside the vest.
    limb(a,node,suit,[[X(.09),1.03,-3.525],[X(.19),1.012,-3.525],[X(.25),.93,-3.555],[X(s<0?.3:.33),.83,-3.7]],[.07,.082,.07,.056],{steps:18});
    limb(a,node,suit,[[X(s<0?.3:.33),.83,-3.7],[X(.37),.86,-3.86],[X(.392),.905,-4.01]],[.057,.05,.038]);
    a.ellipsoid(node,'solid',leather,[X(.394),.925,-4.062],[.04,.036,.058],{sides:12,rings:8});
    limb(a,node,suit,[[X(.1),.6,-3.56],[X(.15),.655,-3.86],[X(.18),.68,-4.13]],[.095,.086,.07]);
    limb(a,node,fold,[[X(.18),.68,-4.13],[X(.17),.5,-4.3],[X(.16),.35,-4.5]],[.072,.06,.05],{steps:8});
    // Harness with its buckle, and pockets on the vest.
    a.cable(node,'solid',webbing,[[X(.13),1.09,-3.42],[X(.125),1.085,-3.56],[X(.12),.98,-3.672],[X(.105),.84,-3.7],[X(.07),.7,-3.7]],.015,{sides:6,steps:14});
    a.box(node,'solid','#b2b2a8',[X(.122),.985,-3.682],[.05,.034,.014],{radius:.004});
    a.box(node,'solid','#4c5146',[X(.105),.83,-3.69],[.105,.12,.04],{radius:.012});
    a.box(node,'solid','#656a5b',[X(.105),.875,-3.708],[.107,.03,.01],{radius:.004});
  }
  a.cable(node,'solid','#26292b',[[c[0],c[1]-.13,c[2]-.188],[-.02,1.04,-3.8],[-.07,.95,-3.775],[-.1,.88,-3.735],[-.17,.8,-3.7]],.017,{sides:8,steps:22});
  a.box(node,'solid','#22262a',[0,.72,-3.71],[.075,.055,.024],{radius:.008});
}

/** Ejection seat: bucket, padded back, the wide head box with its parachute and the two rails behind it. */
export function seatOutside(a, node) {
  const box=(color,p,size,radius=0,rotation=[.168,0,0])=>a.box(node,'solid',color,p,size,{radius,rotation});
  box('#1c2126',[0,.43,-3.6],[.47,.3,.52],.03,[0,0,0]);
  box('#3b4a3f',[0,.56,-3.62],[.4,.07,.46],.03,[0,0,0]);
  box('#1e2328',[0,.89,-3.36],[.5,.8,.14],.03);
  box('#38463c',[0,.86,-3.44],[.38,.56,.06],.025);
  box('#24292f',[0,1.29,-3.27],[.43,.3,.21],.05);
  box('#4a5a4c',[0,1.285,-3.385],[.27,.2,.05],.024);
  box('#2f353b',[0,1.43,-3.235],[.38,.05,.19],.02);
  for (const s of sides) {
    box('#4a5158',[s*.235,.93,-3.38],[.035,.86,.1],.008);
    box('#30363c',[s*.2,1.27,-3.34],[.06,.24,.16],.02);
    box('#c49a2e',[s*.2,1.36,-3.427],[.05,.022,.01],.002);
    a.rod(node,'solid','#59616a',[s*.13,.5,-3.27],[s*.13,1.42,-3.115],.022,{sides:10});
    box('#23282d',[s*.265,.62,-3.62],[.05,.2,.44],.018,[0,0,0]);
  }
  // Yellow and black firing handle between the legs.
  a.cable(node,'solid','#c9a22d',[[-.05,.6,-3.87],[-.045,.66,-3.88],[0,.675,-3.885],[.045,.66,-3.88],[.05,.6,-3.87]],.01,{sides:7,steps:16});
}

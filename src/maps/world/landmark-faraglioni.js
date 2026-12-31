// The three Faraglioni off Capri. Shorelines are surveyed, +Z runs out to
// sea. The survey origin lies in the tunnel of the middle stack, at sea level.

const pale=0xc6bba4, stone=0xbbae96, ochre=0xb5a17f, grey=0xaba18e, wet=0x6b655a, scrub=0x868661, moss=0x9c9674;

const terra=[[75,-241],[92,-236],[99,-226],[98,-212],[84,-198],[69,-176],[56,-160],[40,-152],[23,-141],[4,-138],
  [7,-156],[14,-172],[3,-185],[8,-201],[16,-218],[27,-231],[60,-241]];
const mezzo=[[-21,-24],[-29,-19],[-35,-5],[-42,4],[-31,4],[-16,9],[-13,15],[-20,26],[-19,36],[-3,42],[19,37],[30,35],
  [39,26],[42,12],[38,6],[37,-6],[40,-15],[34,-18],[27,-27],[5,-29],[-5,-43]];
const fuori=[[52,113],[59,97],[71,86],[88,80],[97,74],[97,70],[73,63],[66,51],[45,49],[17,58],[-11,59],[-31,63],
  [-38,76],[-45,94],[-43,104],[-26,118],[-24,123],[-10,134],[0,138],[17,136],[26,129],[35,122],[47,113]];

// A repeatable value in 0..1 for one facet of one stack.
const rough=(i,j,k)=>{ const v=Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453; return v-Math.floor(v); };

// The same, smooth between the corners of a coarse grid. Wraps after n columns.
function broad(i,j,n,step,seed) {
  const cols=Math.max(3,Math.round(n/step)),x=(i%n+n)%n*cols/n,a=Math.floor(x),b=Math.floor(j),u=x-a,v=j-b;
  const at=(p,q)=>rough(p%cols,q,seed);
  return (at(a,b)*(1-u)+at(a+1,b)*u)*(1-v)+(at(a,b+1)*(1-u)+at(a+1,b+1)*u)*v;
}

function contour(outline,n) {
  const c=[0,1].map(k=>outline.reduce((s,p)=>s+p[k],0)/outline.length);
  const reach=a=>{
    const u=Math.sin(a),v=Math.cos(a);
    let far=0;
    outline.forEach(([x,z],i)=>{
      const [X,Z]=outline[(i+1)%outline.length], ax=x-c[0],az=z-c[1],ex=X-x,ez=Z-z, d=u*ez-v*ex;
      if(Math.abs(d)<1e-9)return;
      const r=(ax*ez-az*ex)/d,t=(ax*v-az*u)/d;
      if(t>=0&&t<=1&&r>far)far=r;
    });
    return far;
  };
  // Columns as far apart along the shore as around the middle: a headland
  // far from the centre would be one flat slab.
  const fine=720,edge=[],way=[0];
  for(let i=0;i<=fine;i++) {
    const a=i*2*Math.PI/fine,r=reach(a);
    edge.push([r*Math.sin(a),r*Math.cos(a)]);
    if(i)way.push(way[i-1]+Math.hypot(edge[i][0]-edge[i-1][0],edge[i][1]-edge[i-1][1]));
  }
  const share=way.map((d,i)=>(d/way[fine]+i/fine)/2);
  const a=Array.from({length:n},(_,k)=>{
    const i=share.findIndex(v=>v>k/n)-1;
    return (i+(k/n-share[i])/(share[i+1]-share[i]))*2*Math.PI/fine;
  });
  return {c,a,r:a.map(reach)};
}

/** Cliffs over a surveyed shoreline, up to a crest at the given height.
 * top is the share of the width left under the crest, sheer how long the
 * walls stay upright, jag how unevenly the rim breaks off. */
function stack(m,outline,height,seed,crest,{top,sheer,jag,tunnel}) {
  const n=m.detail?72:36, {c,r,a:turn}=contour(outline,n);
  const levels=m.detail?[-12,0,3,.08,.14,.21,.28,.35,.42,.49,.56,.63,.7,.77,.84,.9,.95,1]:[-12,3,.22,.5,.75,.92,1];
  const heights=levels.map((v,i)=>v>1||v<=0||i<2?v:v*height);
  if(tunnel)heights.splice(heights.findIndex(y=>y>=tunnel),0,...(m.detail?[tunnel*.6,tunnel*.85,tunnel]:[tunnel]));
  heights.sort((a,b)=>a-b);
  const steps=heights.filter((y,i)=>!i||y-heights[i-1]>1.2);
  // Steep below, breaking back to a narrow crest that leans off the centre.
  const spot=(k,j)=>{
    const y=steps[j], t=Math.max(0,y/height), a=turn[k];
    const lean=t*t, f=1-.06*t-(.94-top)*t**sheer, wide=m.detail?6:3;
    const bump=j?1+(broad(k,t*5,n,wide,seed)-.5)*.42*Math.min(1,3*t)+(broad(k,t*11,n,wide/2,seed+5)-.5)*.16+(rough(k,j,seed+6)-.5)*.05:1;
    return [c[0]+crest[0]*lean+r[k]*f*bump*Math.sin(a),
      y+(j>1?(rough(k,j,seed+9)-.5)*height*.02-(.03+jag*broad(k,0,n,wide*1.5,seed+7))*height*lean*t:0),c[1]+crest[1]*lean+r[k]*f*bump*Math.cos(a)];
  };
  const cliff=steps.map((_,j)=>Array.from({length:n},(_,k)=>spot(k,j))), at=(i,j)=>cliff[j][i%n];
  const code=(i,j)=>{
    const t=steps[j+1]/height,v=rough(i,j,seed+2),wide=m.detail?7:3.5;
    if(steps[j+1]<=3.1)return wet;
    const w=.85*broad(i,t*7,n,wide,seed+3)+.15*v;
    if(t>.8&&w>.45)return w>.62?scrub:moss;
    return w<.34?ochre:w<.47?grey:w<.63?stone:pale;
  };
  // A broken top: an uneven shelf inside the rim, the highest point off its centre.
  const last=steps.length-1, X=c[0]+crest[0], Z=c[1]+crest[1];
  const shelf=i=>{ const [x,y,z]=at(i,last),k=i%n;
    return [X+(x-X)*.55,Math.min(height-.5,y+(height-y)*(.35+.6*broad(k,2,n,m.detail?5:2.5,seed+4))),Z+(z-Z)*.55]; };
  const summit=[X+crest[0]*.3,height,Z+crest[1]*.3];
  for(let i=0;i<n;i++) {
    const col=broad(i,3,n,m.detail?7:3.5,seed+3)>.5?scrub:moss, [a,b,d,e]=[at(i,last),at(i+1,last),shelf(i+1),shelf(i)];
    m.face(col,a,b,d); m.face(col,a,d,e);
    m.face(col,e,d,summit);
  }
  const gap=y=>tunnel&&y<tunnel?6.4*Math.sqrt(Math.max(0,1-(Math.max(0,y)/tunnel)**2)):0;
  // Reach the cliff at both mouths, where the outline meets the cut.
  const mouth=(level,g,side)=>{
    let left=0,right=0;
    for(let i=0;i<n;i++) {
      const a=at(i,level),b=at(i+1,level),z=side*g;
      if((a[2]-z)*(b[2]-z)>0)continue;
      const x=a[0]+(b[0]-a[0])*(z-a[2])/((b[2]-a[2])||1);
      left=Math.min(left,x); right=Math.max(right,x);
    }
    return [left,right];
  };
  for(let j=0;j+1<steps.length;j++) {
    const open=gap(steps[j])>0;
    for(const side of open?[-1,1]:[0])for(let i=0;i<n;i++) {
      const q=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)];
      if(!side) {
        // Split alternately, so that the facets read as rock.
        const [a,b,c,d]=q, col=code(i,j);
        if((i+j)%2){ m.face(col,a,b,c); m.face(col,a,c,d); }
        else { m.face(col,a,b,d); m.face(col,b,c,d); }
        continue;
      }
      // Each leg of the arch is the same cliff cut along the tunnel.
      if(q.every(p=>p[2]*side<=.01))continue;
      const [lo,hi]=[gap(steps[j]),gap(steps[j+1])];
      const cut=q.map((p,k)=>{
        const g=k<2?lo:hi;
        if(p[2]*side>=g)return p;
        const [left,right]=mouth(k<2?j:j+1,g,side);
        return [Math.min(right,Math.max(left,p[0])),p[1],side*g];
      });
      // Beyond the mouth nothing of the cliff is left but a line.
      for(const [a,b,c] of [[cut[0],cut[1],cut[2]],[cut[0],cut[2],cut[3]]]) {
        const u=b.map((v,k)=>v-a[k]),v=c.map((w,k)=>w-a[k]);
        if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>.01)m.face(code(i,j),a,b,c);
      }
    }
    if(open) {
      const lo=gap(steps[j]),hi=gap(steps[j+1]);
      for(const side of [-1,1]) {
        const [a,b]=mouth(j,lo,side),[A,B]=mouth(j+1,hi,side),y=steps[j],Y=steps[j+1];
        const face=[[a,y,side*lo],[b,y,side*lo],[B,Y,side*hi],[A,Y,side*hi]];
        m.face(y<3?wet:side<0?grey:ochre,...(side<0?face:face.reverse()));
      }
    }
  }
}

export function faraglioni(m) {
  m.floodlight(0xffd9a8,(code,x,y)=>.075*(1-Math.max(0,y)/130));
  stack(m,terra,111,1,[9,-14],{top:.25,sheer:.8,jag:.36});
  stack(m,mezzo,81,2,[-3,4],{top:.52,sheer:2.6,jag:.13,tunnel:21});
  stack(m,fuori,104,3,[-5,3],{top:.68,sheer:4,jag:.09});
}

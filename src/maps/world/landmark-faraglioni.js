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
  return {c,r:Array.from({length:n},(_,i)=>reach(i*2*Math.PI/n))};
}

/** Cliffs over a surveyed shoreline, up to a crest at the given height. */
function stack(m,outline,height,seed,crest,tunnel) {
  const n=m.detail?72:18, {c,r}=contour(outline,n);
  const levels=m.detail?[-12,0,3,.08,.14,.21,.28,.35,.42,.49,.56,.63,.7,.77,.84,.9,.95,1]:[-12,3,.22,.5,.75,.92,1];
  const heights=levels.map((v,i)=>v>1||v<=0||i<2?v:v*height);
  if(tunnel)heights.splice(heights.findIndex(y=>y>=tunnel),0,...(m.detail?[tunnel*.6,tunnel*.85,tunnel]:[tunnel]));
  heights.sort((a,b)=>a-b);
  const steps=heights.filter((y,i)=>!i||y-heights[i-1]>1.2);
  // Steep below, breaking back to a narrow crest that leans off the centre.
  const at=(i,j)=>{
    const k=i%n, y=steps[j], t=Math.max(0,y/height), a=k*2*Math.PI/n;
    const lean=t*t, f=t<.74?1-.52*t:.615*Math.max(.02,1-((t-.74)/.26)**1.25);
    const bump=j&&j<steps.length-1?1+(rough(k,j>>1,seed)-.5)*.09+(rough(k>>2,j>>3,seed+5)-.5)*.2+(rough(k>>1,j,seed+6)-.5)*.06:1;
    return [c[0]+crest[0]*lean+r[k]*f*bump*Math.sin(a),
      y+(j>1&&j<steps.length-1?(rough(k,j,seed+9)-.5)*height*.03-rough(k>>3,1,seed)*height*.13*lean*t:0),c[1]+crest[1]*lean+r[k]*f*bump*Math.cos(a)];
  };
  const code=(i,j)=>{
    const t=steps[j+1]/height,v=rough(i,j,seed+2);
    if(steps[j+1]<=3.1)return wet;
    const w=.6*rough(i>>2,j>>2,seed+3)+.4*v;
    if(t>.78&&w>.4)return v>.55?scrub:moss;
    if(t>.35&&v>.93)return moss;
    return w<.3?ochre:w<.48?grey:w<.7?stone:pale;
  };
  const gap=y=>tunnel&&y<tunnel?6.4*Math.sqrt(Math.max(0,1-(Math.max(0,y)/tunnel)**2)):0;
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
      m.face(code(i,j),...q.map((p,k)=>{ const g=k<2?lo:hi; return p[2]*side<g?[p[0],p[1],side*g]:p; }));
    }
    if(open) {
      const lo=gap(steps[j]),hi=gap(steps[j+1]);
      for(const side of [-1,1]) {
        // Reach the cliff at both mouths, where the outline meets the cut.
        const mouth=(level,g)=>{
          let left=0,right=0;
          for(let i=0;i<n;i++) {
            const a=at(i,level),b=at(i+1,level),z=side*g;
            if((a[2]-z)*(b[2]-z)>0)continue;
            const x=a[0]+(b[0]-a[0])*(z-a[2])/((b[2]-a[2])||1);
            left=Math.min(left,x); right=Math.max(right,x);
          }
          return [left,right];
        };
        const [a,b]=mouth(j,lo),[A,B]=mouth(j+1,hi),y=steps[j],Y=steps[j+1];
        const face=[[a,y,side*lo],[b,y,side*lo],[B,Y,side*hi],[A,Y,side*hi]];
        m.face(y<3?wet:side<0?grey:ochre,...(side<0?face:face.reverse()));
      }
    }
  }
}

export function faraglioni(m) {
  m.floodlight(0xffd9a8,(code,x,y)=>.075*(1-Math.max(0,y)/130));
  stack(m,terra,111,1,[4,6]);
  stack(m,mezzo,81,2,[-3,4],21);
  stack(m,fuori,104,3,[-6,2]);
}

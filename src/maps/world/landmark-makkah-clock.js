// The clock tower of the Abraj Al-Bait, from the podium's roof to the crescent.
// The podium and the six hotel towers around it stay with the city.
// Origin at the middle of the tower, -Z is geographic north.
import { glow, panel, sides, tau, wall } from './landmark-architecture.js';
import { dial, lathe } from './landmark-classical.js';

const sand=0xd8c6a2, pale=0xe9dcbf, shade=0xb09b78, glass=0x5f7480, gold=0xd3a744, white=0xf1efe6, green=0x1f5a47;

function octagon(y,w,d,cut) {
  const a=w/2,b=d/2;
  return [[-a+cut,b],[a-cut,b],[a,b-cut],[a,-b+cut],[a-cut,-b],[-a+cut,-b],[-a,-b+cut],[-a,b-cut]].map(([x,z])=>[x,y,z]);
}

export function makkahClock(m) {
  const {detail,night,box,tower,beam}=m, pane=night?glow(0xd8b071):glass;
  const lit=night?glow(0x37c48b):white, mark=night?glow(0xf5f3e6):green, rim=night?glow(0xe6bd62):gold;
  m.floodlight(0xffe2ae,(code,x,y)=>y>400?.5:.12);
  // The hotel. Bay windows between stone piers, floors in groups of ten.
  box(0,20,0,77,336,47.6,sand);
  for(const [u,v,w,half] of [[0,1,77,23.8],[0,-1,77,23.8],[1,0,47.6,38.5],[-1,0,47.6,38.5]]) {
    const p=wall(u*half,v*half,u,v),n=Math.round(w/7),d=w/n;
    for(let i=0;i<n;i++) {
      const x=-w/2+d*(i+.5),middle=Math.abs(x)<w*.2;
      if(!detail) { if(i%2)panel(m,p,x,82,d,262,.3,pane); continue; }
      for(let j=0;j<14;j++)panel(m,p,x,82+j*19,d*(middle?.7:.46),15.4,.3,night&&(i*5+j*3+i*j)%7<3?shade:pane);
    }
    if(detail)for(let j=0;j<8;j++)panel(m,p,0,78+j*38,w,2.4,.6,pale);
    for(const s of sides)panel(m,p,s*(w/2-2),80,4,276,.7,pale);
  }
  // The crown flares out over the hotel, then the clock begins.
  const rings=[[356,77,47.6,1],[372,79,52,3],[389,74,56,5],[403,82,63,8],[417,82,63,8],[419,68,50,4],[426,66,48,3]].map(q=>octagon(...q));
  for(let i=1;i<rings.length;i++)m.skin(rings[i-1],rings[i],[pale,sand,pale,shade,pale,sand][i-1],i===rings.length-1);
  if(detail)for(const [u,v,w,half] of [[0,1,66,31.5],[0,-1,66,31.5],[1,0,47,41],[-1,0,47,41]]) {
    const p=wall(u*half,v*half,u,v),n=Math.round(w/6);
    for(let i=0;i<n;i++)panel(m,p,(i+.5-n/2)*w/n,404.5,w/n*.6,9,.2,pane);
  }
  box(0,426,0,55,69,41,sand);
  // A clock on each side, in a square frame with a pointed gable.
  for(const [u,v,w,half] of [[0,1,43,22.6],[0,-1,43,22.6],[1,0,37,28.9],[-1,0,37,28.9]]) {
    const p=wall(u*half,v*half,u,v), back=wall(u*(half-3),v*(half-3),u,v);
    for(const [a,b] of [[-w/2,-w/2+2.6],[w/2-2.6,w/2]])m.face(rim,p(a,428,.4),p(b,428,.4),p(b,470,.4),p(a,470,.4));
    panel(m,p,0,427,w,2.8,.4,rim);
    panel(m,p,0,468.4,w,2.8,.4,rim);
    panel(m,p,0,428,w,42,0,green);
    dial(m,p,449,w>40?17.6:16.2,lit,rim,mark);
    m.face(pale,p(-w/2,471),p(w/2,471),p(w*.3,486),p(0,497));
    m.face(pale,p(-w/2,471),p(0,497),p(-w*.3,486));
    if(detail) {
      // The gilded field of the gable stays without its inscription.
      m.face(rim,p(-w*.36,473.4,.3),p(w*.36,473.4,.3),p(w*.2,484.6,.3),p(0,492,.3));
      m.face(rim,p(-w*.36,473.4,.3),p(0,492,.3),p(-w*.2,484.6,.3));
    }
    m.face(shade,p(w/2,471),back(w/2,471),back(0,497),p(0,497));
    m.face(shade,back(-w/2,471),p(-w/2,471),p(0,497),back(0,497));
  }
  // Four turrets with gilded points and small crescents.
  for(const x of sides)for(const z of sides) {
    const X=x*27,Z=z*21.7;
    box(X,417,Z,10.5,75,7.8,sand);
    if(detail)for(const y of [428,440,452,464,476])for(const s of sides)
      panel(m,wall(X,Z+s*3.9,0,s),0,y,3.4,8.5,.15,pane);
    box(X,492,Z,12,3.4,9.6,pale);
    lathe(m,X,Z,[[495.4,3.4],[500,3.4,pale],[502,4,gold],[514,.12,rim]],detail?8:4,false);
  }
  // Gallery, jewel and spire.
  const n=detail?16:8;
  lathe(m,0,0,[[493,19],[500,17.5,sand],[501,15,pale],[508,14.4,pane],[513,15.6,gold],[514,13,gold],[522,11,rim],[529,7.4,gold],
    [532,7.4,pane],[545,6,gold],[559,4.6,gold],[561,6.6,rim],[564,6.6,pane],[566,4,rim],[580,1.2,gold]],n,false);
  if(detail)for(let i=0;i<8;i++) {
    const a=tau*(i+.5)/8,at=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
    beam(at(15.4,508),at(6.2,545),.5,gold);
    tower(...at(16,500),1.1,12,.1,rim,5);
  }
  // The crescent opens upwards, 23 metres from side to side of its disc.
  const k=detail?18:9;
  const at=(i,r,c,z)=>{ const a=2.12+i*(tau-1.1)/k; return [r*Math.cos(a),c+r*Math.sin(a),z]; };
  for(let i=0;i<k;i++)for(const z of sides) {
    const O=j=>at(j,11.5,591.2,0),I=j=>at(j,8.7,592.8,0),M=j=>at(j,10.1,592,z*1.5),[a,b]=z>0?[i,i+1]:[i+1,i];
    m.face(rim,O(a),O(b),M(b),M(a));
    m.face(rim,M(a),M(b),I(b),I(a));
  }
}

// Tokyo Skytree. The rib lines approach a common cone tangent at 315 m.
// Straight steel chord segments preserve the triangular base and curved waist.
import { glow, sides, tau } from './landmark-architecture.js';
import { lathe } from './landmark-classical.js';

const pale=0xe9f1f2, steel=0xacbac5, blue=0x506986, glass=0x324963;
const beacon=m=>m.night?glow(0xff452a):0xcf463d;
const led=m=>m.night?glow(0x439bff):0x839fba;
const pearl=m=>m.night?glow(0xffe0ac):pale;
const radius=68/Math.sqrt(3);
function rib(i,n,y) {
  const a=tau*i/n, k=3*i/n, b=tau*Math.floor(k)/3;
  const f=k-Math.floor(k),c=b+tau/3;
  const x=radius*((1-f)*Math.sin(b)+f*Math.sin(c));
  const z=-radius*((1-f)*Math.cos(b)+f*Math.cos(c));
  // At the three main legs the section bends inwards (sori). Halfway
  // along each side it bows outwards (mukuri). Both corrections vanish
  // with zero slope at the circular 32 m diameter joint.
  const w=Math.max(0,1-y/315)**2;
  const r=16+(315-y)*.0386-w*(16+315*.0386);
  return [x*w+Math.sin(a)*r,y,z*w-Math.cos(a)*r];
}

function trellis(m,start,end,bays) {
  const {detail,beam,night}=m;
  const n=detail?12:6;
  const nodes=y=>Array.from({length:n},(_,i)=>rib(i,n,y));
  let row=nodes(start);
  for(let j=0;j<bays;j++) {
    const y=start+(end-start)*(j+1)/bays;
    const next=nodes(y);
    for(let i=0;i<n;i++) {
      const a=row[i],b=row[(i+1)%n],c=next[i],d=next[(i+1)%n];
      const corner=i%(n/3)===0;
      const tone=night?(y>270||y<97?pearl(m):glow(0x7bbdfe)):pale;
      const gauge=corner?1.13-.46*y/497:detail?.47:.74;
      beam(a,c,gauge,corner?tone:pale);
      beam(c,d,detail?.34:.57,steel);
      beam(a,d,detail?.38:.64,i%2?tone:steel);
      if(detail||j%2===0)beam(b,c,detail?.38:.64,i%2?pale:tone);
    }
    row=next;
  }
}

function tembo(m) {
  const {detail,night,beam}=m, n=detail?24:10;
  const ledge=led(m),pane=night?glow(0x6a7791):glass;
  const bowl=detail?[
    [301,15.77],[305,17.62,steel],[308,18.25,pale],[310,18.55,blue],
    [314.91,19.02,steel],[316,19.76,ledge],[318.5,20.03,pale],
    [322.9,20.91,pane],[324.18,21.47,pale],[330.21,22.48,steel],
    [339.8,23.71,steel],[343.94,24.16,pane],[344.68,24.5,pale],
    [348.47,24.96,pane],[349.32,25.35,steel],[352.18,25.59,pane],
    [353.36,25.98,ledge],[354.4,25.84,pale],[355.6,21.52,blue],[358,16.38,steel],
  ]:[[301,15.76],[316,19.76,steel],[323,21,glass],[338,23.37,pale],[350,25.2,pane],
    [353.36,25.98,ledge],[358,16,steel]];
  lathe(m,0,0,bowl,n);
  if(!detail)return;
  for(let i=0;i<48;i++) {
    const a=i*tau/48,x=Math.sin(a),z=Math.cos(a);
    beam([x*23.85,339.87,z*23.85],[x*25.94,353.42,z*25.94],.134,pale);
    if(i%2===0) {
      beam([x*18.46,308,z*18.46],[x*23.87,339.9,z*23.87],.169,pale);
      m.tower(x*25.43,353.28,z*25.43,.19,.57,.18,i%6?steel:beacon(m),4);
    }
  }
}

function galleria(m) {
  const {detail,night,face,beam}=m;
  const pane=night?glow(0x869ab0):glass;
  const n=detail?24:10;
  lathe(m,0,0,[[431.61,11.36],[435.42,14.52,steel],[437.33,15.2,pale],
    [443.16,15.43,pane],[444.09,15.52,pale],[449.33,15.66,pane],[450.76,16.01,led(m)],
    [451.88,15.35,pale],[454.24,12.28,steel]],n);
  if(!detail)return;
  // Walkway climbing from the 445 m lobby to the 451.2 m high point.
  const at=(j,d,h)=>{
    const a=tau*j/40;
    return [d*Math.sin(a),444.55+6.65*j/40+h,d*Math.cos(a)];
  };
  for(let i=0;i<40;i++) {
    const a=at(i,17.29,0),b=at(i+1,17.29,0),c=at(i+1,17.29,2.12),d=at(i,17.29,2.12);
    face(pane,a,b,c,d);
    face(pale,d,c,at(i+1,14.37,2.12),at(i,14.37,2.12));
    face(steel,b,a,at(i,14.37,0),at(i+1,14.37,0));
    beam(a,b,.18,led(m));
    beam(a,d,.143,steel);
  }
  // Vertical ranks of small microwave dishes between the two observatories.
  for(const s of sides)for(let j=0;j<6;j++) {
    const y=376+j*7.34,r=16-(y-315)*.0386;
    beam([s*r,y,0],[s*(r+2.83),y,0],.59,steel);
    m.tower(s*(r+2.81),y-1.05,0,1.43,2.27,1.33,pale,6);
  }
}

function gainTower(m) {
  const {detail,tower,night,beam}=m;
  const light=night?glow(0xc5efff):pale;
  tower(0,494.21,0,3,137,2.84,steel,detail?12:6);
  const n=detail?12:6;
  for(const [a,b,r] of [[523,535,4.37],[536,555,4.26],[556,569,4.14],
    [570,582,4.04],[583,595,3.9],[596,608,3.86],[609,621,3.71],[622,630.61,4.44]]) {
    tower(0,a,0,r,b-a,r,whiteBand(a),n);
    if(!detail)continue;
    tower(0,a-.48,0,r+.49,.77,r+.49,blue,n);
    tower(0,b-.64,0,r+.54,.62,r+.54,light,n);
    for(let j=0;j<8;j++) {
      const u=tau*j/8,x=r*Math.cos(u),z=r*Math.sin(u);
      beam([x,a,z],[x,b,z],.209,pale);
    }
  }
  function whiteBand(y){return y>581?light:pale;}
  tower(0,630.61,0,5.32,2.45,5.73,pale,n);
  tower(0,633.06,0,4.41,.94,4.33,beacon(m),n);
}

export function tokyoSkytree(m) {
  const {detail,beam,tower,night}=m;
  // The 19 m Solamachi roof has its own OSM anchor. Keep the whole mall.
  for(let j=0;j<3;j++) {
    const [x,,z]=rib(j,3,0);
    tower(x,-11,z,2.31,13.42,1.83,steel,6);
    const a=j*tau/3;
    const x0=7.9*Math.sin(a),z0=-7.9*Math.cos(a);
    beam([x0,0,z0],[x0*.86,315,z0*.86],1.23,night?led(m):blue);
  }
  tower(0,-10,0,4,385,4,night?glow(0x1c78d6):0x98a6b0,12);
  if(detail)for(let i=0;i<8;i++) {
    const a=i*tau/8,x=6.35*Math.sin(a),z=6.35*Math.cos(a);
    beam([x,18,z],[x,302,z],.45,steel);
  }
  trellis(m,0,315,detail?18:8);
  tembo(m);
  trellis(m,355,435,detail?5:2);
  galleria(m);
  trellis(m,453.6,496.1,detail?3:2);
  tower(0,495.61,0,9.83,1.39,9.83,pearl(m),detail?16:8);
  gainTower(m);
}

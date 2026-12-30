// Turned stone, metal and clock details reused across the surveyed monuments.
import { tau } from './landmark-architecture.js';

// Ordered [height, radius, colour of the course below] sections. The last
// ring alone is capped, keeping ledges without stacks of invisible faces.
export function lathe(m,x,z,sections,n,cap=true) {
  const ring=(y,r)=>Array.from({length:n},(_,i)=>[x+r*Math.sin(i*tau/n),y,z+r*Math.cos(i*tau/n)]);
  let a=ring(...sections[0]);
  for(let j=1;j<sections.length;j++) {
    const [y,r,col]=sections[j], b=ring(y,r);
    m.skin(a,b,col,cap&&j===sections.length-1);
    a=b;
  }
}

export function dial(m,p,y,r,ground,trim,hands) {
  const n=m.detail?24:12;
  const at=(i,s,d)=>p(r*s*Math.sin(tau*i/12),y+r*s*Math.cos(tau*i/12),d*r);
  for(let j=0;j<n;j++) {
    const a=12*j/n,b=12*(j+1)/n;
    m.face(ground,p(0,y,.08*r),at(b,1,.08),at(a,1,.08));
    m.face(trim,at(a,1,.08),at(b,1,.08),at(b,1.12,.16),at(a,1.12,.16));
  }
  if(!hands)return;
  if(m.detail)for(let i=0;i<12;i++) {
    const a=i%3?.78:.66;
    m.face(hands,at(i-.052,a,.12),at(i+.052,a,.12),at(i+.052,.95,.12),at(i-.052,.95,.12));
  }
  for(const [i,h] of [[10.16,.55],[2,.84]]) {
    m.face(hands,at(i-3,.065,.14),at(i+6,.17,.14),at(i+3,.065,.14),at(i,h,.14));
  }
}

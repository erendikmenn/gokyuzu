// São Paulo: the Octávio Frias de Oliveira bridge over the Pinheiros and the
// Municipal Theatre. Axes and heights: docs/map/world-landmarks.md.
import { angle, block, figure, glow, inset, lathe, lot, pane, panel, prism, sides, tau, wall, walls, wash, windows } from './landmark-stonework.js';

const dark=0x2c2f33;

// The two curved decks are the city's own bridges. This is their mast and
// the yellow stays. -Z points west along the middle of both roads.
export function ponteEstaiada(m) {
  const {box,face,beam,skin,detail,night}=m, concrete=0xc9c6bd, stay=night?glow(0xd9c23c):0xe3b81f;
  wash(m,[],1,0x9fe08c,.001);
  // Legs from 76 m apart at the ground to 35 m apart at 138 m, crossed.
  const leg=(s,y)=>s*(-38+55.7*(y+4)/142);
  const ring=(s,y,k=(y+4)/142)=>{const c=leg(s,y),a=4.2-1.7*k,b=6.4-2.6*k;return [[c-a,y,b],[c+a,y,b],[c+a,y,-b],[c-a,y,-b]];};
  for(const s of sides) {
    const cut=[-4,30,62,94,138];
    for(let i=1;i<cut.length;i++)skin(ring(s,cut[i-1]),ring(s,cut[i]),concrete,i===cut.length-1);
    box(s*-37.6,-4,0,13,5,19,concrete);
  }
  // Ties below each deck and where the legs cross.
  box(0,3.2,0,68,2.6,6.4,concrete);box(0,90.5,0,7,7,8,concrete);
  // Centre lines of the lower and the upper deck in this frame.
  const roads=[
    {lift:6.2,mast:1,run:[[25,138],[25,100],[23,75],[10,21],[1,2],[-17,-28],[-37,-54],[-71,-88],[-109,-112],[-159,-137]]},
    {lift:12.4,mast:-1,run:[[-32,140],[-31,95],[-24,63],[-9,16],[-2,3],[14,-26],[33,-53],[59,-79],[107,-115],[161,-141]]},
  ];
  for(const {lift,mast,run} of roads)for(const e of sides) {
    const way=e>0?run.slice(0,5).reverse():run.slice(4),n=detail?18:4;
    for(let i=0;i<n;i++) {
      const t=detail?i/17:(i+.5)/4;
      let s=22+t*112,j=1,l;
      while(s>(l=Math.hypot(way[j][0]-way[j-1][0],way[j][1]-way[j-1][1]))&&j<way.length-1){s-=l;j++;}
      const [a,b]=[way[j-1],way[j]],u=(b[0]-a[0])/l,v=(b[1]-a[1])/l,x=a[0]+u*s,z=a[1]+v*s;
      const y=lift+(z>0?Math.min(4.6,z*.05):-.4),top=70+t*63;
      for(const o of sides)beam([leg(mast,top)+o*.9,top,e*2.4],[x-v*o*7.6,y,z+u*o*7.6],detail?.13:.26,stay);
    }
  }
  if(night)for(const s of sides)beam([leg(s,138),138,0],[leg(s,138),140,0],.5,glow(0xff4a30));
  else if(detail)for(const s of sides)beam([leg(s,138),138,0],[leg(s,138),140,0],.2,0xb04a3a);
}

// The front with its loggia faces the Praça Ramos de Azevedo at -Z.
export function theatroMunicipalSaoPaulo(m) {
  const {box,face,beam,detail,night}=m, stone=0xcda97e, pale=0xe0c49c, deep=0x9c7a55, roof=0x7b7a70, bronze=0x4a4a3c, glass=night?glow(0xffc36e):0x43413d;
  wash(m,[dark,roof],1,0xffc987,.003);
  const rows=detail?[[1.6,3.6],[7.6,5.4],[15.4,2.4]]:[[2,16]];
  // Long body, narrower stage at the back.
  lot(m,[[-21.5,-33],[-21.6,36],[-20.5,44.2],[23,44.2],[22.6,-33]],-5,19.4,stone,roof,{bay:4.8,rows,size:.36,trim:pale,shape:'round'});
  for(const s of sides)block(m,s*22.6,-36.2,8.8,7,-5,11.6,stone,{cornice:pale,rows:[[1.6,5.6]],bay:6,size:.42,trim:pale,shape:'round',out:.4});
  // Front building: rustic arches below, five high windows between columns.
  const F=-42.4,p=wall(0,F,0,-1);
  box(0,-5,-37,34,24.4,10.8,stone);
  if(detail)for(let i=0;i<4;i++)box(0,.8+i*1.4,F+.2,34.3,.3,.8,deep);
  box(0,6.6,F+.2,35,.7,1.8,pale);box(0,17,F+.4,35,.9,1.8,pale);box(0,19.4,-37,34.8,.8,11.8,pale);
  for(let i=-2;i<=2;i++) {
    const u=i*4.3;
    if(detail){m.arch(...p(u,.2,.2),angle(p),2.6,5.4,glass,pale);m.arch(...p(u,7.6,.2),angle(p),2.9,8,glass,pale);panel(m,p,u,17.9,2.4,1.1,.7,deep);}
    else {panel(m,p,u,.2,2.4,5.2,.2,glass);panel(m,p,u,7.6,2.9,7.6,.2,glass);}
  }
  for(let i=-3;i<=3;i++){const [x,,z]=p((i-.0)*4.3-Math.sign(i)*0,0,.8);if(Math.abs(i)<3||detail)lathe(m,x+2.15*(i<3?1:0),z,[[7.3,.55],[16,.45,pale],[17,.75,pale]],detail?8:4,false);}
  // Side bays with broken pediments and bronze groups, 32 m high.
  for(const s of sides) {
    const x=s*14.6;
    box(x,-5,-37.2,8.6,27,12.4,stone);box(x,6.6,-37.2,9.4,.7,13,pale);box(x,17,-37.2,9.4,.9,13,pale);box(x,21.6,-37.2,9.6,.9,13.2,pale);
    const q=wall(x,-43.4,0,-1);
    if(detail){m.arch(...q(0,.2,.15),angle(q),2.8,5.4,glass,pale);m.arch(...q(0,7.8,.15),angle(q),3,7.4,glass,pale);for(const o of sides)lathe(m,x+o*3.3,-44,[[7.3,.6],[16,.5,pale],[17,.8,pale]],8,false);m.arch(...q(0,18.1,.3),angle(q),2,2.4,dark,pale);}
    else panel(m,q,0,7.8,3,7,.15,glass);
    const k=detail?8:4;
    for(let i=0;i<k;i++){const a=t=>[4.6*Math.cos(Math.PI*t/k),22.4+3.2*Math.sin(Math.PI*t/k)],[b,c]=a(i),[d,e]=a(i+1);face(pale,q(0,22.4,.2),q(b,c,.2),q(d,e,.2));face(pale,q(b,c,.2),q(b,c,-11),q(d,e,-11),q(d,e,.2));}
    box(x,25.2,-39,3,1.8,3,pale);
    figure(m,x,27,-39,5,bronze);
    if(detail){for(const o of sides)figure(m,x+o*1.7,25.6,-39.6,3.2,bronze);beam([x,30.5,-39],[x+s*1.2,33,-39],.16,bronze);}
  }
  if(detail)for(const x of [-4.4,4.4]){box(x,20.2,-41,1.6,1.4,1.6,pale);figure(m,x,21.6,-41,3,bronze);}
  for(let i=0;i<(detail?5:2);i++)box(0,-5,-44.6-i*(detail?.9:2),26,5.2-i*(detail?.9:2),detail?1.1:2.2,0xb5a68d);
  // Low round roof of the auditorium and the high stage house.
  const n=detail?24:10;
  lathe(m,0,-4,[[19.4,15.2],[25,15.2,stone],[25.6,15.8,pale],[26,15,pale],[29.4,6,roof],[30.4,2.2,roof],[31.6,2,pale],[32.4,.3,roof]],n);
  if(detail)for(let i=0;i<12;i++){const a=(i+.5)*tau/12;panel(m,wall(15.1*Math.sin(a),-4+15.1*Math.cos(a),Math.sin(a),Math.cos(a)),0,20.6,2,2.8,.15,pane(m,(u,y)=>[a*9,y,u],i,20));}
  const stage=[[-15,11],[-14.4,36.6],[17.2,36.2],[16.6,11]];
  prism(m,stage,19.4,28.4,stone,roof);
  const lift=(k,y)=>inset(stage,k).map(([x,z])=>[x,y,z]);
  m.skin(lift(-.5,28.4),lift(7,32),roof);
  for(const [q,w] of walls(1,23.8,31,25))if(detail)windows(m,q,{w:w-3,n:5,rows:[[23,3]],size:.36,trim:pale});
}

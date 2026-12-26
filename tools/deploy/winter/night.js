// Distant scenery is painted once per size. Only the near snow needs a moving layer.
function random(seed) {
  return () => ((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
function surface(canvas) {
  const w=canvas.clientWidth, h=canvas.clientHeight, dpr=Math.min(1.65,devicePixelRatio);
  canvas.width=w*dpr; canvas.height=h*dpr;
  const ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);
  return {ctx,w,h};
}
export function night(canvas,compact) {
  const {ctx:g,w,h}=surface(canvas);
  const rand=random(280);
  const scale=Math.min(w/(compact?560:1240),h/(compact?980:800));
  function rect(c,...p) {g.fillStyle=c;g.fillRect(...p)}
  function circle(c,x,y,r) {g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill()}
  function poly(c,...points) {
    g.beginPath();
    for (const [x,y] of points) g.lineTo(x,y);
    g.closePath();g.fillStyle=c;g.fill();
  }
  function gradient(y,end,...colors) {
    const grad=g.createLinearGradient(0,y,0,end);
    colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
    return grad;
  }
  function glow(c,x,y,r) {
    const grad=g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,c);grad.addColorStop(1,c.slice(0,7)+'00');
    circle(grad,x,y,r);
  }
  rect(gradient(0,h*.96,'#040e2c','#0a2353','#134689','#387bb7','#8ce3ed'),0,0,w,h);
  glow('#257aff70',.71*w,.49*h,.66*h);
  // The northern lights and a soft moon high over the right wing.
  const mX=w*(compact?.815:.885), mY=h*(compact?.157:.213), r=scale*(compact?33:49);
  g.save();
  g.scale(w/1400,h/900);
  for(let i=0;i<2;i++) {
    g.translate(i*140,-i*52);
    for(let x=300;x<1500;x++) {
      const y=396+110*Math.sin(x*.0048-1)-.29*(x-600)+32*Math.cos(x*.012);
      const alpha=Math.min(1,(x-300)/600)*(.084+rand()*.012);
      g.globalAlpha=alpha;
      const band=g.createLinearGradient(x,y,x-25,y-280);
      band.addColorStop(0,'#3ce9f000');band.addColorStop(.12,'#2fffd0');band.addColorStop(1,'#7698ff00');
      poly(band,[x,y],[x+3,y],[x-24,y-300],[x-27,y-300]);
    }
  }
  g.restore();
  if(compact) rect(gradient(.3*h,.89*h,'#05133200','#092450af','#06173de8'),0,0,w,h);
  else glow('#06163ca8',.16*w,.6*h,.44*w);
  for(let i=0;i<w*h/2400;i++) {
    const x=rand()*w, y=rand()*h*.85;
    circle('rgba(219,242,255,'+(.25+rand()*.68)+')',x,y,.28+rand()*.91);
  }
  for(const [x,y,s] of [[.061,.325,6],[.454,.162,8],[.396,.649,5],[.943,.418,7],[.572,.246,4],[.237,.093,4],[.112,.49,4],[.92,.646,4],[.729,.093,5]]) {
    g.save(); g.translate(x*w,y*h); g.scale(scale*s,scale*s);
    glow('#c0eaff65',0,0,2.1);
    poly('#fff8da',[-1,0],[-.19,-.15],[0,-1.34],[.19,-.15],[1,0],[.19,.15],[0,1.34],[-.19,.15]);
    g.restore();
  }
  glow('#90f9ff59',mX,mY,r*4.8);
  glow('#d5ffff99',mX,mY,r*2);
  circle(gradient(mY-r,mY+r,'#fffde7','#d9faff'),mX,mY,r);
  for(let i=0;i<12;i++) {
    const a=rand()*tau, b=rand()*.78;
    circle('#89cbe822',mX+Math.cos(a)*b*r,mY+Math.sin(a)*b*r,r*(.03+rand()*.12));
  }
  function ridge(x,y,size,tint,shade,snow) {
    g.save();
    g.translate(x,y);g.scale(size*(.65+rand()*.56)*(rand()>.5?1:-1),size);
    poly(tint,[-1.7,0],[-1.2,-.31],[-1.09,-.29],[-.71,-.6],[-.61,-.56],[-.47,-.72],[-.39,-.71],[0,-1],[.245,-.726],[.34,-.73],[.75,-.39],[.815,-.459],[1.53,0]);
    poly(shade,[0,-1],[.245,-.726],[.34,-.73],[.75,-.39],[.815,-.459],[1.53,0],[-.14,0],[.083,-.53],[-.059,-.484],[.071,-.79]);
    poly(snow,[-.801,-.427],[-.472,-.72],[-.394,-.71],[0,-1],[.245,-.726],[.34,-.73],[.648,-.47],[.298,-.63],[.274,-.59],[.147,-.729],[.208,-.57],[0,-.938],[-.024,-.77],[-.124,-.807],[-.252,-.56],[-.218,-.72],[-.48,-.52],[-.403,-.64]);
    poly(snow,[-.12,-.724],[-.001,-.867],[-.344,-.317]);
    g.restore();
  }
  const horizon=h*.916;
  const height=scale*(compact?87:166);
  for (let x=-height*.4;x<w+height;x+=height*(.51+rand()*.43)) {
    const s=height*(.51+rand()*.53)*(.65+Math.abs(x/w-.44)*.94)*(x<w*.42?.84:1);
    ridge(x,horizon,s,'#3876af','#285895','#86c5ea');
  }
  const water=gradient(horizon-height*.65,horizon,'#20498300','#3673b6c9');
  rect(water,0,horizon-height*.65,w,height*.65);
  function fir(x,y,size,color,cap,decorated=false) {
    g.save(); g.translate(x,y); g.scale(size,size);
    rect(color,-.03,-.16,.06,.17);
    for (let i=0;i<6;i++) {
      const t=-1+i*.14, b=.12+i*.037;
      poly(color,[0,t],[-b,t+.312],[-b*.48,t+.27],[-b*.52,t+.302],[.08*b,t+.265],[b,t+.32],[b*.81,t+.264],[b*.96,t+.292]);
      if(cap) poly(cap,[0,t],[-b*.93,t+.284],[-b*.35,t+.218],[-b*.44,t+.26],[0,t+.195],[b*.426,t+.221],[b*.144,t+.169],[b*.61,t+.195]);
      if(decorated && i) for(let j=-i;j<=i;j++) {
        const bx=j/i*b*.795, by=t+.285-.052*(j/i)**2;
        glow('#ff9c2a88',bx,by,.073);
        circle(j%3?'#ffe499':'#ff7552',bx,by,.014);
      }
    }
    g.restore();
  }
  for(let k=0;k<2;k++) {
    for (let x=0;x<=w+12;x+=scale*(1.7+rand()*4.6)) {
      const edge=Math.abs(.5-x/w)*2;
      const size=scale*(7+rand()*14+edge**3*32);
      const y=horizon+k*8*scale-height*(.019+.226*edge**3+.04*Math.sin(x/height*6));
      rect(k?'#102c59':'#1c4478',x,y-1,10*scale,horizon-y+15*scale);
      fir(x,y,size,k?'#102c59':'#1c4478');
    }
  }
  // Runway lights, taxiway and the snowfield.
  rect(gradient(horizon,h,'#70a9dc','#275095'),0,horizon,w,h-horizon);
  const vp=w*.59;
  const perspective=(x,z)=>[vp+x*(.026+z)*w,horizon+z*h*.091];
  poly('#10234b',perspective(-.23,0),perspective(.23,0),perspective(.23,1),perspective(-.23,1));
  for(let j=0;j<20;j++) {
    const z=(j/19)**2;
    const [x,y]=perspective(0,z);
    if(j%2) rect('#bdefff',x-4*z*scale,y,8*z*scale,4*z*scale);
    for(const s of [-.232,.232,-.3,.3]) {
      const [x,y]=perspective(s,z), blue=Math.abs(s)>.28;
      glow(blue?'#42dfffaa':'#ff9721dd',x,y,(3+15*z)*scale);
      circle(blue?'#a8fcff':'#ffefb4',x,y,(.8+2.52*z)*scale);
    }
  }
  function cabin(x,y,s) {
    g.save(); g.translate(x,y);g.scale(s,s);
    rect('#141d44',-19,-13,39,14);
    poly('#111736',[-22,-12],[-8,-24],[9,-24],[25,-12]);
    poly('#8cbae8',[-8,-24],[9,-24],[26,-12],[6,-12]);
    poly('#d9edff',[-23,-12],[-8,-25],[10,-25],[9,-23],[-7,-23],[-21,-11]);
    for(const a of [-14,-7,5,13]) {
      glow('#ff853588',a,-6,11);rect('#ffd884',a,-9,4,6);
    }
    g.restore();
  }
  for(let i=0;i<90;i++) {
    const x=rand()*w;
    if(Math.abs(x-vp)<.045*w) continue;
    const y=horizon-1-rand()*5*scale;
    glow('#ff8a4488',x,y,scale*7);
    circle('#ffda82',x,y,scale*(.54+rand()));
  }
  for(const [x,s] of [[.19,.91],[.235,1.12],[.312,.81],[.76,.8],[.813,1.12],[.929,.87]]) cabin(x*w,horizon+4*scale,s*scale);
  // Tower with a wrap-around lit cab and a beacon.
  g.save();g.translate((compact?.882:.679)*w,horizon+scale*3);const tower=scale*(compact?.82:.854);g.scale(tower,tower);
  rect('#102246',-12,-85,24,85);rect('#446998',-12,-85,7,85);
  for(let y=-18;y>-71;y-=13) rect('#ffcc73',-3,y,5,7);
  poly('#0a1c42',[-25,-89],[25,-89],[12,-69],[-12,-69]);
  rect('#18305a',-28,-90,56,5);
  poly('#ffb456',[-26,-107],[26,-107],[21,-91],[-21,-91]);
  for(let x=-24;x<=24;x+=8) poly('#1a2c53',[x-1,-108],[x+1,-108],[.82*x+1,-90],[.82*x-1,-90]);
  rect('#0d1c45',-31,-111,62,5);rect('#c7e9ff',-31,-113,62,2);
  rect('#18305a',-13,-121,26,8);rect('#172849',-1,-146,2,26);
  glow('#ff4359ee',0,-146,13);circle('#ff7762',0,-146,3);circle('#fff3bf',0,-146,1.45);
  glow('#f9953288',0,-100,38);
  g.restore();
  for (const side of [-1,1]) {
    const x=side<0?0:w;
    for (let i=0;i<32;i++) {
      const d=rand();
      fir(x-side*d*w*.18,h*(.99+rand()*.046),scale*((1-d)*92+rand()*47+25),'#0d2754','#4272a4');
    }
    for(const [dx,s] of [[.144,84],[.011,224],[.047,111],[.162,62],[.073,151]]) {
      fir(x-side*dx*w,h*1.035,s*scale*(compact?.84:1),'#071941','#568abb',dx===.073);
    }
  }
}

export function flakes(canvas) {
  const {ctx:g,w,h}=surface(canvas);
  const rand=random(438);
  const points=Array.from({length:Math.min(w*h/5500,370)},()=>{
    const r=.65+rand()**3*3;
    return {x:rand()*w,y:rand()*h,drift:rand()*10,r};
  });
  return t=>{
    g.clearRect(0,0,w,h);
    for(const p of points) {
      const x=(p.x+Math.sin(t+p.drift)*14+t*p.r*3+w)%w;
      const y=(p.y+t*(11+p.r*13))%(h+10)-5;
      g.globalAlpha=(x<w*.425 && y>h*.13 && y<h*.79)?.24:.63;
      circleSnow(x,y,p.r);
    }
  };
  function circleSnow(x,y,r) {
    g.beginPath();g.fillStyle='white';g.arc(x,y,r*.68,0,tau);g.fill();
  }
}
const tau=2*Math.PI;

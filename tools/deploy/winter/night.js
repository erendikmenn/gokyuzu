const tau=2*Math.PI;
function random(seed) {
  return () => ((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
function surface(canvas) {
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const dpr=Math.min(1.6,devicePixelRatio,2460/Math.max(w,h));
  canvas.width=w*dpr; canvas.height=h*dpr;
  const ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);
  return {ctx,w,h};
}
function glow(g,x,y,r,color) {
  const light=g.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0,color); light.addColorStop(1,color.slice(0,7)+'00');
  g.fillStyle=light;
  g.fillRect(x-r,y-r,2*r,2*r);
}
function star(g,x,y,r) {
  g.save(); g.translate(x,y);g.scale(r,r);
  g.fillStyle='#fff7d7';
  g.beginPath();g.moveTo(0,-1.4);
  g.quadraticCurveTo(.08,-.14,.94,0);
  g.quadraticCurveTo(.08,.14,0,1.4);
  g.quadraticCurveTo(-.08,.14,-.94,0);
  g.quadraticCurveTo(-.08,-.14,0,-1.4);
  g.fill();g.restore();
}

export function night(canvas,compact) {
  const {ctx:g,w,h}=surface(canvas);
  const rand=random(280);
  const scale=Math.min(w/(compact?500:1320),h/830);
  g.globalCompositeOperation='lighter';
  glow(g,w*(compact?.58:.72),h*(compact?.28:.42),h*.45,'#247cac59');
  for(let i=0;i<w*h/3000;i++) {
    const x=rand()*w, y=rand()*h*.8;
    g.fillStyle='rgba(206,226,255,'+(.25+rand()*.5)+')';
    g.beginPath(); g.arc(x,y,.24+rand()*.8,0,tau); g.fill();
  }
  for(const [x,y,s] of [[.057,.329,7],[.435,.182,7],[.437,.587,4],[.931,.408,7],
    [.546,.19,5],[.298,.079,3],[.084,.58,4],[.944,.627,4],[.794,.093,5]]) {
    glow(g,x*w,y*h,2*s*scale,'#a2d8ff88');
    star(g,x*w,y*h,s*scale);
  }
}

// Near and far snow move at different rates. A roll launches two short fireworks.
export function flakes(canvas,compact) {
  const {ctx:g,w,h}=surface(canvas);
  const rand=random(438);
  const points=Array.from({length:Math.min(w*h/6000,275)},()=>{
    const r=.42+rand()**4*3.1;
    return {x:rand()*w,y:rand()*h,phase:rand()*tau,r};
  });
  const sparks=Array.from({length:55},(_,i)=>{
    const a=tau*i/55, v=.38+rand()*.68;
    return {x:Math.cos(a)*v,y:Math.sin(a)*v,life:.64+.36*rand()};
  });
  function firework(x,y,r,age,color) {
    if(age<0||age>1)return;
    g.save();g.translate(w*x,h*y);
    g.globalCompositeOperation='lighter';
    const size=r*Math.min(w,h);
    const extent=(1-(1-age)**3)*size;
    g.strokeStyle=color;
    glow(g,0,0,Math.max(1,size*.62*(1-age)**5),'#ffb74c94');
    for(const p of sparks) {
      if(age>=p.life) continue;
      const px=extent*p.x,py=extent*p.y+age*age*size*.38;
      g.globalAlpha=1-(age/p.life)**1.4;
      g.lineWidth=Math.max(1.15,size*.014);
      g.beginPath();
      g.moveTo(px,py);g.lineTo(px-p.x*size*.13*(1-age),py-p.y*size*.13*(1-age)-age*size*.06);
      g.stroke();
      glow(g,px,py,size*.045,color+'95');
    }
    g.restore();
  }
  return (t,age)=>{
    g.clearRect(0,0,w,h);
    for(const p of points) {
      const x=(p.x+Math.sin(t+p.phase)*16-(t*p.r*4)%w+w*2)%w;
      const y=(p.y+t*(10+p.r*16))%(h+12)-6;
      const near=p.r>2.85;
      const copy=compact ? y>h*.39&&y<h*.82 : x<w*.43 && y>h*.14&&y<h*.8;
      g.globalAlpha=(copy?.24:.76)*(.83+.17*Math.sin(t*1.5+p.phase));
      if(near) glow(g,x,y,p.r*1.3,'#ffffffad');
      else {
        g.fillStyle='#ecf6ff'; g.beginPath();g.arc(x,y,p.r*.64,0,tau);g.fill();
      }
    }
    g.globalAlpha=1;
    firework(compact?.2:.54,compact?.18:.24,.125,(age-.2)/1.2,'#ffb142');
    firework(compact?.82:.874,compact?.29:.4,.16,(age-.6)/1.24,'#ffc35f');
  };
}

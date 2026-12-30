import { flight } from './flight.js';
import { night, flakes } from './night.js';

const plane=document.querySelector('#plane');
const pause=document.querySelector('#pause');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const compact=matchMedia('(max-aspect-ratio:11/10),(max-width:740px) and (orientation:portrait)');
let stopped=motion.matches, t=0, last=0, raf, rollStart=-10;
let fly, snow, x=0, y=0, dx=0, dy=0;

function layout() {
  night(document.querySelector('#sky'),compact.matches);
  snow=flakes(document.querySelector('#snow'),compact.matches);
  fly?.resize();
  paint();
}

function paint() {
  const u=Math.min(1,(t-rollStart)/1.44);
  const angle=u<1?Math.PI*2*(3-2*u)*u*u:0;
  snow(t,t-rollStart);
  fly?.draw(t,x,y,angle);
}
function frame(ms) {
  raf=requestAnimationFrame(frame);
  if (ms-last<1000/32) return;
  const dt=last?Math.min((ms-last)/1000,.083):0;
  last=ms; t+=dt;
  x+=(dx-x)*dt*5; y+=(dy-y)*dt*5;
  paint();
}
function play() {
  cancelAnimationFrame(raf);
  last=0;
  pause.setAttribute('aria-label',stopped?'Hareketi başlat':'Hareketi durdur');
  pause.title=pause.getAttribute('aria-label');
  pause.querySelector('path').setAttribute('d',stopped?'M5 2 18 10 5 18Z':'M4 3h4v14H4ZM12 3h4v14h-4Z');
  plane.disabled=stopped||!fly;
  if (!stopped&&!document.hidden) raf=requestAnimationFrame(frame);
}
function fallback() {
  fly=null;
  plane.replaceChildren();
  plane.style.backgroundImage='';
  play();
}
layout();
try {
  const canvas=document.createElement('canvas');
  plane.append(canvas);
  fly=flight(canvas);
  paint();
  plane.style.backgroundImage='none';
  canvas.addEventListener('webglcontextlost',fallback,{once:true});
} catch { fallback(); }
window.addEventListener('pointermove',e=>{
  dx=e.clientX/innerWidth*2-1;
  dy=e.clientY/innerHeight*2-1;
},{passive:true});
document.addEventListener('pointerleave',()=>{dx=dy=0});
const line=document.querySelector('p span');
const replies=[line.textContent,'Tono şahane. İzin hâlâ yok.','Kule de güldü. Yine de olmaz.','Üç tono bir iniş izni etmiyor.'];
let turn=0;
plane.onclick=()=>{
  if (t-rollStart<1.85) return;
  rollStart=t;
  turn=(turn+1)%replies.length;
  line.textContent=replies[turn];
};
pause.hidden=false;
pause.onclick=()=>{ stopped=!stopped; play(); };
motion.addEventListener('change',()=>{ stopped=motion.matches; play(); });
document.addEventListener('visibilitychange',play);
new ResizeObserver(layout).observe(document.querySelector('main'));
play();

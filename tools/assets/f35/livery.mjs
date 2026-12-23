// "Ayaz", a fictional display team, in the low-visibility finish of the type: one grey all over, lighter strips of
// absorbent material with sawtooth edges along every opening and leading edge, hexagonal panel frames. No national
// marks. The shared atlas is used by every moving surface.
import { svgPng } from '../lib/airframe.mjs';
import { surfaceMaps } from '../lib/airframe-relief.mjs';
import { bellyUV } from './body.mjs';

const W = 4096, H = 2048;
const boxes = {
  side:[0,0,4096,680], pod:[0,680,2460,520],
  serial:[2460,680,1636,72], badge:[2460,752,700,448], seat:[3160,752,150,150], intake:[3310,752,150,150],
  rescue:[3460,752,330,150], warn:[3160,902,630,64], step:[3160,966,300,60], emblem:[3790,752,306,306], strip:[3160,1026,630,56],
  wing:[0,1200,1240,848], fin:[1240,1200,940,848], stab:[2180,1200,800,600], under:[2980,1200,1116,848],
};
export function coords(name,u,v) {
  const [x,y,w,h] = boxes[name], m = w<700&&h<100||h<160 ? 2 : 6;
  return [(x+m+(w-2*m)*u)/W,(y+m+(h-2*m)*v)/H];
}
// Starboard doors (x, z), hinged on their first edge. trim.mjs cuts them out. The main well lies in the flank: a small
// door beside the leg stays open, the long one in front of it covers the wheel.
export const doorOutlines = {
  nose:[[.3,-5.62],[.3,-4.12],[0,-4.03],[0,-5.75]],
  main:[[1.772,.72],[1.78,1.36],[1.66,1.46],[1.32,1.46],[1.12,1.10],[1.12,.72]],
  wheel:[[1.76,-.92],[1.772,.72],[1.12,.72],[1.12,-.92],[1.22,-1.02],[1.66,-1.02]],
};
// Weapon bay doors inboard of the main wells, with sawtooth ends.
const bay = [[1.05,-2.56],[.97,-2.70],[.89,-2.56],[.81,-2.70],[.73,-2.56],[.65,-2.70],[.57,-2.56],
  [.57,1.24],[.65,1.38],[.73,1.24],[.81,1.38],[.89,1.24],[.97,1.38],[1.05,1.24]];
// A white spot in the gutter between the tiles, for vertex-coloured parts drawn with the skin.
export const plain = [2580/W,1940/H];

const base='#636b78', light='#7a8490', dark='#545c69', glow='#c3cbb0';
// The same drawing serves the paint and, with only its gaps, strips and bolts, the height map.
let relief = false;
const ink = content => relief ? '' : content;
const repeat = (n,f) => Array.from({length:n},(_,i)=>f(i)).join('');
const path = (points,close) => `M${points.map(p=>p.map(v=>v.toFixed(1)).join(' ')).join('L')}${close?'Z':''}`;
/** Panel gap: a thin dark line in a slightly lighter seam. */
const seam = (d,w=1.8) => relief ? `<path d="${d}" fill="none" stroke="#000" stroke-width="${w+1}" opacity=".75"/>`
  : `<path d="${d}" fill="none" stroke="${light}" stroke-width="${w*3.4}" opacity=".5"/><path d="${d}" fill="none" stroke="#393e44" stroke-width="${w}" opacity=".85"/>`;
/** A strip of the lighter coating along a line, with teeth on its edges (tooth 0: straight). */
function tape(points, w, { tooth=0, step=16, close=false, fill=light, both=true, alpha=.92 }={}) {
  const left=[], right=[], list=close?[...points,points[0]]:points;
  for (let i=1;i<list.length;i++) {
    const [ax,ay]=list[i-1], [bx,by]=list[i], l=Math.hypot(bx-ax,by-ay)||1, nx=-(by-ay)/l, ny=(bx-ax)/l;
    const n=tooth?Math.max(2,2*Math.round(l/step)):1;
    for (let k=0;k<=n;k++) {
      const x=ax+(bx-ax)*k/n, y=ay+(by-ay)*k/n, d=w/2+(k%2?tooth:0), e=w/2+(k%2&&both?tooth:0);
      left.push([x+nx*d,y+ny*d]); right.push([x-nx*e,y-ny*e]);
    }
  }
  const d=close ? path(left,true)+path(right.reverse(),true) : path([...left,...right.reverse()],true);
  return relief ? `<path d="${d}" fill-rule="evenodd" fill="#8b8b8b"/>`
    : `<path d="${d}" fill-rule="evenodd" fill="${fill}" fill-opacity="${alpha}" stroke="#4a4f55" stroke-width="1.5" stroke-opacity=".6"/>`;
}
const bolts = (points,step=15) => {
  let out='';
  for (let i=1;i<points.length;i++) {
    const [ax,ay]=points[i-1], [bx,by]=points[i], n=Math.max(1,Math.round(Math.hypot(bx-ax,by-ay)/step));
    for (let k=0;k<n;k++) { const x=(ax+(bx-ax)*k/n).toFixed(1), y=(ay+(by-ay)*k/n).toFixed(1); out+=`<circle cx="${x}" cy="${y}" r="1.9" fill="${relief?'#222':'#4a5056'}"/>`; }
  }
  return out;
};
const hexagon = (x,y,w,h,cut=.24) => [[x+w*cut,y],[x+w*(1-cut),y],[x+w,y+h/2],[x+w*(1-cut),y+h],[x+w*cut,y+h],[x,y+h/2]];
/** Access panel in a lighter hexagonal frame. */
const hatch = (x,y,w,h,cut) => { const p=hexagon(x,y,w,h,cut), q=hexagon(x+9,y+7,w-18,h-14,cut); return tape(p,11,{close:true})+seam(path(q,true),1.5)+bolts([...hexagon(x+17,y+14,w-34,h-28,cut),hexagon(x+17,y+14,w-34,h-28,cut)[0]],17); };
/** Long panel whose fore and aft ends are cut as a V. */
const bayDoor = (x,y,w,h,v=22) => seam(path([[x+v,y],[x+w-v,y],[x+w,y+h/2],[x+w-v,y+h],[x+v,y+h],[x,y+h/2]],true))+bolts([[x+v,y+9],[x+w-v,y+9]],19)+bolts([[x+v,y+h-9],[x+w-v,y+h-9]],19);
const patch = (x,y,w,h,fill=dark,o=.85) => ink(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" opacity="${o}"/>`);
/** Formation light: a pale strip in a darker frame. */
const strip = (x,y,w,h) => relief ? '' : `<rect x="${x-4}" y="${y-4}" width="${w+8}" height="${h+8}" rx="3" fill="#53585e"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${glow}"/>`;
const vent = (x,y,n) => ink(repeat(n,i=>`<path d="M${x+i*9} ${y}l5 24" stroke="#3f444a" stroke-width="4"/>`));
const text = (x,y,size,s,fill='#3a3f45',more='') => ink(`<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-weight="bold" font-size="${size}" fill="${fill}" ${more}>${s}</text>`);

// Lines along the belly (x, z). Both sides share the pixels.
const along = (points, close=true) => {
  const list = points.flatMap(([x,z],i)=>{
    if (!close && i===points.length-1) return [bellyUV(x,z)];
    const [X,Z]=points[(i+1)%points.length], n=Math.ceil(Math.hypot(X-x,Z-z)/.1);
    return Array.from({length:n},(_,k)=>bellyUV(x+(X-x)*k/n,z+(Z-z)*k/n));
  });
  return list.map(([u,v])=>[u*W,v*H]);
};
const [A,B,C,D] = doorOutlines.nose;
const bellyGaps = () => [[doorOutlines.main,true,9],[doorOutlines.wheel,true,9],[bay,true,9],[[D,A,B,C],false,11]].map(([o,close,w])=>{
  const p=along(o,close);
  return tape(p,w,{close})+seam(path(p,close),2.2);
}).join('')+seam(path(along([[.73,-2.56],[.73,1.24]],false)),2);

// Fore-aft position in the fuselage tile and in the intake tile.
const sx = z => 6+4084*(z+8.14)/14.65, px = z => 6+2448*(z+3.8)/10.55;
const sy = v => 6+668*v, py = v => 6+508*v;                  // (.48: the crease of the nose; .32: the crease of the intake)

function side() {
  const c=sy(.48), spine=[-2.3,4.7].map(sx), rib=i=>spine[0]+(spine[1]-spine[0])*i/11;
  return `${ink(`<rect width="${sx(-6.71)}" height="680" fill="#69717e"/>`)}
    ${tape([[sx(-6.71),0],[sx(-6.71),680]],22,{tooth:7,step:20})}${seam(`M${sx(-6.71)} 0V680`,2.4)}
    ${tape([[sx(-6.7),c+3],[sx(-3.35),c+3]],24,{tooth:9,step:26,both:false})}${tape([[sx(-3.35),c],[sx(5.4),c]],14)}
    ${tape([[sx(-6.62),sy(.30)],[sx(-6.0),sy(.12)],[sx(-5.7),sy(.17)]],13)}${seam(path([[sx(-6.62),sy(.3)],[sx(-6.2),sy(.42)],[sx(-5.3),sy(.42)],[sx(-5.0),sy(.3)],[sx(-4.2),sy(.3)],[sx(-3.95),sy(.42)]]))}
    ${tape([[sx(-2.62),sy(.46)],[sx(-2.5),sy(.02)]],15,{tooth:8,step:24})}
    ${patch(rib(0),0,rib(11)-rib(0),sy(.115),'#5c6471',.8)}
    ${tape([[rib(0),sy(.118)],[rib(11),sy(.118)]],15,{tooth:8,step:30})}${tape([[rib(0),4],[rib(11),4]],16)}
    ${repeat(12,i=>tape([[rib(i),4],[rib(i),sy(.118)]],10)+(i%3===1?patch(rib(i)+26,24,rib(1)-rib(0)-52,36,'#4d5258',.9)+seam(`M${rib(i)+26} 24h${rib(1)-rib(0)-52}v36h${-(rib(1)-rib(0)-52)}Z`,1.5):bolts([[rib(i)+18,20],[rib(i+1)-18,20]],22)))}
    ${seam(path([[sx(-1.28),0],[sx(-1.34),30],[sx(-1.2),44],[sx(-.66),44],[sx(-.52),30],[sx(-.58),0]]),2)}
    ${ink(`<path d="M${sx(-2.2)} 3H${sx(-1.35)}M${sx(-1.36)} 40H${sx(-1.9)}" stroke="#c9ccca" stroke-width="5"/>`)}
    ${seam(path([[spine[0]+30,sy(.13)],[spine[0]+90,sy(.24)],[sx(-.6),sy(.24)],[sx(-.4),sy(.33)],[sx(1.7),sy(.33)],[sx(1.9),sy(.24)],[sx(4.6),sy(.24)]]))}
    ${hatch(sx(-1.9),sy(.27),150,62)}${hatch(sx(.35),sy(.16),190,58,.16)}${hatch(sx(2.5),sy(.15),170,54,.16)}${vent(sx(1.35),sy(.17),9)}${vent(sx(3.6),sy(.17),7)}
    ${tape([[sx(4.75),0],[sx(4.75),680]],18,{tooth:8,step:22})}${ink(`<rect x="${sx(4.8)}" width="500" height="680" fill="#585e66" opacity=".8"/>`)}
    ${tape(hexagon(sx(-6.16),sy(.6),118,150,.2),8,{close:true})}
    ${hatch(sx(-5.72),sy(.53),190,104)}${seam(path([[sx(-6.6),sy(.8)],[sx(-6.3),sy(.86)],[sx(-4.6),sy(.86)],[sx(-4.3),sy(.76)],[sx(-3.4),sy(.76)]]))}
    ${bayDoor(sx(-5.0),sy(.68),330,58)}${hatch(sx(-3.75),sy(.53),120,92)}${seam(path([[sx(-4.95),c],[sx(-4.95),sy(.6)],[sx(-4.75),sy(.66)],[sx(-3.9),sy(.66)]]))}
    ${ink(`<path d="M${sx(2.4)} ${sy(.62)}H4096V680H${sx(2.4)}Z" fill="#565c64" opacity=".7"/>`)}
    ${tape([[sx(2.4),sy(.6)],[sx(2.4),680]],14,{tooth:8,step:22})}${repeat(4,i=>seam(`M${sx(2.9+i*.55)} ${sy(.62)}V680`,1.6))}`;
}

function pod() {
  const crease=py(.32), low=py(.57), corner=py(.72);
  // The strip behind the lip follows the sweep of the mouth.
  const lip=[[.02,.43],[.32,.03],[.57,.45],[.72,.85],[.98,.9]].map(([v,z])=>[px(-3.8+z*.98)+15,py(v)]);
  return `${tape(lip,30,{tooth:10,step:26})}
    ${tape([[px(-3.7),crease],[px(6.7),crease]],15,{tooth:6,step:24})}
    ${tape([[px(-2.2),py(.0)],[px(-2.0),py(.15)],[px(-1.85),crease]],13,{tooth:7,step:22})}
    ${seam(path([[px(-1.9),py(.16)],[px(.4),py(.16)],[px(.7),py(.24)],[px(2.9),py(.24)],[px(3.2),py(.16)],[px(6.6),py(.16)]]))}
    ${hatch(px(-1.4),py(.03),170,54,.18)}${hatch(px(.9),py(.05),210,56,.16)}${hatch(px(3.4),py(.2),150,50,.18)}
    ${strip(px(-2.75),crease+36,96,15)}${strip(px(-2.27),crease+36,84,15)}
    ${hatch(px(-2.42),py(.48),112,92,.26)}
    ${seam(path([[px(-1.75),crease+12],[px(-1.6),py(.4)],[px(1.75),py(.4)],[px(1.9),py(.42)],[px(3.4),py(.42)],[px(3.6),py(.5)],[px(5.8),py(.5)]]))}
    ${seam(path([[px(-1.6),py(.44)],[px(-1.7),low],[px(-1.55),corner]]))}${bayDoor(px(2.05),py(.46),260,46)}
    ${tape([[px(3.55),py(.33)],[px(3.55),py(.98)]],13,{tooth:7,step:22})}
    ${ink(`<path d="M${px(3.6)} ${py(.62)}H2460V520H${px(3.6)}Z" fill="#5a6068" opacity=".6"/>`)}
    ${seam(path([[px(3.6),py(.78)],[px(5.9),py(.78)]]))}${hatch(px(2.0),py(.8),150,56,.18)}
    ${bolts([[px(-1.5),crease+16],[px(3.4),crease+16]],24)}`;
}

function wing(top) {
  const [w,h]=top?[1240,848]:[1116,848], x=u=>6+(w-12)*u, y=v=>6+(h-12)*v, hinge=y(.143), rear=y(.745), end=x(.775);
  const pylon=(u)=>seam(path([[x(u)-10,y(.24)],[x(u)+10,y(.24)],[x(u)+13,y(.5)],[x(u)-13,y(.5)]],true))+bolts([[x(u),y(.26)],[x(u),y(.48)]],20);
  return `${tape([[0,y(.028)],[w,y(.045)]],y(.075),{tooth:9,step:26,both:false})}${seam(`M0 ${hinge}H${w}`,2.6)}${tape([[0,hinge+13],[w,hinge+15]],13)}
    ${tape([[0,rear-14],[end,rear-14]],14,{tooth:7,step:24})}${seam(`M0 ${rear}H${end}V${h}`,2.6)}${tape([[0,y(.965)],[w,y(.955)]],y(.05),{tooth:8,step:24,both:false})}
    ${tape([[x(.965),0],[x(.965),h]],x(.05),{tooth:10,step:30,both:false})}${tape([[end+14,rear-30],[end+14,h]],12)}
    ${seam(path([[x(.24),hinge],[x(.24),y(.34)],[x(.28),y(.42)],[x(.28),rear]]))}${seam(path([[x(.54),hinge],[x(.54),y(.5)],[x(.58),y(.58)],[x(.58),rear]]))}${seam(path([[0,y(.4)],[x(.24),y(.36)]]))}${seam(path([[x(.28),y(.55)],[x(.54),y(.5)],[x(.8),y(.52)],[x(.94),y(.46)]]))}
    ${hatch(x(.08),y(.47),140,76)}${hatch(x(.37),y(.26),130,70)}${hatch(x(.66),y(.6),130,66)}
    ${top?`${text(x(.05),rear-34,20,'NO STEP')}${text(x(.44),rear-34,20,'NO STEP')}${text(x(.83),rear+44,18,'NO STEP')}${strip(x(.945),y(.36),14,150)}${vent(x(.12),y(.3),8)}`
      :`${pylon(.3)}${pylon(.62)}${repeat(3,i=>patch(x(.12+i*.26)-14,rear-60,28,110,'#6b7076',.9)+seam(path([[x(.12+i*.26)-14,rear-60],[x(.12+i*.26)+14,rear-60],[x(.12+i*.26)+9,rear+52],[x(.12+i*.26)-9,rear+52]],true),1.6))}`}`;
}

const art = () => ({
  side:side(), pod:pod(), wing:wing(true), under:wing(false),
  // Chord to the right, tip at the top.
  fin:`${tape([[26,0],[26,848]],50,{tooth:9,step:28,both:false,fill:'#696e74'})}${tape([[912,0],[912,848]],44,{tooth:8,step:28,both:false})}
    ${ink('<rect width="940" height="58" fill="#7490a0"/><rect y="58" width="940" height="7" fill="#b9c3c7"/>')}${tape([[0,86],[940,86]],20,{tooth:8,step:26})}
    ${seam('M675 92V848',2.6)}${tape([[655,92],[655,848]],15)}${tape([[0,826],[940,826]],34,{tooth:9,step:28,both:false})}
    ${strip(96,250,15,330)}${seam('M150 92V240L210 300V560L150 620V806M210 430H560L620 480H655M300 92V210H655M690 420H890')}
    ${hatch(330,250,150,86)}${hatch(420,640,140,84)}${bolts([[60,110],[60,800]],26)}${bolts([[700,110],[700,800]],30)}`,
  stab:`${tape([[0,20],[800,20]],40,{tooth:9,step:26,both:false})}${tape([[0,576],[800,576]],44,{tooth:8,step:26,both:false})}${tape([[776,0],[776,600]],42,{tooth:8,step:28,both:false})}
    ${seam('M0 246H120L170 200H470L540 260H752M170 200V52M470 200V552M120 246V552')}${hatch(220,300,150,86)}${bolts([[20,62],[740,62]],26)}${bolts([[20,535],[740,535]],26)}${text(500,420,20,'NO STEP')}`,
  serial:text(30,54,50,'GÖKYÜZÜ','#4b5157','letter-spacing="9"')+text(400,54,50,'AYAZ 035','#4b5157','letter-spacing="9"'),
  badge:`${ink(`<g transform="translate(150 224)">${star(118,'#aebfc8')}</g>`)}${text(300,214,196,'GK','#a3a9ad','letter-spacing="8"')}${text(306,330,84,'AYAZ','#a3a9ad','letter-spacing="10"')}${text(306,420,74,'035','#a3a9ad','letter-spacing="12"')}`,
  seat:warning('#b23a34','EJECTION','SEAT'), intake:warning('#b23a34','JET','INTAKE'),
  rescue:ink(`<path d="M12 62H210V30L318 76L210 122V90H12Z" fill="#c9a640" stroke="#3a3f45" stroke-width="4"/>`)+text(24,86,30,'RESCUE','#23272c','letter-spacing="3"'),
  warn:text(6,26,19,'WARNING  DO NOT CUT CANOPY WITHIN 3 INCHES','#34393f')+text(6,52,19,'OF CANOPY FRAME  KANOPİ ÇERÇEVESİNİ KESMEYİN','#34393f'),
  step:text(8,42,36,'NO STEP','#3a3f45','letter-spacing="3"'),
  emblem:ink(`<g transform="translate(153 153)"><circle r="138" fill="#5e6469"/><circle r="126" fill="none" stroke="#aebfc8" stroke-width="6"/>${star(92,'#c9d8df')}</g>`),
  strip:strip(8,12,614,32),
});
/** Ice star of the team. */
function star(r, fill) {
  return repeat(6,i=>`<g transform="rotate(${i*60})"><path d="M-5 0L-7 ${-r*.78}L0 ${-r}L7 ${-r*.78}L5 0Z" fill="${fill}"/>
    <path d="M0 ${-r*.42}L${r*.26} ${-r*.66}M0 ${-r*.42}L${-r*.26} ${-r*.66}M0 ${-r*.66}L${r*.17} ${-r*.82}M0 ${-r*.66}L${-r*.17} ${-r*.82}" stroke="${fill}" stroke-width="${r*.07}" fill="none"/></g>`)+`<circle r="${r*.17}" fill="${fill}"/>`;
}
function warning(color, a, b) {
  return ink(`<path d="M8 10H142L75 138Z" fill="#dadcd9" stroke="${color}" stroke-width="9" stroke-linejoin="round"/>`)+text(75,44,17,'DANGER',color,'text-anchor="middle"')+text(75,65,a.length>5?15:17,a,color,'text-anchor="middle"')+text(75,85,15,b,color,'text-anchor="middle"');
}

function sheet() {
  const tiles = art();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="${relief?'#808080':base}"/>
    ${Object.entries(boxes).map(([key,[x,y,w,h]])=>`<svg x="${x}" y="${y}" width="${w}" height="${h}" overflow="hidden">${tiles[key]}</svg>`).join('')}
    ${bellyGaps()}<rect x="2550" y="1910" width="60" height="60" fill="${relief?'#808080':'#f4f5f0'}"/></svg>`;
}

export const airshowFinish = () => svgPng(sheet());

export async function airshowSurface(rough, metal) {
  relief = true;
  try { return await surfaceMaps(sheet(),{width:4096,height:2048,depth:1.1,wave:.42,rough,metal}); }
  finally { relief = false; }
}

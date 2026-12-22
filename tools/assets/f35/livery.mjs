// "Ayaz", a fictional display-team livery. All badges, markings and surface
// decoration are drawn here. The shared atlas is used by every moving surface.
import { svgPng } from '../lib/airframe.mjs';
import { surfaceMaps } from '../lib/airframe-relief.mjs';
import { bellyUV } from './body.mjs';

const boxes = {
  side:[0,0,2048,580], pod:[0,580,1230,428], wing:[0,1008,1230,1040],
  fin:[1230,580,818,646], stab:[1230,1226,818,440], badge:[1230,1666,818,330],
  serial:[1230,1996,818,52],
};
export function coords(name,u,v) {
  const [x,y,w,h] = boxes[name];
  return [(x+7+(w-14)*u)/2048,(y+7+(h-14)*v)/2048];
}
// Starboard wheel well doors (x, z), hinged on their first edge. trim.mjs cuts them out.
export const doorOutlines = {
  nose:[[.23,-5.64],[.23,-4.10],[0,-4.02],[0,-5.74]],
  main:[[1.60,.06],[1.60,1.46],[1.32,1.56],[1.01,1.49],[1.01,.03],[1.32,-.08]],
};
// Weapon bay doors between the intakes and the main wells, with sawtooth ends.
const bay = [[1.40,-2.52],[1.31,-2.66],[1.22,-2.52],[1.13,-2.66],[1.04,-2.52],[.95,-2.66],[.86,-2.52],[.77,-2.66],[.66,-2.52],
  [.62,-.62],[.72,-.44],[.83,-.62],[.94,-.44],[1.05,-.62],[1.16,-.44],[1.28,-.62],[1.42,-.44],[1.50,-.62]];
// The same drawing serves the paint and, with only its gaps, plates and bolts, the height map.
let relief = false;
const ink = content => relief ? '' : content;
// Lines along the belly (x, z). Both sides share the pixels.
const along = (points, close=true) => {
  const list = points.flatMap(([x,z],i)=>{
    if (!close && i===points.length-1) return [];
    const [X,Z]=points[(i+1)%points.length], n=Math.ceil(Math.hypot(X-x,Z-z)/.2);
    return Array.from({length:n},(_,k)=>bellyUV(x+(X-x)*k/n,z+(Z-z)*k/n).map(t=>(t*2048).toFixed(1)).join(' '));
  });
  return `M${list.join('L')}${close?'Z':''}`;
};
const gap = d => relief ? `<path d="${d}" fill="none" stroke="#000" stroke-width="3" opacity=".9"/>`
  : `<path d="${d}" fill="none" stroke="#8b929c" stroke-width="3.4" opacity=".6"/>
    <path d="${d}" fill="none" stroke="#2f3843" stroke-width="1.7" opacity=".95"/>`;
const bellyGaps = () => [...Object.values(doorOutlines),bay].map(o=>gap(along(o))).join('')
  + gap(along([[1.04,-2.52],[1.07,-.62],[1.07,-.6]],false));
// A white spot in the gutter between the tiles, for vertex-coloured parts drawn with the skin.
export const plain = [1230/2048,1226/2048];
const repeat = (n,f) => Array.from({length:n},(_,i)=>f(i)).join('');
const seam = (d,w=3) => relief ? `<path d="${d}" fill="none" stroke="#000" stroke-width="${w}" opacity=".85"/>` : `<path d="${d}" fill="none" stroke="#89909b" stroke-width="${w+4}" opacity=".52"/>
  <path d="${d}" fill="none" stroke="#414a55" stroke-width="${w*.63}" opacity=".87"/>`;
const fasteners = (x,y,n,step=13) => repeat(n,i=>relief ? `<circle cx="${x+i*step}" cy="${y}" r="1.7" fill="#222"/>` : `<circle cx="${x+i*step}" cy="${y}" r="1.6" fill="#b5bac4"/>
  <circle cx="${x+i*step}" cy="${y+.7}" r="1.1" fill="#303746"/>`);
const hatch = (x,y,w,h) => relief ? `<g transform="translate(${x} ${y})">
  <rect width="${w}" height="${h}" rx="5" fill="#6e6e6e" stroke="#000" stroke-width="3" stroke-opacity=".85"/>
  ${fasteners(10,10,Math.floor((w-10)/15),15)}${fasteners(10,h-10,Math.floor((w-10)/15),15)}</g>` : `<g transform="translate(${x} ${y})">
  <rect width="${w}" height="${h}" rx="5" fill="#5e6571" stroke="#454f5c" stroke-width="2"/>
  <rect x="4" y="4" width="${w-8}" height="${h-8}" rx="4" stroke="#87909a" stroke-width="1.7" fill="none"/>
  ${fasteners(10,10,Math.floor((w-10)/15),15)}${fasteners(10,h-10,Math.floor((w-10)/15),15)}</g>`;
const stripes = (x,y,n) => ink(`<g transform="translate(${x} ${y}) skewX(-16)">${repeat(n,i=>
  `<path fill="#3e4854" d="M${i*5} 0h2v18h-2z"/>`)}</g>`);
const chevron = (x,y,size) => ink(`<g fill="#c5cad0" transform="translate(${x} ${y}) scale(${size/100})" opacity=".75">
  <path d="M-50 34L0-43L50 34L0 5Z"/><path d="M-37 48L0 20L37 48L0 36Z"/></g>`);
const flag = `<rect width="165" height="110" rx="2" fill="#a52b35"/><circle cx="66" cy="55" r="28" fill="#f3ece3"/>
  <circle cx="73" cy="55" r="23" fill="#a52b35"/><path d="M106 40L109 51L121 51L112 58L115 69L106 62L97 69L100 58L91 51L103 51Z" fill="#f3ece3"/>`;
// (The seams on the belly end at the door lines of bellyGaps().)
const patches = () => ({
  side:`${ink(`<rect width="208" height="580" fill="#787f88"/>
    <path d="M212 0H1842L1796 72H1617L1581 104H983L944 83H670L616 112H212Z" fill="#757a83"/>
    <path d="M205 289H1810V580H205Z" fill="#525b66"/>
    <path d="M204 273H1848" stroke="#a5a9a9" stroke-width="6"/>`)}
    ${seam('M215 0L215 231L243 272L209 313V580M778 0V70L842 119H999L1072 171H1611L1691 256H1853')}
    ${seam('M381 492L381 350L417 327L488 365V450L439 492ZM520 558V430L562 406L662 469L690 451L759 495L835 495L956 420H1234L1314 462L1367 436L1533 551')}
    ${seam('M303 192L380 161H551L610 212H718M271 575V481L313 459L313 393L269 375V310')}
    ${hatch(560,305,71,81)}${hatch(875,22,170,68)}${hatch(1594,464,110,64)}
    ${stripes(812,22,9)}${stripes(1670,59,23)}${fasteners(240,283,79,18)}
    ${chevron(494,231,39)}${chevron(345,337,27)}
    ${ink(`<path d="M388 259H450M1353 30H1483" stroke="#b7c5a2" stroke-width="6"/>
    ${repeat(3,i=>`<path d="M684 ${309+5*i}H722" stroke="#aab1bb" stroke-width="2"/>`)}`)}`,
  pod:`${ink(`<rect width="1230" height="187" fill="#737a85"/><path d="M0 200H1230" stroke="#adb0b4" stroke-width="8"/>`)}
    ${seam('M11 0L104 40V152L144 177L169 154H329L352 170H484L509 150H905L957 174H1230M56 186L116 150M540 183L493 218H355L303 267V312')}
    ${seam('M804 0V102L879 144H1056L1119 106H1230M0 343L112 341L138 335M396 395L416 389H790L923 325L1013 370H1230')}
    ${hatch(157,241,75,60)}${hatch(1050,238,68,69)}${fasteners(35,161,22)}
    ${chevron(96,261,42)}${chevron(1136,261,42)}
    ${ink('<path d="M70 219H155M1075 219H1160" stroke="#97ac93" stroke-width="5"/>')}`,
  wing:`${ink(`<rect width="1230" height="1040" fill="#686f79"/>
    <path d="M0 0H1230V64L0 27Z M0 1040V1005L1230 958V1040Z" fill="#9599a2"/>
    <path d="M0 132L1240 151V76L0 28Z" fill="#777f88"/>`)}
    ${seam('M0 153H1230M0 774H1230M690 774V1050',4)}
    ${seam('M0 318L263 355H520L595 318H785L880 347H1210M0 615H188L232 577H527L564 611H995L1073 541H1229')}
    ${seam('M1187 61V943M210 152V318M141 774L208 695H498L564 771M850 663H980L1046 575')}
    ${hatch(104,406,82,111)}${hatch(721,397,88,118)}${hatch(883,653,100,75)}
    ${fasteners(12,173,69,17)}${fasteners(40,761,61,18)}
    ${stripes(287,559,14)}${chevron(989,404,141)}
    ${ink('<path d="M1161 207V361M1161 688V525" stroke="#bec7a7" stroke-width="10"/>')}`,
  fin:`${ink(`<rect width="818" height="646" fill="#5e6571"/>
    <path d="M0 0H818V63H0Z" fill="#292f3c"/><path d="M0 62H818" stroke="#bb4449" stroke-width="13"/>
    <path d="M0 0H29V646H0ZM787 0H818V646H787Z" fill="#a1a5aa"/>`)}
    ${seam('M589 0V646M35 563L144 501H440L514 562H589M34 147H150L198 90H572M593 148H818M589 463H818')}
    ${hatch(480,381,72,78)}${fasteners(84,580,37)}${stripes(103,311,11)}`,
  stab:`${ink(`<rect width="818" height="440" fill="#626874"/><path d="M0 11H813V429H0" stroke="#9b9fa7" stroke-width="18" fill="none"/>`)}
    ${seam('M0 94H780M15 314H782M126 99L189 154H401L468 100M0 267H150L189 232H361L413 275H591L654 212H796')}
    ${hatch(78,130,64,72)}${fasteners(97,334,44)}`,
  serial:ink(`<rect width="818" height="52" fill="#525b66"/>
    <text x="49" y="41" fill="#c7ccd0" font-family="Arial,sans-serif" font-weight="bold" font-size="40" letter-spacing="7">GÖKYÜZÜ  /  AYAZ  035</text>
    <path d="M677 33h108" stroke="#ddd4aa" stroke-width="8"/>`),
  badge:ink(`<rect width="818" height="330" fill="#5e6571"/>
    <g transform="translate(99 63) scale(1.15)">${flag}</g>
    <g fill="#c7cbd2" font-family="Arial, sans-serif" font-weight="bold">
      <text x="332" y="204" font-size="186" letter-spacing="7">GK</text>
      <text x="103" y="309" font-size="76" letter-spacing="12">AYAZ</text>
      <text x="383" y="309" font-size="76" letter-spacing="12">035</text></g>`),
});

function sheet() {
  const art = patches();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048">
    <defs><linearGradient id="shade" x2="0" y2="1"><stop offset="0" stop-color="#757b87"/>
      <stop offset=".51" stop-color="#656d77"/><stop offset="1" stop-color="#515966"/></linearGradient></defs>
    ${relief?'<rect width="2048" height="2048" fill="#808080"/>':''}
    ${Object.entries(boxes).map(([key,[x,y,w,h]])=>`<svg x="${x}" y="${y}" width="${w}" height="${h}" overflow="hidden">
      ${ink('<rect width="100%" height="100%" fill="url(#shade)"/>')}${art[key]}</svg>`).join('')}${bellyGaps()}<rect x="1224" y="1220" width="12" height="12" fill="${relief?'#808080':'#f4f5f0'}"/></svg>`;
}

export const airshowFinish = () => svgPng(sheet());

export async function airshowSurface(rough, metal) {
  relief = true;
  try { return await surfaceMaps(sheet(),{width:2048,height:2048,depth:1.2,rough,metal}); }
  finally { relief = false; }
}

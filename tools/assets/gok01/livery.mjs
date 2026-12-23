// GÖK-01. Both vector sheets and the lettering are drawn here, with no font or file dependency.
import sharp from 'sharp';

const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const rule = (d, stroke, width, alpha = 1) =>
  `<path fill="none" d="${d}" stroke="${stroke}" stroke-width="${width}" opacity="${alpha}"/>`;
const panel = (x, y, w, h, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="#254754" stroke-opacity=".52" stroke-width="1.3"/>`;
const rib = d => rule(d, '#244250', .91, .337) + rule(d, '#fff', .44, .18);
const glyphs = {
  G: 'M13 4Q12 1 8 1H6Q1 1 1 6V12Q1 17 6 17H8Q13 17 13 12V10H8',
  Ö: 'M6 1H8Q13 1 13 6V12Q13 17 8 17H6Q1 17 1 12V6Q1 1 6 1ZM4.3 -3H4.7M9.3 -3H9.7',
  K: 'M1 1V17M13 1L1 12M6 8L13 17',
  Y: 'M1 1L7 10L13 1M7 10V17',
  Ü: 'M1 1V12Q1 17 6 17H8Q13 17 13 12V1M4.3 -3H4.7M9.3 -3H9.7',
  Z: 'M1 1H13L1 17H13',
  '-': 'M2 9H12',
  0: 'M6 1H8Q13 1 13 6V12Q13 17 8 17H6Q1 17 1 12V6Q1 1 6 1Z',
  1: 'M3 5L9 1V17',
};

function word(text, x, y, width, fill, side) {
  const s = width / (text.length * 20 - 6);
  return `<g transform="translate(${x} ${y}) scale(${-side*s} ${s}) translate(${3-10*text.length} -9)"
      stroke="${fill}" stroke-width="3.32" stroke-linejoin="round" stroke-linecap="round" fill="none">
      ${[...text].map((c, i) => `<path transform="translate(${20*i} 0)" d="${glyphs[c]}"/>`).join('')}</g>`;
}

// A white swift above the rising sun. Symmetric so the emblem also reads on the opposite side.
function swift(x, y, scale) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <circle cy="-18" r="27" fill="#ff962c"/>
    <path d="M-77 -18Q-43 -20 0 0Q43 -20 77 -18Q38 -8 0 21Q-38 -8 -77 -18Z" fill="#fff"/>
    <path d="M-62 3Q-28 10 0 29Q28 10 62 3Q27 15 0 44Q-27 15 -62 3Z" fill="#2de2d0"/>
  </g>`;
}

function door(x, y, w, h) {
  return `<g transform="translate(${x} ${y})">
      <rect width="${w}" height="${h}" fill="none" rx="9" stroke="#486572" stroke-width="2.1"/>
      <rect x="3" y="3" width="${w-6}" height="${h-6}" fill="none" rx="7" stroke="#f6fafc" stroke-width="1.2"/>
      <rect x="10" y="${h*.63}" width="17" height="4" rx="2" fill="#687e8b"/>
      <path d="M9 10H29" stroke="#e4622c" stroke-width="3"/>
      ${repeat(3,i=>`<rect x="${w-4}" y="${15+i*(h-32)*.5}" width="6" height="6" rx="1" fill="#8598a1"/>`)}
      ${port(w*.5, h*.37)}</g>`;
}

const port = (x, y) => `<g transform="translate(${x} ${y})">
    <rect x="-8" y="-12.5" width="16" height="25" rx="7.5" fill="#cbd6dc" stroke="#f4f9ff" stroke-width="2"/>
    <rect x="-6.6" y="-10.5" width="13.2" height="21" rx="6.5" fill="url(#port)"/>
    <path d="M-4 -6Q-1 -10 3 -7" fill="none" stroke="#c7edff" stroke-width="1.5"/></g>`;
const portRows = [[418,237,9],[795,237,4],[1216,208,5]];
const windows = f => portRows.map(([x,y,n])=>repeat(n,i=>f(x+i*35,y,i))).join('');
const cabin = (x,y,i) => (i%3===2 || i===1) ? '' :
  `<ellipse cx="${x}" cy="${y}" rx="14" ry="19" fill="url(#halo)"/>
    <rect x="${x-4.4}" y="${y-7.4}" width="8.8" height="14.8" rx="4.3" fill="#efd090"/>`;
const stripes = '<path fill="#ff9128" d="M1861 513Q1828 448 1726 390H1760Q1862 448 1895 513ZM1738 513Q1705 448 1603 390H1637Q1739 448 1772 513Z"/>';

// On the port half of the unwrap, image Y runs from the crown down to the keel.
// Separate copies of the graphics keep both sides readable.
function sideArt(s, detail, lit) {
  const service = `M-10 321C365 337 631 348 1055 318S1691 263 2058 31`;
  const lower = `M-10 353C492 392 937 385 1365 325S1842 205 2058 123`;
  const patch = `M-10 291C313 300 696 316 991 299S1772 228 2058 -5`;
  let art = `<rect width="2048" height="512" fill="url(#pearl)"/>
      <path d="${service}V520H-10Z" fill="url(#azure)"/>
      <path d="${lower}V520H-10Z" fill="url(#petrol)"/>
      ${rule(service, '#ff841d', 12)}
      ${rule(service, '#ffd382', 2, .96)}
      ${rule(lower, '#7cf4dc', 3)}
      ${rule(patch, '#0b6480', 2.7)}
      ${word('GÖKYÜZÜ',672,168,419,'#003b52',s)}
      ${word('GÖK-01',1650,317,236,'#e8fbff',s)}
      ${word('01',212,251,49,'#103149',s)}
      ${swift(1935,366,1.06)}
      ${door(301,169,51,132)}
      ${door(1426,155,46,124)}
      ${windows(port)}`;
  if (detail) {
    art += `<g>${repeat(54,i=>rib(`M${34+i*37} 0V512`))}
      ${repeat(11,i=>rib(`M0 ${32+i*45}H2048`))}
      ${repeat(21,i=>rule(`M${102+i*92} 0V512`,'#436273',1.2,.46))}
      ${repeat(19,i=>rule(`M0 ${8+i*27}H2048`,'#fff',.53,.18))}
      ${rule('M107 0V512','#243b50',3.1,.74)}
      ${panel(969,142,174,146,10)}${panel(976,149,160,132,7)}
      ${repeat(4,i=>`<rect x="${989+41*i}" y="140" width="14" height="4" fill="#284758"/>`)}
      ${panel(989,209,36,15,3)}${panel(1082,209,36,15,3)}
      ${repeat(4,i=>panel(390+i*82,401,72,37,4))}
      ${panel(446,76,152,19,3)}${panel(1614,91,56,28,4)}
      ${panel(718,453,411,48,7)}${panel(208,468,175,34,5)}
      ${repeat(2,j=>repeat(16,i=>rule(`M${502+i*6+j*816} 386l-4 11`,'#a4cfd5',2.95,.59)))}
      ${repeat(9,i=>rule(`M${913+i*7} 177l-4 22`,'#2f5863',3.5,.8))}
      <path fill="none" stroke="#d7f4fa" stroke-width="1.5" stroke-dasharray="7 6" d="M1320 355L1320 446H1628"/>
      ${word('GÖK-01',1369,130,72,'#234756',s)}
      ${repeat(8,i=>rule(`M${1650+i*8} 380l-7 34`,'#96c6d1',3.7,.78))}
      <path d="M1247 105h11m4 0h7m4 0h6" stroke="#e95f1d" stroke-width="5"/>
      <path fill="#90a1ad" d="M268 68h49l8 6h-63zM552 92h100v5H552z"/>
    </g>`;
  }
  if (lit) art += `<rect width="2048" height="512" fill="url(#shade)"/>${windows(cabin)}`;
  if (!detail) art += stripes;
  return `<g transform="translate(0 512) scale(1 ${s})"><g clip-path="url(#half)">${art}</g></g>`;
}

const liner = (detail,lit=false) => `<defs>
  <clipPath id="half"><rect width="2048" height="512"/></clipPath>
  <linearGradient id="pearl" x2="0" y2="1">
    <stop stop-color="#f8fcff"/><stop offset="0.55" stop-color="#e8f2f5"/><stop offset="1" stop-color="#90b8ca"/></linearGradient>
  <linearGradient id="azure" x2="0" y2="1"><stop stop-color="#12c2be"/><stop offset=".77" stop-color="#009696"/></linearGradient>
  <linearGradient id="petrol" x2="0" y2="1"><stop stop-color="#187595"/><stop offset=".7" stop-color="#074367"/><stop offset="1" stop-color="#073249"/></linearGradient>
  <linearGradient id="port" x2="0" y2="1"><stop stop-color="#6f9ab4"/><stop offset=".6" stop-color="#102d48"/><stop offset="1" stop-color="#101f31"/></linearGradient>
  <linearGradient id="shade" x2="0" y2="1">
    <stop stop-opacity=".65"/><stop offset=".55" stop-opacity=".764"/><stop offset="1" stop-opacity=".6"/></linearGradient>
  <radialGradient id="halo"><stop stop-color="#ffcf81" stop-opacity=".72"/><stop offset="1" stop-color="#e5ac71" stop-opacity="0"/></radialGradient>
</defs>${sideArt(-1,detail,lit)}${sideArt(1,detail,lit)}`;

// Wing skins, engine sleeves and fin share a single material. UVs leave gutters
// between islands, including on the 256 px distance map.
function panels(detail,lit=false) {
  let wing = `<rect width="1024" height="495" fill="#e4ecf1"/>
      <path d="M0 0H1024V48H0Z" fill="#9fb3bf"/>
      <path d="M0 112H1024V318H0Z" fill="#ccdce4"/>
      <path d="M0 322H1024V379H0Z" fill="#a6bbc8"/>
      <path d="M0 387H1024V495H0Z" fill="#edf4f5"/>
      <path d="M835 -5L952 495H1024V-5Z" fill="#074661"/>
      <path d="M872 -5L969 495H1024V-5Z" fill="#0ab6b2"/>
      <path d="M908 -5L981 495H1024V-5Z" fill="#ff9127"/>
      ${rule('M0 81H900M0 107H864M0 311H896M0 384H966','#678391',2)}
      ${rule('M167 388V486M354 388V486M626 388V486M831 388V486','#435461',3)}`;
  if (detail) {
    wing += `<g>${repeat(29,i=>rib(`M${i*34+6} 0l-7 47V318l16 51V488`))}
      ${repeat(7,i=>rib(`M0 ${125+i*29}H916`))}
      ${repeat(12,i=>panel(45+i*72,346,45,23,4))}
      ${repeat(9,i=>panel(58+i*92,17,71,37,2))}
      ${repeat(13,i=>`<circle cx="${26+i*65}" cy="287" r="8" fill="#b0c2cc" stroke="#6a889d"/>`)}
      <path d="M28 120H650L714 291H28Z" fill="none" stroke="#627e91" stroke-width="3" stroke-dasharray="12 8"/>
      <path d="M104 172h37m-37 7h32m-32 7h38" fill="none" stroke="#527283" stroke-width="3"/>
      <path fill="#5b7084" d="M45 373H875V379H45ZM69 66H868V71H69Z"/>
      ${repeat(6,i=>`<rect x="${i*126+64}" y="382" width="68" height="6" fill="#40536a"/>`)}</g>`;
  }
  const sleeve = `<g transform="translate(0 504)">
      <rect width="581" height="520" fill="#ecf4f8"/>
      <path d="M19 0H485Q313 127 473 260Q334 394 485 520H19Z" fill="#0bb8b0"/>
      <path d="M27 0H440Q243 127 400 260Q243 394 440 520H27Z" fill="#075372"/>
      <rect width="50" height="520" fill="#fa8528"/>
      <rect x="65" width="5" height="520" fill="#ffd183"/>
      <rect x="516" width="99" height="520" fill="#7492a4"/>
      <g transform="translate(0 274) scale(1 -1)">${swift(185,137,1.14)}</g>${swift(185,388,1.14)}
      ${detail ? repeat(7,i=>rib(`M${103+i*68} -1V520`)) + repeat(18,i=>rib(`M0 ${i*29}H577`)) : ''}
      ${repeat(6,i=>panel(410,i*80+18,79,63,5))}
      <path d="M480 156v29m-6 -29v29m-6 -29v29M475 410v29m-6 -29v29m-6 -29v29" stroke="#4a788c" stroke-width="3"/>
    </g>`;
  const fin = `<g><rect x="592" y="502" width="432" height="522" fill="#063652"/>
      <path fill="#00acb3" d="M586 800Q810 890 1024 668V1024H590Z"/>
      <path fill="#0a6581" d="M588 838Q830 918 1024 704V1024H590Z"/>
      <path fill="#f49c32" d="M592 866Q836 932 1024 745V767Q838 952 592 884Z"/>
      <path fill="#053246" d="M592 899Q839 962 1024 780V1024H592Z"/>
      <g transform="translate(887 728) scale(1 1.47)">${swift(0,0,.776)}</g>
      <path fill="#ff942e" d="M590 498H1024V576L590 625Z"/>
      <path fill="#fff7f2" d="M590 633L1024 585V591L590 639Z"/>
      ${rule('M974 521L934 903H603','#86c3cd',2.1,.64)}
      ${detail ? repeat(17,i=>rib(`M598 ${525+i*29}H1024`)) + repeat(9,i=>rib(`M${599+i*38} 1018l112 -502`)) : ''}
    </g>`;
  const shade = `<defs>
      <linearGradient id="winglight"><stop stop-opacity=".54"/><stop offset=".21" stop-opacity=".74"/>
        <stop offset=".85" stop-opacity=".854"/><stop offset=".99" stop-opacity=".43"/></linearGradient>
      <radialGradient id="tailglow" cx=".64" cy=".61" r=".57"><stop stop-opacity=".52"/>
        <stop offset=".64" stop-opacity=".69"/><stop offset="1" stop-opacity=".812"/></radialGradient>
    </defs><rect width="1024" height="500" fill="url(#winglight)"/>
    <rect y="500" width="589" height="524" fill="#071628" opacity=".78"/>
    <rect x="589" y="500" width="435" height="524" fill="url(#tailglow)"/>`;
  return wing+sleeve+fin+(lit ? shade : '');
}

async function sheet(svg, width, height, target, colours) {
  const source = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      ${svg}</svg>`);
  return sharp(source).resize(target).removeAlpha()
    .png({ palette: true, colours, dither: 0, effort: 8 }).toBuffer();
}

export async function paint(plane, far) {
  plane.paint('bodywork', { texture: await sheet(liner(!far),2048,1024,far ? 512 : 1792,far ? 48 : 160),
    rough: .36, metal: .14 });
  plane.paint('aero', { texture: await sheet(panels(!far),1024,1024,far ? 256 : 1024,far ? 48 : 144),
    rough: .385, metal: .22 });
  plane.paint('solid', { rough: .455, metal: .14 });
  plane.paint('metal', { rough: .32, metal: .68 });
  plane.paint('glass', { rough: .145, metal: .34 });
  plane.paint('lamp', { emissive: '#fff0c9' });
  plane.paint('beacon', { emissive: '#ff270e' });
  plane.paint('mint', { emissive: '#00fac6' });
  plane.paint('gold', { rough: .35, metal: .18, emissive: '#cf650e' });
}

export async function nightSheet(key, far) {
  if (key === 'bodywork') return sheet(liner(!far,true),2048,1024,far ? 256 : 896,85);
  if (key === 'aero') return sheet(panels(!far,true),1024,1024,far ? 128 : 512,85);
  throw new Error('Unknown livery sheet ' + key);
}

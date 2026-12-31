import { createATCStrip, flightCaption } from './atc-panel.js';
import { BAG, transferSeconds } from './gate-load.js';
import { sampleLane } from './taxi-driver.js';
import { injectCSS } from '../ui/styles.js';
import { keySet } from '../ui/tutorial-keys.js';
import { el, fmtDec, fmtInt, KT } from '../ui/util.js';

import { PUSH, taxiKey } from './guidance.js';
import { $t, tr } from '../i18n/index.js';

export const SERVICE_KEY='F7';
const towLabels={taxi:$t('Taksi hattı'),link:$t('Apron çıkışı'),apronTurn:$t('Apron dönüşü')};
const jobs=new Set(['connect','unload','empty','load','loaded']);

const CSS = `
.gk-apron { position:absolute; top:calc(50% - 58px * var(--ps)); transform:translateY(-50%); left:max(14px,env(safe-area-inset-left));
  color:var(--gk-fg); font:600 13px/1.4 var(--gk-sans); font-variant-numeric:tabular-nums; }
.gkh-compact .gk-apron { left:calc(16px * var(--ps) + 72px * var(--s) + 12px); }
.gk-apron:has(> article[hidden]) { top:calc(128px * var(--ps) + 10px); left:calc(18px * var(--ps)); transform:none; }
body:has(.gkn.open) .gk-apron,.gk-apron [hidden],.gk-apron[hidden],.gkh:has(.gkls-card.end) .gk-apron { display:none!important }
.gk-apron button,.gk-apron article { border:1px solid #c1e4ff40; border-radius:13px; color:inherit; pointer-events:auto;
  background:linear-gradient(155deg,#14293eef,#06111ff2); box-shadow:0 6px 22px #00102052,inset 0 1px #ffffff0d; }
.gk-apron button { cursor:pointer; touch-action:manipulation; font:650 12px/1.3 var(--gk-sans); padding:9px 11px; }
.gk-apron .rejoin { display:block; margin:6px 0; max-width:184px; color:#75f2cf; }
html:not(.gk-touch) .gk-apron button[aria-keyshortcuts="${SERVICE_KEY}"]::after {
  content:attr(aria-keyshortcuts); display:inline-block; margin-left:5px; padding:0 3px;
  border:1px solid currentColor; border-radius:4px; font:700 11px/1.25 var(--gk-mono); }
.gk-apron button:hover,.gk-apron button:focus-visible { border-color:var(--gk-teal); }
.gk-apron button:focus-visible { outline:2px solid #edf4fc; outline-offset:2px; }
.gk-apron article { box-sizing:border-box; width:224px; padding:12px; max-height:calc(100dvh - 362px * var(--ps));
  overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y; }
@media(min-width:951px) and (min-height:571px) {
  .gkh:not(.gkh-compact) .gk-apron article { max-width:max(180px, calc(50vw - 424px * var(--s) - 24px)); }
  .gk-apron article.service { width:214px; padding:9px; }
}
.gk-apron header,.gk-apron footer { display:flex; align-items:center; gap:6px; justify-content:space-between; }
.gk-apron header { font:750 11px/1.3 var(--gk-mono); letter-spacing:.07em; color:#72f4d1; }
.gk-apron strong { display:block; font-size:17px; letter-spacing:-.02em; margin:6px 0 2px; }
.gk-apron small { display:block; font:600 11.5px/1.5 var(--gk-mono); color:#d4e5f6; }
.gk-apron p { margin:5px 0 0; color:#c0d0dd; font-size:12px; }
.gk-apron button.primary { display:block; width:100%; margin-top:10px; color:#092920; background:#75f2cf; border:none; border-radius:8px; font-size:13px; }
.gk-apron button.primary:hover,.gk-apron button.primary:focus-visible { background:#bffff0; }
.gk-apron .service button.primary { padding-inline:5px; }
.gk-apron .service :is(p,button) { text-wrap:balance; }
.gk-apron .gk-ground-data > span { display:block; }
.gk-apron .status { color:#82ecd1; }
.gk-apron .status.preview { color:#ffb34e; }
.gk-apron .shortcuts { display:flex; justify-content:space-between; flex-wrap:wrap; gap:3px;
  margin-top:7px; font-size:11px; color:#c0d0dd; }
.gk-apron .shortcuts kbd { font:700 11px var(--gk-mono); color:#dfecf6; border:1px solid #c1e4ff55;
  border-radius:4px; padding:0 3px; }
.gk-apron footer button { margin-top:7px; background:#c1e4ff10; padding:6px 8px; border-radius:7px; color:#dfecf6; }
.gk-apron footer button:last-child { margin-left:auto; }
.gk-apron .watch { margin-top:7px; width:100%; color:#86f2db; padding:6px 4px; border-radius:7px; }
.gk-apron .watch[aria-pressed=true] { background:#174848; }
/* The tug can still be cancelled while the player is talking to Ground. */
.gk-apron article.push { display:grid; grid-template-columns:minmax(0,1fr) auto; column-gap:5px; }
.gk-apron .push > * { grid-column:1/-1; }
.gk-apron .push > :is([data-op="watch"],footer) { grid-column:auto; }
.gk-apron .track { height:4px; background:#d0e3f126; margin:9px 0 0; border-radius:2px; overflow:hidden; }
.gk-apron i { display:block; height:100%; background:#63edc7; transform-origin:left; }
.gk-apron canvas { display:block; width:100%; height:auto; border-radius:7px; background:#07121f; margin:8px 0; }
@media(max-height:760px),(max-width:950px) {
  .gk-apron article { padding:9px; }
  .gk-apron strong { font-size:15px; margin:3px 0; }
  .gk-apron canvas { width:76%; margin:4px auto; }
  .gk-apron button { padding:7px; }
}
@media(max-height:570px),(max-width:950px) {
  .gk-apron { --panel-top:max(120px * var(--ps),50dvh - 245px * var(--s)); top:var(--panel-top); transform:none;
    left:max(240px * var(--ps),50% - 310px * var(--s)); }
  .gkh-compact .gk-apron { --panel-top:calc(120px * var(--ps)); left:min(240px * var(--ps),50% - 102px); }
  .gk-apron article { width:204px; max-height:calc(100dvh - var(--panel-top) - 9px); }
}
@media(min-width:480px) and (max-width:650px) {
  .gkh:has(.gk-apron:not([hidden]) > article:not([hidden])) .gkh-map { transform-origin:bottom left; transform:scale(.65); }
  .gk-apron, .gkh-compact .gk-apron { left:calc(172px * var(--ps)); }
  .gk-apron article { max-width:calc(100vw - 502px * var(--ps)); }
}
@media(min-width:480px) and (max-width:567px) {
  .gkh:has(.gk-apron:not([hidden]) > article:not([hidden])) .gkh-sys { transform-origin:bottom right; transform:scale(.58); }
  .gk-apron article { max-width:calc(100vw - 389px * var(--ps)); }
}
@media(max-width:479px) {
  .gk-apron { left:max(9px,50% - 182px); }
  .gkh-compact .gk-apron { left:60px; }
  .gkh-compact .gk-apron article { max-width:calc(100vw - 144px); }
  .gk-apron article { max-height:calc(100dvh - var(--panel-top) - 240px * var(--ps)); }
}
@media(max-width:479px) and (max-height:536px) {
  .gkh:has(.gk-apron:not([hidden]) > article:not([hidden])) .gkh-map { transform-origin:bottom left; transform:scale(.5); }
  .gkh:has(.gk-apron:not([hidden]) > article:not([hidden])) .gkh-sys { transform-origin:bottom right; transform:scale(.5); }
  .gk-apron article { max-height:calc(100dvh - var(--panel-top) - 134px * var(--ps)); }
}
/* Below this height even the readback button no longer fits above the instruments. F8 restores them. */
@media(max-width:479px) and (max-height:410px) {
  .gkh:has(.gk-apron:not([hidden]) > article:not([hidden])) :is(.gkh-map,.gkh-sys) { display:none; }
  .gk-apron article { max-height:calc(100dvh - var(--panel-top) - 9px); }
}
html.gk-touch .gkh:has(.gkh-layer:not(.gkh-off) > .gkh-strip) { --apron-strip:max(44px,54px * var(--ps)); }
html.gk-touch .gk-apron {
  --panel-top:calc(var(--gkx-top,62px) + var(--apron-strip,0px)); top:var(--panel-top);
  left:calc(var(--gkx-mid-x,50%) - var(--gkx-mid-w,220px) / 2); transform:none; }
/* Full HUD tapes sit inboard of the on-screen stick. Use the gap to
   the right of the speed tape and below the heading scale. */
html.gk-touch .gkh:not(.gkh-compact) .gk-apron {
  --panel-top:max(var(--gkx-top,62px) + var(--apron-strip,0px),50dvh - 245px * var(--s));
  left:max(var(--gkx-mid-x,50%) - var(--gkx-mid-w,220px) / 2,50% - 310px * var(--s)); }
html.gk-touch .gk-apron article { max-height:calc(100dvh - var(--panel-top) - var(--gkx-mid-b,12px)); }
html.gk-touch .gk-apron button { min-width:44px; min-height:44px; }
html.gk-touch .gk-apron > button span, html.gk-touch .gk-apron .shortcuts { display:none; }
/* Keep the next action above the fold. The chart remains in this panel. */
@media(max-height:650px) {
  .gk-apron article { display:flex; flex-direction:column; padding:7px; }
  .gk-apron article > * { flex:none; }
  .gk-apron .status.drive { order:1; }
  .gk-apron canvas { order:2; }
  .gk-apron .gk-atc:has(button[hidden]) p { display:none; }
  .gk-apron article > p { line-height:1.25; margin-top:3px; }
  .gk-apron article .gk-atc { margin-top:4px; padding:5px; }
  .gk-apron article .gk-atc p { font-size:11.5px; line-height:1.25; }
  html.gk-touch .gk-apron article { width:280px; max-width:var(--gkx-mid-w,220px); }
  html.gk-touch .gk-apron :is(button,.track) { margin-top:4px; }
}
@media(max-height:460px),(max-width:479px) {
  .gk-apron article > :is(header,.brief), .gk-apron .gk-atc:not(:has(button[hidden])) { order:-1; }
  html.gk-touch .gk-apron article { padding:5px; }
  html.gk-touch .gk-apron .brief { display:flex; align-items:center; justify-content:space-between; gap:0 5px; flex-wrap:wrap; }
  html.gk-touch .gk-apron strong { margin:1px 0; }
  /* Keep the job on its own row. Camera, shortcut and cancel share the next. */
  html.gk-touch .gk-apron article.service:has(footer button:not([hidden])) {
    display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.4fr); column-gap:5px; }
  html.gk-touch .gk-apron .service > * { grid-column:1/-1; }
  html.gk-touch .gk-apron .service > :is([data-op="watch"],footer) { grid-column:auto; }
  html.gk-touch .gk-apron .service footer button { padding-inline:4px; }
  .gk-apron article .gk-atc { margin-top:2px; padding:3px 5px; }
}
@media(max-height:360px) {
  html.gk-touch .gk-apron .service .status { order:1; }
}
@media(max-height:440px),(max-width:370px) {
  .gk-apron article:has(.gk-atc:not([hidden])) > p { order:2; }
  .gk-apron article canvas { order:3; }
  .gk-apron .push > :is([data-op="direction"],[data-op="watch"],footer) { grid-column:auto; order:1; }
  .gk-apron article.push:has([data-op="direction"]:not([hidden])) { grid-template-columns:1fr 1fr auto; }
}
/* The collapsed controls have no card to reserve the speed tape's lane.
   Use the same inboard clearance on short windows, including manual taxi. */
@media(max-height:570px) {
  html:not(.gk-touch) .gkh-compact .gk-apron:has(> article[hidden]) {
    left:calc(16px * var(--ps) + 72px * var(--s) + 10px); }
  html:not(.gk-touch) .gkh-compact .gk-apron .rejoin { max-width:min(184px,100vw - 148px); }
}
@media(max-height:570px),(max-width:1320px) and (max-aspect-ratio:5/3) {
  html:not(.gk-touch) .gkh:not(.gkh-compact) .gk-apron:has(> article[hidden]) {
    left:max(240px * var(--ps),50% - 310px * var(--s));
    top:max(128px * var(--ps) + 10px,50dvh - 240px * var(--s)); }
}
@media(max-height:350px) and (min-width:780px) {
  html:not(.gk-touch) .gkh-compact .gk-apron:has(> article[hidden]) { left:calc(248px * var(--ps)); }
}
@media(max-width:950px),(max-height:480px) {
  /* Parked service cards can extend to the bottom edge. Put the brief
     flap/camera notification in the gap below the heading instead. */
  html:not(.gk-touch) .gkh:has(.gk-apron:not([hidden]) > article.service:not([hidden])) .gkh-chip {
    top:calc(var(--apron-chip,80px) * var(--ps)); bottom:auto; }
}
@media(max-width:429px) {
  html:not(.gk-touch) .gkh:has(.gk-apron:not([hidden]) > article.service:not([hidden])) .gkh-chip {
    --apron-chip:96px; padding-block:1px; line-height:1.1; }
}
@media(min-height:440px) and (min-width:480px) {
  .gkh:not(.gkh-compact):not(:has(.gkh-layer:not(.gkh-off) > .gkh-strip)) { --apron-chip:22px; }
}
@media(min-width:375px) and (max-width:479px) {
  html:not(.gk-touch) .gk-apron article.service { width:226px; }
}
/* The keyboard HUD already reduces its lower map on a short display. */
@media(min-width:480px) and (max-width:650px) and (max-height:439px) {
  html:not(.gk-touch) .gkh-compact .gk-apron:has(> article:not([hidden])) {
    left:calc(18px * var(--ps) + 18.2dvh + 10px); }
}
@media(max-height:439px) and (min-width:380px),(min-height:411px) and (max-width:370px),(min-height:571px) and (max-height:650px) and (min-width:951px) {
  html:not(.gk-touch) .gk-apron article { padding:5px; }
  html:not(.gk-touch) .gk-apron strong { margin:0; }
  html:not(.gk-touch) .gk-apron small { line-height:1.23; }
  html:not(.gk-touch) .gk-apron article > p { margin-top:2px; line-height:1.2; }
  html:not(.gk-touch) .gk-apron article :is(button,.track) { margin-top:4px; }
  html:not(.gk-touch) .gk-apron .shortcuts { margin-top:3px; line-height:1.15; }
  html:not(.gk-touch) .gk-apron :is(.service,.towing) button { padding-block:4px; line-height:1.15; }
  html:not(.gk-touch) .gk-apron .service button:not(.primary) { margin-top:3px; }
  /* Keep both ways to end automatic taxi and the key hints together. */
  html:not(.gk-touch) .gk-apron article:has([data-op="stop"]:not([hidden])) {
    display:grid; grid-template-columns:minmax(0,1fr) auto; column-gap:6px; }
  html:not(.gk-touch) .gk-apron article:has([data-op="stop"]:not([hidden])) > :not([data-op="stop"],footer) { grid-column:1/-1; }
  html:not(.gk-touch) .gk-apron article:is(.service,.towing):has(footer [data-op="skip"][hidden]):has(footer [data-op="cancel"]:not([hidden])) {
    display:grid; grid-template-columns:minmax(0,1fr) fit-content(47%); column-gap:5px; }
  html:not(.gk-touch) .gk-apron article:is(.service,.towing) > :not([data-op="watch"],footer) { grid-column:1/-1; }
}
@media(max-height:369px) and (min-width:380px) {
  html:not(.gk-touch) .gk-apron article.service:not(:has(.track:not([hidden]))) { width:236px; }
  html:not(.gk-touch) .gk-apron article:has([data-op="stop"]:not([hidden])) { width:257px; padding-block:3px; }
  html:not(.gk-touch) .gk-apron article canvas { width:clamp(103px,(100dvh - var(--panel-top) - 170px) * 1.7,146px); margin:2px auto; }
}
@media(max-height:319px) and (min-width:380px) {
  html:not(.gk-touch) .gk-apron article:has([data-op="stop"]:not([hidden])) canvas { width:94px; }
  html:not(.gk-touch) .gk-apron article.service { width:235px; padding-block:2px; }
  html:not(.gk-touch) .gk-apron .service button { padding-block:3px; margin-top:2px; }
  html:not(.gk-touch) .gk-apron article :is(.brief,.gk-ground-data) { line-height:1.1; }
  html:not(.gk-touch) .gk-apron article > p { font-size:11.5px; line-height:1.12; }
}
@media(max-height:294px) and (min-width:380px) {
  html:not(.gk-touch) .gk-apron article .brief { display:flex; align-items:center; justify-content:space-between; gap:4px; }
  html:not(.gk-touch) .gk-apron article .brief strong { font-size:13px; }
  html:not(.gk-touch) .gk-apron .gk-ground-data { flex-shrink:0; }
  html:not(.gk-touch) .gk-apron article { max-height:calc(100dvh - var(--panel-top) - 3px); }
  html:not(.gk-touch) .gk-apron .towing canvas { width:86px; }
  html:not(.gk-touch) .gk-apron article.service:not(:has(.track:not([hidden]))) {
    width:255px; max-width:min(255px,100vw - 169px); }
  html:not(.gk-touch) .gk-apron article.service button { padding-block:2px; margin-top:1px; }
}
`;
const write = (e, s) => { if (e.textContent !== s) e.textContent = s; };
const deg = (a) => String((Math.round(a) % 360 + 360) % 360).padStart(3, '0') + '°';

const amber = '#ffb34e', clearedInk = '#66ffcc', past = '#6d8f95', padColor = '#647682';
const towKeyHeight = 64;

// On a straight push the nose points back along the entire tow line.
// Keep the direction in the key, in the same map frame as the north arrow.
function towKey(c, width, heading) {
  c.save();
  c.fillStyle='#07121f';
  c.fillRect(0,0,width,towKeyHeight);
  c.font='bold 30px system-ui';
  c.fillStyle=amber;
  c.fillRect(108,27,42,10);
  c.fillText($t('Geri itme'),161,42);
  c.fillStyle=clearedInk;
  c.fillText($t('Çıkış'),451,42);
  c.translate(409,32);
  c.rotate(heading*Math.PI/180);
  c.beginPath(); c.moveTo(0,19); c.lineTo(0,-19);
  c.moveTo(-13,-5); c.lineTo(0,-19); c.lineTo(13,-5);
  c.strokeStyle=clearedInk; c.lineWidth=8; c.stroke();
  c.restore();
}

// Reuse the loaded pavement. Routes follow actual nose-wheel samples only.
function chart(apt, stop, canvas, world) {
  const base = document.createElement('canvas');
  const w = base.width = canvas.width = 560, h = base.height = canvas.height = 310;
  const c = base.getContext('2d'), top = canvas.getContext('2d');
  const [ox, oz] = apt.meta.origin, r = apt.meta.radius || 3500;
  const k = 780 / r, mid = 800;
  base.width = base.height = 1600;
  c.translate(mid, mid); c.scale(k, k);
  let pad;
  for (const mesh of apt.ground.children) {
    const color = { 'apt-pad':padColor,'apt-building':'#15283a','apt-apron': '#405667', 'apt-taxiway': '#637888', 'apt-runway': '#9cb0bf', 'apt-runway2': '#9cb0bf' }[mesh.name];
    if (!color) continue;
    const v = mesh.geometry.attributes.position.array, ix = mesh.geometry.index.array;
    // The small gate pad can span just a few pixels on the airport bitmap.
    // Keep its triangles at chart resolution when zooming in for a tow.
    const shape = mesh.name==='apt-pad' && typeof Path2D==='function' ? (pad ??= new Path2D()) : c;
    if (shape===c) c.beginPath();
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, d = ix[i + 2] * 3;
      // fill() closes every subpath. Closing each triangle explicitly
      // repeatedly walks the growing path on dense terminal charts.
      shape.moveTo(v[a], v[a + 2]); shape.lineTo(v[b], v[b + 2]); shape.lineTo(v[d], v[d + 2]);
    }
    if (shape===c) { c.fillStyle=color; c.fill(); }
  }
  c.fillStyle = '#172838';
  for (const b of apt.meta.buildings || []) {
    c.beginPath();
    for (const [x, z] of b.poly) c.lineTo(x, z);
    c.fill();
  }
  c.fillStyle = '#dd9a80';
  for (const s of apt.meta.stands) if (s.occ) {
    c.save(); c.translate(s.x, s.z); c.rotate(s.h * Math.PI / 180);
    c.fillRect(-2.5, -4, 5, 38); c.fillRect(-18, 11, 36, 5);
    c.restore();
  }
  // The World parking adapter clips pavement triangles around the gate.
  // Draw the remaining surveyed lanes once for the departure diagram.
  if(apt.taxiPaths) {
    c.lineWidth=18; c.strokeStyle='#53677a'; c.lineJoin='round';
    c.beginPath();
    for(const line of apt.taxiPaths()) {
      for(let i=0;i<line.length;i++) {
        const p=line[i];
        if(!i)c.moveTo(p.x-ox,p.z-oz);else c.lineTo(p.x-ox,p.z-oz);
      }
    }
    c.stroke();
  }
  // Rasterizing a whole airport and then enlarging its pixels turns
  // taxiways into fuzzy blocks. Keep the same vectors at both zooms.
  const routes=apt.taxiPaths && typeof Path2D==='function' ? new Path2D() : null;
  if(routes) for(const line of apt.taxiPaths()) {
    if(line.length<2)continue;
    routes.moveTo(line[0].x-stop.x,line[0].z-stop.z);
    for(let i=1;i<line.length;i++)routes.lineTo(line[i].x-stop.x,line[i].z-stop.z);
  }
  return (g, path, moved, lane, travelled, { overview, leg, cleared, liningUp }) => {
    const dx = stop.x - g.p.x, dz = stop.z - g.p.z;
    let scale = Math.min((w - 86) / (Math.abs(dx) + 110), (h - 85) / (Math.abs(dz) + 110));
    let x = w / 2 + dx * scale / 2, y = h / 2 + dz * scale / 2;
    if (lane) {
      const pts=lane.points;
      const ahead=overview?lane.length:Math.min(lane.length,travelled+390);
      const shown=[g.p,...pts.filter(p=>p.s>=travelled && p.s<=ahead),sampleLane(pts,ahead)];
      const xs=shown.map(p=>p.x),zs=shown.map(p=>p.z);
      const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...zs),south=Math.max(...zs);
      scale=Math.min((w-90)/(east-west+90),(h-70)/(south-north+90));
      x=w/2+(stop.x-(west+east)/2)*scale; y=h/2+(stop.z-(north+south)/2)*scale;
    } else if (path) {
      const xs=path.points.map(p=>p.x), zs=path.points.map(p=>p.z);
      const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...zs),south=Math.max(...zs);
      scale=Math.min((w-70)/(east-west+32),(h-towKeyHeight-30)/(south-north+24),6);
      x=w/2+(stop.x-(west+east)/2)*scale;
      y=(h+towKeyHeight)/2+(stop.z-(north+south)/2)*scale;
    }
    top.clearRect(0, 0, w, h);
    if(lane && routes) {
      top.save();top.translate(x,y);top.scale(scale,scale);
      top.lineCap='round';top.lineJoin='round';
      top.lineWidth=Math.max(3,Math.min(11,scale*12))/scale;
      top.strokeStyle='#4c7087';top.stroke(routes);
      for(const r of [lane.end,leg?.strip,leg?.short]) {
        if(!r)continue;
        top.setLineDash([]);
        top.lineCap='butt';
        top.beginPath();top.moveTo(r.px-stop.x,r.pz-stop.z);
        top.lineTo(r.px+r.dx*r.length-stop.x,r.pz+r.dz*r.length-stop.z);
        top.strokeStyle='#8298aa';top.lineWidth=Math.max(7/scale,r.width);top.stroke();
        top.setLineDash([12/scale,8/scale]);top.strokeStyle='#eef5ff';top.lineWidth=2/scale;top.stroke();
      }
      top.restore();
    } else {
      if (pad) {
        top.save(); top.translate(x-(stop.x-ox)*scale,y-(stop.z-oz)*scale); top.scale(scale,scale);
        top.fillStyle=padColor; top.fill(pad); top.restore();
      }
      top.drawImage(base, x - (mid / k + stop.x - ox) * scale, y - (mid / k + stop.z - oz) * scale, 1600 * scale / k, 1600 * scale / k);
    }
    const u=p=>x+(p.x-stop.x)*scale,v=p=>y+(p.z-stop.z)*scale;
    top.lineJoin='round'; top.lineCap='round';
    function trace(points,from,to,color,dashed=false) {
      if (!(to>from)) return;
      const start=sampleLane(points,from),end=sampleLane(points,to);
      top.beginPath(); top.moveTo(u(start),v(start));
      for(const p of points)if(p.s>from && p.s<to)top.lineTo(u(p),v(p));
      top.lineTo(u(end),v(end));
      if (dashed) top.setLineDash([16,24]);
      top.strokeStyle='#061527'; top.lineWidth=18; top.stroke();
      top.strokeStyle=color; top.lineWidth=10; top.stroke();
      if (dashed) top.setLineDash([]);
    }
    if(lane) {
      const mark=leg?.goal ?? lane.mark ?? lane.hold;
      const hold=sampleLane(lane.points,mark);
      const next=sampleLane(lane.points,mark+3);
      // A route preview is not a clearance. Green stops at the current limit.
      const limit=leg ? mark : liningUp ? lane.length : lane.hold;
      trace(lane.points,0,travelled,past);
      trace(lane.points,Math.max(travelled,limit),lane.length,amber,true);
      trace(lane.points,travelled,limit,cleared?clearedInk:amber);
      top.save();top.translate(u(hold),v(hold));
      top.rotate(mark===lane.length ? stop.h*Math.PI/180 : Math.atan2(next.x-hold.x,hold.z-next.z));
      top.fillStyle='#061527';top.fillRect(-30,-10,60,20);
      top.fillStyle=amber;top.fillRect(-26,-6,52,12);top.restore();
    } else if (path) {
      trace(path.points,0,moved,past);
      trace(path.points,moved,path.length,amber);
      top.beginPath(); top.arc(u(path.exit),v(path.exit),10,0,2*Math.PI);
      top.fillStyle='#061527'; top.fill();
      top.strokeStyle=moved<path.length ? amber : past; top.lineWidth=6; top.stroke();
      towKey(top,w,path.exit.h);
    } else {
      top.save(); top.translate(x, y); top.rotate(stop.h * Math.PI / 180);
      top.strokeStyle = amber; top.lineWidth = 4;
      top.beginPath(); top.arc(0, 0, 10, 0, 2 * Math.PI); top.stroke();
      top.fillStyle = amber; top.fillRect(-2, 9, 4, Math.max(9, PUSH * scale - 9)); top.restore();
    }
    top.save(); top.translate(x-dx*scale, y-dz*scale); top.rotate(g.p.h * Math.PI / 180);
    if (path || lane) top.scale(.8,.8);
    top.beginPath(); top.moveTo(0, -19); top.lineTo(13, 15); top.lineTo(0, 9); top.lineTo(-13, 15); top.closePath();
    top.strokeStyle = '#021932'; top.lineWidth = 5; top.stroke(); top.fillStyle = '#fff'; top.fill(); top.restore();
    const north=-(world?.runways?.headingOffset?.(g.p.x,g.p.z)||0)*Math.PI/180;
    const compassY=path ? towKeyHeight/2 : 24;
    top.fillStyle='#c7deef';top.font='bold 27px system-ui';
    top.save();top.translate(22,compassY);top.rotate(north);top.fillText('↑',-8,9);top.restore();
    top.fillText($t('K', 'north'),39,compassY+9);
  };
}

const serviceReady = f => f.parkingBrake && f.engines.every(e => e.out && e.n1 <= .05);

function transferHint(target, fuel, bags) {
  const left = Math.round(target) - Math.round(fuel);
  const state = fuel >= target ? $t('İkmal tamam') : $t`${left ? fmtInt(left)+' kg' : $t('1 kg’dan az')} kaldı`;
  return $t`Hortum bağlı · ${state}${bags ? $t(' · Sırada bagaj yükleme') : ''}`;
}

// Use the actual service positions. A missing optional model or a change
// of passenger stairs must not prevent an independent baggage transfer.
export function serviceHold(t, f) {
  const phase = t.phase;
  if (!['parked','connect','unload','empty','refuel','load','loaded','push','start'].includes(phase)) return '';
  if (!f.parkingBrake) return $t('Park frenini çek.');
  if (phase === 'parked') return t.guide.ready ? '' : $t('Park çizgisinde dur. Gazı kes ve ters itkiyi kapat.');
  if (!serviceReady(f)) return $t('Motorları kapat. Her iki N1 değeri de %5 veya altına inmeli.');
  if (phase === 'push' || phase === 'start') {
    const doors = f.visual?.doors;
    if (t.dock || t.carts || t.tanker || doors?.['1L'] || doors?.AFT) return $t('Kapıların kapanmasını ve araçların ayrılmasını bekle.');
    if (phase === 'push' && t.tug !== 1) return $t('Çekicinin bağlanmasını bekle.');
    if (phase === 'start' && t.tug) return $t('Çekicinin ayrılmasını bekle.');
  }
  if (['unload','empty','load','loaded'].includes(phase)) {
    if (t.tanker) return $t('Tankerin ayrılmasını bekle.');
    if (t.dock !== 1 || t.carts !== 1) return $t('Araçların yanaşmasını bekle.');
  }
  return '';
}

export function canEndAtGate(t, f) {
  return t.arrival && ['connect','unload','empty'].includes(t.phase) && !serviceHold(t, f);
}

// The live bridge can be replaced by stairs. Passenger access and the
// baggage belt are independent, and only some aircraft report door positions.
function connections(t, f, kind) {
  const attached = t.access === 'bridge' || t.access === 'stairs';
  const access = t.access === 'missing' ? $t('Yolcu bağlantısı yok') : kind + (attached ? $t(' bağlandı') : $t(' yanaşıyor'));
  const doors = f.visual?.doors;
  if (!doors || typeof doors !== 'object') return access;
  const state = open => !open ? $t('kapalı', 'door') : t.phase === 'docking' ? $t('açılıyor') : $t('açık', 'door');
  return $t`${access} · 1L kapısı ${state(attached && doors['1L'])} · Bagaj kapağı ${state(doors.AFT)}`;
}

export function createGroundPanel(hud, act, world, callBlocked = () => '', controls = () => keySet('kb')) {
  const bearing=p=>deg(p.h+(world?.runways?.headingOffset?.(p.x,p.z)||0));
  injectCSS('ground-ops', CSS);
  const root = el('div', 'gk-apron');
  hud.mountLayer(root);
  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  function button(parent, name, text, cls) {
    const b = el('button', cls, parent, text);
    b.type = 'button';
    b.dataset.op = name;
    b.addEventListener('click', (e) => {
      e.stopPropagation(); b.blur();
      // A second click on the reused primary must not start the next job.
      if (b.hidden || root.hidden || parent.hidden || (card.hidden && b!==call && b!==rejoin) ||
          (b.dataset.op==='next' && e.detail>1)) return;
      act(b.dataset.op);
    });
    return b;
  }
  const call = button(root, 'call', $t('Yer hizmetleri'));
  const rejoin=button(root,'rejoin','','rejoin');
  rejoin.hidden=true;
  function serviceKey(target,show) {
    if(!!target.getAttribute('aria-keyshortcuts')===show)return;
    if(show)target.setAttribute('aria-keyshortcuts',SERVICE_KEY);
    else target.removeAttribute('aria-keyshortcuts');
  }
  function returnToRunway(id) {
    rejoin.hidden=!id;
    if(id)write(rejoin,$t`Pist ${id} · Otomatik taksiye dön`);
    serviceKey(rejoin,!!id && controls().kb);
  }
  const callKey = el('span', '', call, ' · F8');
  let callKeyboard;
  function updateCallKey() {
    const keyboard=controls().kb;
    if (callKeyboard === keyboard) return;
    callKeyboard = keyboard;
    callKey.hidden = !keyboard;
    if (keyboard) call.setAttribute('aria-keyshortcuts','F8');
    else call.removeAttribute('aria-keyshortcuts');
  }
  const card = el('article', '', root), head = el('header', '', card);
  const stand = el('span', '', head), flag = el('span', '', head);
  const canvas = el('canvas', '', card);
  canvas.setAttribute('role','img');
  const {box,show}=flightCaption(()=>{
    const keys=controls();
    return keys.kb ? 'B' : keys.label('brake');
  });
  function placeCaption(){
    if(!root.hidden && !card.hidden)card.insertBefore(box,canvas);
    else if(!box.parentNode || box.parentNode===card){
      const column=hud.element?.querySelector('.gka-col');
      if(column)column.appendChild(box);
      else hud.mountLayer(box);
    }
  }
  const brief = el('div', 'brief', card);
  const title = el('strong', '', brief), data = el('small', 'gk-ground-data', brief), hint = el('p', '', card);
  title.setAttribute('aria-live','polite');
  const fuel = el('span'), mass = el('span');
  const track = el('div', 'track', card), bar = el('i', '', track);
  const direction = button(card, 'direction', '', 'watch');
  const strip=createATCStrip(card,act);
  const primary = button(card, 'next', '', 'primary');
  const end = button(card, 'end', $t('Uçuşu bitir'), 'watch');
  const itinerary=el('p','status',card);
  const cameraAction = $t('Hizmet kamerasını aç');
  const watch = button(card,'watch',cameraAction,'watch');
  watch.setAttribute('aria-pressed','false');
  const foot = el('footer', '', card);
  const alt = button(foot, 'skip', $t('Hizmeti atla')), close = button(foot, 'cancel', $t('İptal'));
  const shortcuts = el('div','shortcuts',card);
  const hide = el('span','',shortcuts), pause = el('span','',shortcuts);
  el('kbd','',hide,'F8');
  hide.append($t(' Paneli gizle'));
  el('kbd','',pause,keySet('kb').label('pause'));
  pause.append($t(' Duraklat'));
  let draw = null, field, airport, bridge, route, last = '';
  let trip, liveData, liveSpeed, refueled, sampledFuel;
  function reset(visible) {
    returnToRunway();
    if (trip) hud.setGroundInfo?.('', '');
    draw = field = trip = null;
    root.hidden = !visible;
    call.hidden = !visible || !!callBlocked(); card.hidden = true;
    if (visible) updateCallKey();
    placeCaption();
  }
  // The HUD samples GS and the engine panel at different rates. Use each
  // actual reading here too, even when a control tick falls between draws.
  // A tow moves the airframe directly, without changing the flight velocity.
  const groundSpeed = f => trip?.phase === 'towing' ? trip.towSpeed : f.groundSpeed;
  function instruments(f, part, speed) {
    const t = trip;
    if (!t) {
      if (!root.hidden) {
        const blocked = !!callBlocked();
        if (call.hidden !== blocked) call.hidden = blocked;
        if (!blocked) updateCallKey();
        if (!rejoin.hidden) serviceKey(rejoin,controls().kb);
      }
      return;
    }
    const towing = t.phase === 'towing';
    if (part !== 'speed' && liveData && !towing) {
      if (t.phase === 'starting' || t.phase === 'rundown') {
        write(data, 'N1 % · ' + f.engines.map(e => fmtDec(e.n1 * 100)).join(' / '));
      } else {
        const target = t.phase === 'refuel' ? ' / ' + fmtInt(t.fuelTarget) + ' kg' : '';
        if (fuel.parentNode!==data) data.replaceChildren(fuel,mass);
        sampledFuel = f.fuel;
        write(fuel, $t`Yakıt ${fmtInt(sampledFuel)} kg${target}`);
        write(mass, $t(' Toplam ') + fmtInt(f.mass) + ' kg');
        if (t.phase==='refuel' && t.tanker===1 && serviceReady(f))
          write(hint, transferHint(t.fuelTarget, sampledFuel, t.count));
      }
    }
    if (part !== 'systems') {
      const gs = speed ?? fmtDec(groundSpeed(f) * KT);
      if (liveSpeed) write(flag, gs + ' kt');
      if (towing) write(data, fmtInt(t.moved)+' / '+fmtInt(t.path.length)+' m · '+gs+' kt');
      return gs;
    }
  }
  hud.onGroundDisplay?.(instruments, groundSpeed);
  function begin(apt, stop, cab, destination) {
    returnToRunway();
    root.hidden = card.hidden = false; call.hidden = true;
    placeCaption();
    card.scrollTop=0;
    field = apt; airport = apt.meta.icao; bridge = !!cab; route = destination;
    refueled = false;
    write(stand,airport+' · '+(tr(apt.gate?.label) || ((bridge?$t('KAPI '):$t('PARK '))+stop.ref)));
    last = '';
  }
  function update(t, f) {
    const g = t.guide, taxi = t.phase === 'taxi', s = t.stop;
    const key = taxiKey(f), keys = controls();
    const brake = keys.kb ? 'B' : keys.label('brake');
    const steer = keys.touch ? $t('Çubukla') : $t`${keys.label('yaw')} ile`;
    const idle = keys.touch ? $t('Gazı IDLE’a çek') : $t`${keys.label('thrDown')} ile gazı kes`;
    const stow = keys.touch ? $t('Gazı IDLE’a getir.') : $t`${keys.label('reverser')} ile ters itkiyi kapat.`;
    const power = key === 3 ? (keys.kb ? $t('3 ile hareket et, sonra 2 ile gazı azalt.') : $t('%30 gazla başla, sonra %20’ye in.')) :
      (keys.kb ? $t('2 ile %20 gaz ver.') : $t('%20 gaz ver.'));
    const kind = t.access === 'stairs' ? $t('Merdiven') : t.access === 'bridge' || bridge ? $t('Köprü') : $t('Merdiven');
    const bags = $t`${t.bags} / ${t.count} bagaj`;
    const taking = t.fuelTarget > f.fuel;
    let label, line, step, note = '', action = '', op = 'next';
    let extra = '', other = 'skip', status = '';
    const automatic=!!t.lane || t.phase==='brakeIn';
    const freeTaxi=t.phase==='route' && !automatic;
    const moving=t.phase==='taxiOut' || t.phase==='lineUp' || t.phase==='taxiIn' || t.phase==='brakeIn';
    const stripEnd=t.leg?.strip || (t.leg?.phase==='vacate' ? t.lane.end : t.departure);
    const runway=stripEnd?.ident;
    const entry=t.lane?.intersection;
    const remainingRun=entry ? $t`${entry.name} · ${fmtInt(entry.usable)} m kullanılabilir` : '';
    const course=Number.isFinite(stripEnd?.course) ? bearing({x:stripEnd.x,z:stripEnd.z,h:stripEnd.course*180/Math.PI}) : '';
    const short=t.leg?.short?.ident;
    const approved=!!t.atc?.cleared;
    const stopAt=short ? $t`${short} önünde durur.` : $t('pist dışında durur.');
    liveSpeed = taxi || moving;
    if (!liveSpeed) write(flag, f.parkingBrake ? $t('PARK') : t.phase === 'towing' ? $t('ÇEKİCİ') : $t('FREN AÇIK'));
    const departurePhase=['push','towing','unhook','start','starting','route'].includes(t.phase);
    const departure=!t.aborting && t.path && departurePhase;
    const exit=departure ? (towLabels[t.path.kind] ?? $t('Düz çıkış'))+
      ' · '+bearing(t.path.exit) : '';
    // The driver measures to the next full stop. That can be a crossing
    // well before the assigned runway or the stand.
    let limit=runway ? $t`${runway} önü` : $t`Park ${s.ref}`;
    if (short) limit=$t`${short} önü`;
    else if (t.leg?.phase==='cross' || t.leg?.phase==='vacate') limit=$t('Pist çıkışı');
    else if (t.driver?.lineUp || t.phase==='lineUp') limit=$t('Hizalanma');
    direction.hidden=t.phase!=='push' || !t.alternate;
    if(!direction.hidden)write(direction,$t`Yönü değiştir · ${bearing(t.alternate.exit)}`);
    const manual=t.manualGuide;
    const toHold=manual && manual.leg.goal<manual.lane.length;
    const nearStand = g.distance < 60 && !toHold;
    const towChart=departure && (t.phase==='push' || t.phase==='towing');
    canvas.hidden = !automatic && !towChart && (!taxi || nearStand);
    // Prepare a loaded field after servicing, before pathfinding and
    // radio clearance need the same animation frame. The first canvas
    // copy forces deferred vector rasterization on several browsers.
    if (!draw && canvas.hidden && t.phase==='disconnect' && last!==t.phase &&
        !field.provisional && (!field.gate?.prepareTaxi || field.gate.chartPaths?.()?.length)) {
      const apt=field;
      globalThis.requestIdleCallback?.(()=>{
        if (draw || trip!==t || field!==apt || !canvas.hidden || t.stop!==s ||
            !t.guide?.p || t.phase!=='disconnect' || field.provisional) return;
        draw=chart(field,s,canvas,world);
        draw(t.guide,null,0,null,0,{});
      });
    }
    if (!canvas.hidden) {
      if (!draw) draw = chart(field, s, canvas, world);
      const lane=t.lane || manual?.lane;
      const cleared=approved || !!manual || (t.driver && !t.driver.blocked && (moving || t.phase==='taxiStop'));
      const description = towChart ? $t`Turuncu hat geri itme yolu. Yeşil ok çıkış yönü ${bearing(t.path.exit)}.` :
        lane ? $t`${cleared ? $t('Yeşil hat izinli bölüm.') : $t('Turuncu hat taksi planı.')} Turuncu çubuk duruş noktası.` :
        $t('Park yeri ve yaklaşma çizgisi');
      if (canvas.getAttribute('aria-label')!==description) canvas.setAttribute('aria-label',description);
      draw(g,towChart ? t.path : null,t.moved,lane,t.driver?.travelled ?? manual?.travelled,{
        overview:['route','vacate','inbound','cross'].includes(t.phase), leg:t.leg || manual?.leg,
        cleared, liningUp:t.phase==='holdShort' || t.driver?.lineUp,
      });
    }
    if (['connect', 'unload', 'empty', 'refuel', 'load'].includes(t.phase))
      extra = t.planned ? $t('Hızlı yükle → çekici') : t.arrival ? $t('Çekiciye geç') : $t('Hizmeti atla');
    if (['docking','unload','unloading','empty','refuel','load','loading','loaded'].includes(t.phase))
      status = connections(t, f, kind);
    switch (t.phase) {
      case 'taxi': {
        status = $t('Taksi → park → motorları durdur');
        if (g.lined && nearStand) {
          if (g.ready || g.left < .4) status = $t('Yer ekibi · DUR');
          else if (!g.near && f.groundSpeed <= 4 && !f.reverserCmd) status = $t('Yer ekibi · Yavaş ilerle');
        }
        label = g.ready ? $t('Durma noktasındasın') : $t('Durma çizgisine yaklaş');
        if (!nearStand) {
          label=$t('Park yerine taksi');
          const diff=((g.bearing-g.p.h+540)%360)-180;
          const side=Math.abs(diff)<8 ? $t('önünde', 'side') : Math.abs(diff)>150 ? $t('arkanda', 'side') : diff>0?$t('sağında', 'side'):$t('solunda', 'side');
          line=fmtInt(g.distance)+$t(' m · Park ')+side+' · '+bearing({...g.p,h:g.bearing});
          if(f.reverserCmd)note=$t`${stow} ${brake} ile yavaşla.`;
          else if(t.canPlanIn?.()) {
            if(f.throttle>=.05 || f.groundSpeed>5.5)note=$t`${idle}. Otomatik taksi için ${brake} ile 10 kt altına yavaşla.`;
            else {
              action=$t('Otomatik taksiyi hazırla');op='planIn';
              note=t.inboundHint || (f.parkingBrake && f.groundSpeed<.3
                ? $t('Park freni çekili. Taksi yolunu kontrol et, ardından izin iste.')
                : $t('Kontrol sende. Otomatik taksiyi seçince uçak durur ve yolu kontrol eder.'));
            }
          } else if(t.inboundHint != null) {
            // A previously requested route disappeared. Its clearance cannot carry over.
            label=$t('Taksi hattı değişti');
            note=$t('Dur. Şu an yeni izin alınamıyor.');
          } else {
            label=$t('Elle taksi');
            const stopped=f.groundSpeed<.25 && f.throttle<.05;
            note=$t`Otomatik taksi yolu yok. Taksi çizgilerini izle. ${stopped ? power : $t`${steer} dön, ${brake} ile frenle.`}`;
          }
          if(manual && !f.reverserCmd) {
            const left=Math.max(0,manual.leg.goal-manual.travelled);
            label=$t('Elle taksi');
            line=fmtInt(left)+' m · '+(toHold ? manual.leg.short ? $t`${manual.leg.short.ident} önü` : $t('Bekleme noktası') : $t`Kapı ${s.ref}`);
            status=left>=30 && f.groundSpeed<.25 && f.throttle<.05 ? power : $t('Kontrol sende');
            note=toHold && left<30 ? $t`${idle}, ${brake} ile dur. Devam için yeni izin iste.` :
              $t`Yeşil hattı izle. ${steer} dön, turuncu çizgide ${brake} ile dur.`;
            if(toHold && left<5 && action)action=$t('Sonraki izni hazırla');
          } else if (!manual && t.inboundHint!=null) status=$t('Kontrol sende · Hareket izni yok');
        }
        else if (f.reverserCmd) note = stow;
        else if (g.left < -2.5) { label = $t('Çizgiyi geçtin'); note = $t('Frenle. Yeniden hizalanmak için açık alana dön.'); }
        else if (!g.lined) note = $t`${Math.abs(g.right) > 0.5 ? $t`Çizgi ${fmtDec(Math.abs(g.right))} m ${g.right > 0 ? $t('sağda', 'side') : $t('solda', 'side')}. ` : ''}Yönün ${bearing(g.p)}. ${steer} hizalan.`;
        else if (g.ready) { action = f.parkingBrake ? $t('Parkı onayla') : $t('Park frenini çek'); note = f.parkingBrake ? $t('Uçak sabit. Yer hizmetlerine geçebilirsin.') : $t('Uçağı sabitlemek için panelden park frenini çek.'); }
        else if (f.groundSpeed > 4 || g.near) { label = $t`Frenle · ${brake}`; note = $t`${idle}. Turuncu çizgide dur.`; }
        else note = $t`${power} ${brake} ile yavaşla.${key===2?$t(' Hizalanınca durma desteği devrede.'):''}`;
        if (!line) line = $t`${g.lined ? fmtDec(Math.abs(g.left)) : fmtInt(g.distance)} m · Park yönü ${bearing(s)}`;
        if (nearStand && !g.ready && f.groundSpeed < 0.25 && g.lined && g.left > 2.5 && !f.reverserCmd) {
          action = $t`Taksi gazı · %${key * 10}`; op = 'throttle';
        }
        break;
      }
      case 'brakeIn':
        label=$t('Otomatik frenleme');line=$t('Taksiye hazırlık');
        note=$t('Durunca park freni çekilir ve yol kontrol edilir.');break;
      case 'vacate':
        label=$t`Pist ${t.lane.end?.ident || '—'} · Çıkış`;
        line=fmtInt(t.remaining)+' m · '+(t.lane.turn==='left'?$t('Sol çıkış'):t.lane.turn==='right'?$t('Sağ çıkış'):$t('Yön belirsiz'));
        note=$t`Otomatik takside uçak ${t.leg.via.length ? $t`${t.leg.via.map(r=>r?.ident).join($t(' ve '))} geçişinden sonra ` : ''}${stopAt}`;
        action=$t('Pisti terk et');op='autoIn';break;
      case 'cross':
        label=$t`Pist ${t.leg.strip?.ident || '—'} · Geçiş`;
        line=$t`${fmtInt(t.remaining)} m · Park freni çekili`;
        note=$t`Otomatik takside uçak pisti geçer, ${stopAt}`;
        action=$t('Pisti geç');op='autoIn';break;
      case 'inbound':
        label=$t`Kapıya taksi · ${s.ref}`;
        line=$t`${fmtInt(t.remaining)} m · Park freni çekili`;
        note=$t`Otomatik takside uçak ${short ? stopAt : $t('park çizgisinde durur.')}`;
        action=t.leg.short?$t('Bekleme noktasına git'):$t('Kapıya otomatik taksi');op='autoIn';break;
      case 'parked':
        label = $t('Park freni çekili'); action = $t('Motorları durdur');
        note = $t('Yer ekibi motorların durmasını bekliyor.');
        status = $t`${kind} ve bagaj aracı`; break;
      case 'rundown':
        label = $t('Motorlar yavaşlıyor');
        note = $t('Her iki motorun N1 değeri %5 veya altına inince ekip yanaşabilir.'); break;
      case 'connect':
        label=t.arrival?$t('Park tamamlandı'):t.planned?$t('Uçuş hazırlığı'):$t('Yer hizmetleri');
        action=$t`${kind} ve bagaj aracı çağır`;
        note=t.planned?$t`Hedef · ${fmtInt(t.fuelTarget)} kg yakıt ve ${t.count} bagaj.`:
          t.arrival?$t('İstersen bagajı indirmek için ekibi çağır.'):'';
        status = $t('Motorlar kapalı · Ekip çağrılmadı');
        break;
      case 'docking':
        label = t.carts===1 ? $t('Ekip yerinde') : $t('Ekip çağrıldı');
        note = t.carts===1 ? $t('Bağlantılar hazırlanıyor.') : $t('Bagaj aracı yanaşıyor. Park frenini çekili tut.'); break;
      case 'unload':
        label = $t('Bagaj indirilebilir');
        if (f.visual?.doors && !f.visual.doors.AFT) note = $t('Bagaj bandı görünmüyor. İşleme devam edebilirsin.');
        line = bags + ' · ' + fmtInt(t.bags * BAG) + ' kg'; action = $t('Bagajı indir'); break;
      case 'unloading': case 'loading': {
        const loading = t.phase==='loading';
        label = loading ? $t('Bagaj yükleniyor') : $t('Bagaj indiriliyor');
        line = $t`Uçakta ${bags}`;
        note = $t`${loading ? $t('Araç → uçak') : $t('Uçak → araç')} · ${loading ? t.count-t.bags : t.bags} bagaj kaldı`;
        break;
      }
      case 'empty':
        label = t.planned?$t('Yer hizmetleri hazır'):$t('Bagaj indirildi');
        if (taking) {
          action = t.fuelTarget-f.fuel < .5 ? $t('Yakıtı tamamla') : $t`Yakıt al · +${fmtInt(t.fuelTarget - f.fuel)} kg`;
          if (t.planned) note = $t`Hedef · ${fmtInt(t.fuelTarget)} kg yakıt.`;
          else { extra = $t('Yakıtı atla'); other = 'noFuel'; }
        }
        else { action = $t('Yüklemeye geç'); note = $t('Yakıt ikmali gerekmiyor.'); }
        if (t.arrival) {
          label = $t('Park tamamlandı');
          note = $t('Bagaj indirildi. İstersen yeni uçuşa hazırlan.');
        }
        break;
      case 'refuel':
        label = t.progress < 1/3 ? $t('Tanker yanaşıyor') : t.progress > 2/3 ? $t('Tanker ayrılıyor') : $t('Yakıt alınıyor');
        note = t.tanker === 1 ? transferHint(t.fuelTarget, sampledFuel ?? f.fuel, t.count) :
          t.progress < 1/3 ? $t('Hortum bağlanınca ikmal başlar.') :
          t.count ? $t('Tanker ayrılınca bagaj yüklemeyi başlat.') : $t('İkmal bitti. Tankerin ayrılmasını bekle.');
        break;
      case 'load':
        if (last === 'refuel') refueled = true;
        label = refueled ? $t('Yakıt ikmali tamam') : $t('Yüklemeye hazır');
        action = t.count ? $t('Bagajı yükle') : $t('Devam et');
        note = (refueled ? $t('Tanker ayrıldı.') : taking ? $t('Yakıt ikmali atlandı.') : $t('İkmal gerekmiyor.')) +
          (t.count ? $t` ${t.count} bagaj hazır · Yaklaşık ${Math.round(transferSeconds(t.count))} sn` : ''); break;
      case 'loaded':
        label = $t('Yükleme tamam'); action = $t('Araçları gönder');
        note = $t`${t.count ? $t`${bags} uçakta. ` : ''}Araçları gönderince kapılar otomatik kapanır.`; break;
      case 'disconnect':
        if (t.aborting) {
          label = $t('Hizmet durduruluyor');
          note = $t('İptal alındı. Araçların ayrılmasını bekle.');
        } else if (t.dock || t.tanker) {
          label = t.dock===1 ? $t('Kapılar kapanıyor') : $t('Araçlar ayrılıyor');
          note = $t('Araçlar ayrılınca çekici bağlanır.');
        } else {
          label = t.planned ? $t('Yükleme tamam') : $t('Çekici hazırlanıyor');
          note = $t('Park frenini çekili tut.');
        }
        if (t.count) status = $t`Uçakta ${bags}`;
        break;
      case 'hook':
        label = $t('Çekici bağlanıyor');
        note = $t('Kapılar kapalı. Park frenini çekili tut.');
        if (t.count) status = $t`Uçakta ${bags}`;
        break;
      case 'push':
        label = approved ? $t('Geri itmeye hazır') : t.replanned ? $t('Çıkış değişti') : $t('Çekici bağlı');
        line=t.path ? fmtInt(t.path.length)+$t(' m · Burun ')+bearing(t.path.exit) : $t('Çıkış kontrol edilecek');
        note=!t.path ? $t('Geri itme yolu henüz açık değil.') : approved ?
          (t.alternate ? $t('Yön değişirse bu izin geçersiz olur.') : $t('Çekici bağlı. Başlatınca park freni çözülür.')) :
          $t('Yer ekibi hazır. Teyitten sonra geri itmeyi sen başlatırsın.');
        action = t.path ? $t('Freni bırak ve geri it') : $t('Geri itme yolunu kontrol et'); break;
      case 'towing':
        label = Math.abs(t.towAngle)>.025 ? $t('Çekici dönüyor') : $t('Geri itiliyor');
        note = $t`${exit} · Yön ve fren çekicide. Gaz verme.`; break;
      case 'unhook':
        label = $t('Çekici ayrılıyor');
        line = f.parkingBrake ? $t('Park freni çekili') : $t('Park freni bırakıldı');
        note = t.reason || (t.aborting ? $t('Geri itme iptal edildi.') : $t('Geri itme tamam. Çekicinin ayrılmasını bekle.'));
        break;
      case 'starting': label=$t('Motorlar başlatılıyor'); note=$t('Rölanti bekleniyor. Park freni çekili.'); break;
      case 'start': label = t.aborting?$t('Hizmet iptal edildi'):$t('Geri itme tamam'); line=t.aborting?$t('Araçlar uzaklaştı'):exit; note=t.aborting?$t('Park freni çekili.'):$t('Çekici ayrıldı. Park freni çekili.'); action = $t('Motorları çalıştır'); break;
      case 'route':
        if(automatic) {
          label=$t('Pist ')+runway+$t(' · Taksi')+(entry ? ' · '+entry.name : '');
          line=limit+' · '+fmtInt(t.remaining)+' m';
          note=$t`Otomatik takside uçak ${short || runway} önünde durur. Piste giriş ayrı izin gerektirir.`;
          action=$t('Otomatik taksiyi başlat');op='autoTaxi';
          if(route){extra=$t`${route.name} rotasını kur`;other='route';}
          break;
        }
        label = $t('Elle taksiye geçiş');
        line = f.parkingBrake ? $t('Park freni çekili') : $t('Park freni bırakıldı');
        note = $t`Otomatik taksi yolu yok. Kontrolü alınca ${power}`;
        action = $t('Serbest taksiye geç');
        status = $t`${steer} dön, ${brake} ile dur.`;
        if (route) { extra = $t`${route.name} rotasını kur`; other = 'route'; }
        break;
      case 'taxiOut': case 'lineUp': case 'taxiIn':
        label=t.leg ? ({vacate:$t`${runway} terk ediliyor`,cross:$t`${runway} geçiliyor`,inbound:$t('Kapıya taksi'),route:$t('Otomatik taksi')}[t.leg.phase]) :
          t.phase==='taxiOut'?$t('Otomatik taksi'):$t`Pist ${runway} · Giriş`;
        line=limit+' · '+fmtInt(t.remaining)+' m';
        if(t.driver.reason) {
          label=$t('Fren yapılıyor');
          note=$t('Durunca park freni çekilir. Devralınca fren sende.');
        } else {
          note=$t('Otomatik taksi etkin. Durunca park freni çekilir. Devralınca fren sende.');
          status=$t`${keys.label('yaw')} ile dönerek, ${brake} ile frenleyerek veya gaz vererek devral.`;
          action=$t('Dur');op='stop';
        }
        break;
      case 'taxiStop':
        label=$t('Taksi durdu');line=limit+' · '+fmtInt(t.remaining)+' m';
        step=$t('DUR · Park freni çekili');
        if(!t.driver.blocked){
          action=$t('Taksiye devam et');op='resume';
          note=$t('Park freni çekili. Devam edince çözülür, devralınca çekili kalır.');
        } else note=$t`${t.driver.reason}. Park freni çekili. Yolu kontrol et.`;
        break;
      case 'holdShort':
        label=$t('Pist ')+runway+$t(' · Bekleme');
        line=remainingRun || $t`${course ? course+' · ' : ''}Park freni çekili`;
        note=approved ? $t('Piste giriş iznin var. Uçak otomatik hizalanır. Kalkış izni yok.')
          : $t('Çizgide dur. Kulenin piste giriş iznini bekle.');
        step=approved ? $t('Hizalan · Sonra kalkış izni iste') : $t('DUR · Piste giriş iznini bekle');
        action=$t('Piste gir ve hizalan');op='lineUp';break;
      case 'ready':
        label=$t`Pist ${runway} · Hizalandın`;
        line=remainingRun || $t`${course ? course+' · ' : ''}Park freni çekili`;
        note=approved ? $t('Kalkış iznin var. Kontrolü alınca gazı sen ver.') : $t('Gaz verme. Kalkış için ayrı izin gerek.');
        step=approved ? $t('Kalkış iznin var · Kontrolü al') : $t('DUR · Kalkış iznini bekle');
        action=$t('Kalkış kontrolünü al');op='depart';break;
    }
    const hold = serviceHold(t, f);
    if (hold) {
      strip.update({});
      label = $t('Yer ekibi bekliyor');
      note = hold;
      action = extra = status = '';
      direction.hidden = true;
    } else if(strip.update(t,keys.kb))action='';
    else if(!approved && (['autoIn','autoTaxi','lineUp','depart'].includes(op) || (t.phase==='push' && t.path?.exit))) {
      action='';
      step=$t('DUR · İzin alınamıyor');
      note=$t('İzin alınamıyor. Park frenini çekili tut.');
    }
    // The existing location card remains useful with the F8 panel folded.
    let place=stand.textContent;
    if (runway) place=airport+$t(' · Pist ')+runway+(course?' · '+course:'');
    else if (departure && t.path.exit) place=$t`${airport} · Çıkış yönü ${bearing(t.path.exit)}`;
    if (hold) step=label;
    else if (t.atc && !approved) {
      const {stage,action}=t.atc;
      if (stage==='idle' || stage==='reply') {
        step=stage==='reply' ? $t('DUR · İzni tekrar et') : (runway ? $t('DUR · ') : '')+action;
      } else if (stage==='reading') step=$t('DUR · Teyit iletiliyor');
      else step ??= $t('DUR · İzin bekleniyor');
    } else if (moving) step=t.driver?.reason ? $t('Fren yapılıyor') : line;
    else if (taxi) step=g.ready ? $t('DUR · Park çizgisi') : line;
    else if (approved) step ??= action;
    if (root.hidden && keys.kb && (action || ['idle','reply'].includes(t.atc?.stage)))
      step=(step || label)+$t(' · Panel F8');
    hud.setGroundInfo?.(place, step || label);
    watch.hidden = taxi || automatic;
    shortcuts.hidden = !keys.kb || taxi || automatic || freeTaxi || t.phase==='push';
    const taxiPlan=t.atc && ['route','vacate','inbound','cross'].includes(t.phase);
    if (taxiPlan) status=approved ? $t('Yeşil hat · İzinli bölüm') : $t('Turuncu hat · Taksi planı');
    itinerary.classList.toggle('drive',automatic);
    itinerary.classList.toggle('preview',!!taxiPlan && !approved);
    write(itinerary,status); itinerary.hidden=!status;
    trip = t;
    liveData = line == null;
    if (!liveData) write(data, line);
    write(title, label); write(hint, note); hint.hidden = !note;
    if (last !== t.phase || !hud.onGroundDisplay || hud.mode === 'off') instruments(f);
    track.hidden = !t.progress && !['docking','refuel','unloading','loading','disconnect','hook','towing','unhook','starting'].includes(t.phase);
    bar.style.transform = 'scaleX(' + t.progress + ')';
    primary.hidden = !action; write(primary, action);
    serviceKey(primary,keys.kb && !!action && op==='next' && jobs.has(t.phase));
    end.hidden = !canEndAtGate(t, f);
    if (last !== t.phase) {
      const parked = t.arrival && t.phase === 'empty';
      card.classList.toggle('push',t.phase==='push');
      card.classList.toggle('towing',t.phase==='towing');
      card.classList.toggle('service',!taxi && !automatic && !departurePhase);
      // Keep the visual and keyboard order together as the primary action changes.
      card.insertBefore(end, parked ? primary : itinerary);
      primary.className = parked ? 'watch' : 'primary';
      end.className = parked ? 'primary' : 'watch';
    }
    alt.hidden = !extra; write(alt, extra);
    alt.title = other==='route' ? $t('Rotayı kur ve taksi kontrolünü al.') :
      t.planned && other==='skip' ? $t('Planlanan yakıtı ve bagajı hemen yükle, çekiciye geç.') : '';
    close.hidden=freeTaxi || !!t.aborting || t.phase==='starting' || (t.phase==='ready' && !!t.atc?.cleared);
    close.dataset.op=automatic?'manual':'cancel';
    close.title=t.phase==='brakeIn' ? $t('Yön veya gazla da devralabilirsin.') :
      moving ? $t('Yön, fren veya gazla da devralabilirsin.') : '';
    write(close,automatic?$t('Kontrolü devral'):
      t.phase==='loaded' ? $t('İptal · Yük kalır, çekici gelmez') : $t('İptal'));
    if (last !== t.phase || primary.dataset.op !== op || alt.dataset.op!==other) {
      if (last !== t.phase) card.scrollTop = 0;
      primary.dataset.op = op; alt.dataset.op = other; last = t.phase;
    }
  }
  // Read the band between the side card and instruments once per
  // short keyboard layout. Moving the camera must not flush layout.
  let band;
  function cameraBand(){
    const w=globalThis.innerWidth,h=globalThis.innerHeight;
    if(root.hidden || card.hidden || !(w>=480 && w<960 && w>h && h<520) || !controls().kb)return;
    const compact=hud.element.classList.contains('gkh-compact');
    if(band && w===band.w && h===band.h && compact===band.compact && last===band.phase)return band;
    const left=card.getBoundingClientRect().right;
    if(!left)return;
    const tape=hud.element.querySelectorAll('.gkh-tape')[1];
    const gauge=hud.element.querySelector('.gkh-sys');
    const right=tape?.getBoundingClientRect().left || w;
    const bottom=gauge?.getBoundingClientRect().top || h;
    return band={w,h,left,right,bottom,compact,phase:last};
  }
  reset(false);
  return { reset, begin, update, returnToRunway,caption:show,cameraBand,
    service(){
      if(root.hidden || !controls().kb)return false;
      const b=trip ? primary : rejoin;
      if(b.hidden || b.disabled || b.parentNode.hidden || !b.getAttribute('aria-keyshortcuts'))return false;
      // The host can advance between an instrument update and this key.
      // Never apply a previous label to pushback, engine start or taxi.
      if(trip && (last!==trip.phase || !jobs.has(last) || b.dataset.op!=='next'))return false;
      act(b.dataset.op);
      return true;
    },
    transmit(){return !root.hidden && !card.hidden && strip.transmit();},
    toggle(){root.hidden=!root.hidden;placeCaption();},
    watching(on){
      watch.setAttribute('aria-pressed',String(on));
      write(watch,on?$t('Uçuş kamerasına dön'):cameraAction);
    },
    setCab(cab) { bridge=!!cab; } };
}

// A north-up overview. Marking the chart asks the same airport directory
// as typing a name. Only the menu commits the pair to the flight grid.
import { $t, LOCALE } from '../i18n/index.js';
import { el, clamp } from './util.js';
import { injectCSS } from './styles.js';
import { loadCode } from '../core/load-code.js';
import { nearbyFields, precise, searchAirports } from '../maps/world/catalog.js';
import { advance, bearing, deltaLon, distanceM } from '../maps/world-airports/geo.js';

const css = `
.gkwp{width:min(1080px,96vw);max-width:none;max-height:96dvh;margin:auto;padding:0;background:#0b1725;color:#f1f7fc;border:1px solid #35465b;border-radius:18px;font:600 14px var(--gk-sans);box-shadow:0 20px 100px #0009;color-scheme:dark}
.gkwp::backdrop{background:#020b16bb;backdrop-filter:blur(6px)}
.gkwp *{box-sizing:border-box}
.gkwp header,.gkwp footer,.gkwp-route,.gkwp-tools{display:flex;align-items:center;gap:10px}
.gkwp header,.gkwp footer{padding:14px 20px}
.gkwp header{justify-content:space-between}
.gkwp h2{font:800 23px var(--gk-sans);margin:0;letter-spacing:-.5px}
.gkwp button,.gkwp input,.gkwp output{font:inherit;color:inherit}
.gkwp button,.gkwp input{cursor:pointer;min-height:42px;background:#132437;border:1px solid #35465b;border-radius:9px;padding:8px 14px;touch-action:manipulation}
.gkwp button:hover{border-color:#89e5d4}.gkwp :focus-visible{outline:2px solid #fff;outline-offset:-3px}
.gkwp button:disabled{opacity:.5;cursor:wait}
.gkwp-route{padding:0 20px 14px}
.gkwp-route .gkwp-stop{display:grid;gap:3px;flex:1;min-width:0;text-align:left}
.gkwp-stop small,.gkwp output{color:#89e5d4;font:700 12px var(--gk-mono);letter-spacing:.6px}
.gkwp-stop:last-child small{color:#ffad76}
.gkwp-stop span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.gkwp .gkwp-stop[aria-pressed=true]{border-color:#89e5d4;background:#15323b}
.gkwp .gkwp-stop:last-child[aria-pressed=true]{border-color:#ffad76;background:#322629}
.gkwp-chart{position:relative;isolation:isolate}
.gkwp canvas{display:block;width:100%;height:clamp(230px,54vh,526px);touch-action:none;cursor:crosshair;background:#132437}
.gkwp-tools{position:absolute;bottom:12px;right:12px;gap:4px}
.gkwp-tools button,.gkwp header button,.gkwp-route button:not(.gkwp-stop){font-size:21px;padding:0;min-width:42px}
.gkwp-find{position:relative;z-index:2;margin-left:auto;width:min(350px,47%);border-radius:10px;box-shadow:0 3px 16px #06142755}
.gkwp-find input{cursor:text;width:100%}.gkwp-find input::placeholder{color:#aebdd1}.gkwp-find div{position:absolute;top:100%;width:100%;max-height:50dvh;overflow:auto;box-shadow:0 12px 24px #0005}
.gkwp-find button{width:100%;text-align:left;border-radius:0;border-width:0 0 1px;font-size:13px}
.gkwp-find button:hover{background:#214056}
.gkwp footer p{margin:0;flex:1;color:#bfd1e2;font-size:13px}
.gkwp .gkwp-apply{background:#89e5d4;color:#0b1725;font-weight:800;border:0}
@media(max-width:650px),(max-height:570px){
 .gkwp{font-size:12px;border-radius:12px}.gkwp header,.gkwp footer{padding:6px 10px}.gkwp-route{padding:0 10px 6px;gap:5px}
 .gkwp h2{font-size:17px}.gkwp button{padding:6px 9px}.gkwp footer{flex-wrap:wrap;gap:6px}
 .gkwp footer p{font-size:11px}.gkwp canvas{height:max(180px,calc(94dvh - 190px))}
 .gkwp-find{width:min(265px,45%)}.gkwp input{font-size:16px}
}`;

export function chartFrame(width, height, zoom, center) {
  const scale = Math.max(width / 360, height / 180) * zoom;
  const limit = Math.max(0, 90 - height / (2 * scale));
  const lat = clamp(center.lat, -limit, limit);
  return {
    scale, lat,
    project: (p) => [width / 2 + deltaLon(p.lon, center.lon) * scale, height / 2 + (lat - p.lat) * scale],
    point: (x, y) => ({ lon: deltaLon(center.lon + (x - width / 2) / scale, 0), lat: clamp(lat - (y - height / 2) / scale, -90, 90) }),
  };
}
export function routePoints(a, b) {
  const d = distanceM(a, b), course = bearing(a, b);
  return Array.from({ length: 161 }, (_, i) => advance(a, course, d * i / 160));
}

export function planWorld(from, to) {
  injectCSS('world-planner', css);
  const sheet = el('dialog', 'gkwp', document.body);
  const title = el('header', '', sheet);
  const h = el('h2', '', title, $t('Dünya · Uçuş planı'));
  h.id = 'gkwp-title'; sheet.setAttribute('aria-labelledby', h.id);
  function button(parent, text, label, click, cls = '') {
    const b = el('button', cls, parent, text);
    b.type = 'button'; b.onclick = click;
    if (label) { b.title = label; b.setAttribute('aria-label', label); }
    return b;
  }
  button(title, '×', $t('Kapat'), () => sheet.close());
  const route = el('div', 'gkwp-route', sheet), pair = [from, to];
  let side = 0, version = 0, timer, answer, towns = [], zoom = 1, frame;
  const center = { lon: 0, lat: 18 };
  const stops = [$t('Kalkış', 'departure'), $t('Varış')].map((label, i) => {
    if (i) button(route, '⇄', $t('Kalkış ve varışı değiştir'), () => { if (pair[1]) { pair.reverse(); select(side); } });
    const b = button(route, '', null, () => select(i), 'gkwp-stop');
    el('small', '', b, label);
    return { b, text: el('span', '', b) };
  });
  const chart = el('div', 'gkwp-chart', sheet), canvas = el('canvas', '', chart);
  const ctx = canvas.getContext('2d'), image = new Image();
  canvas.setAttribute('aria-label', $t('Dünya haritası'));
  const tools = el('div', 'gkwp-tools', chart);
  button(tools, '−', $t('Uzaklaştır'), () => magnify(.5));
  button(tools, '⊙', $t('Dünya haritası'), () => { zoom = 1; center.lon = 0; center.lat = 18; paint(); });
  button(tools, '+', $t('Yakınlaştır'), () => magnify(2));
  const find = el('div', 'gkwp-find', chart), search = el('input', '', find), results = el('div', '', find);
  title.insertBefore(find, title.lastElementChild);
  search.type = 'search'; search.maxLength = 64; search.autocomplete = 'off';
  search.placeholder = $t('Şehir veya meydan ara'); search.setAttribute('aria-label', search.placeholder);
  const footer = el('footer', '', sheet), note = el('p', '', footer), distance = el('output', '', footer);
  note.setAttribute('role', 'status');
  const clear = button(footer, $t('Varışı sil'), '', () => { pair[1] = null; select(1); });
  const apply = button(footer, $t('Rotayı kullan'), '', () => { answer = pair; sheet.close(); }, 'gkwp-apply');
  function reset() { ++version; clearTimeout(timer); results.replaceChildren(); search.value = ''; apply.disabled = false; }
  function select(i) {
    reset(); side = i;
    stops.forEach(({ b, text }, k) => {
      b.setAttribute('aria-pressed', String(k === side));
      const a = pair[k]; text.textContent = a ? a.id + ' · ' + a.name : $t('Haritadan seç');
    });
    clear.hidden = !pair[1]; route.children[1].disabled = !pair[1];
    distance.textContent = pair[1] ? Math.round(distanceM(...pair) / 1000).toLocaleString(LOCALE) + ' km' : '';
    note.textContent = i ? $t('Varış için haritaya dokun veya meydan ara.') : $t('Kalkış için haritaya dokun veya meydan ara.');
    paint();
  }
  function pick(f) {
    if (pair[1-side]?.id === f.id) { note.textContent = $t('Kalkış ve varış farklı olmalı.'); return; }
    pair[side] = f;
    const [x, y] = frame.project(f);
    if (x < 0 || x > canvas.clientWidth || y < 0 || y > canvas.clientHeight) Object.assign(center, { lat: f.lat, lon: f.lon });
    select(1);
  }
  async function lookup(point, q = '') {
    const ticket = ++version;
    note.textContent = $t('Meydanlar aranıyor…'); apply.disabled = true;
    try {
      const fields = point ? await nearbyFields(point, Math.min(450, Math.max(35, 1600 / frame.scale))) : await searchAirports(q);
      if (ticket !== version) return;
      const usable = fields.filter(f => f.runways.some(r => r.aIdent && r.bIdent && precise(f, r)));
      if (point) usable.sort((a, b) => (a.distanceM - b.distanceM) + (a.type === 'large_airport' ? -35000 : 0) - (b.type === 'large_airport' ? -35000 : 0));
      results.replaceChildren();
      for (const f of usable.slice(0, 6)) button(results, f.id + ' · ' + f.name, '', () => pick(f));
      if (point && usable.length) {
        const first = usable.find(f => f.id !== pair[1-side]?.id);
        if (first) { pick(first); return; }
      }
      note.textContent = usable.length ? $t('Bir meydan seç.') : $t('Meydan bulunamadı');
    } catch { if (ticket === version) note.textContent = $t('Arama yapılamadı. Tekrar dene.'); }
    finally { if (ticket === version) apply.disabled = false; }
  }
  search.oninput = () => {
    ++version; results.replaceChildren(); clearTimeout(timer); apply.disabled = false;
    const q = search.value.trim();
    if (q.length >= 2) timer = setTimeout(() => lookup(null, q), 180);
    else note.textContent = $t('Şehir veya meydan ara');
  };
  search.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); results.firstElementChild?.click(); } };
  function paint() {
    if (!sheet.open) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    frame = chartFrame(w, h, zoom, center); center.lat = frame.lat;
    const s = frame.scale, span = 360*s;
    ctx.fillStyle = '#0b1725'; ctx.fillRect(0, 0, w, h);
    if (image.naturalWidth) {
      ctx.globalAlpha = .72;
      const left = w/2 - (center.lon+180)*s, top = h/2 + (frame.lat-90)*s;
      for (let k=-1; k<=1; k++) ctx.drawImage(image, left + k*span, top, span, span/2);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#061d3890'; ctx.fillRect(0,0,w,h);
    const step = zoom < 2 ? 30 : zoom < 5 ? 15 : 5;
    ctx.strokeStyle = '#c2edf524'; ctx.lineWidth = 1; ctx.beginPath();
    for (let i=-180;i<180;i+=step) {
      const [x,y] = frame.project({lon:i,lat:i});
      ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.moveTo(0,y);ctx.lineTo(w,y);
    }
    ctx.stroke();
    const boxes = [];
    function marker(p, name, color, primary) {
      const [x,y] = frame.project(p);
      if (x<0 || x>w || y<0 || y>h) return;
      ctx.font = primary ? 'bold 14px monospace' : '600 12px system-ui';
      const width = ctx.measureText(name).width + 12, tx = clamp(x - width/2, 1, w-width-1), ty = y < 36 ? y+12 : y-32;
      if (!primary && boxes.some(([a,b,c]) => tx < c+10 && tx+width > a-10 && Math.abs(ty-b)<38)) return;
      boxes.push([tx,ty,tx+width]);
      ctx.fillStyle = color; ctx.strokeStyle = '#0b1725'; ctx.lineWidth = 2;
      ctx.beginPath();ctx.arc(x,y,primary?6:3,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle = primary ? color : '#0615209c'; ctx.fillRect(tx,ty,width,21);
      ctx.fillStyle = primary ? '#0b1725' : '#f1f7fc'; ctx.fillText(name,tx+6,ty+15);
    }
    if (pair[1]) {
      ctx.beginPath(); let prev;
      for (const p of routePoints(...pair)) {
        const [x,y] = frame.project(p);
        if (prev == null || Math.abs(x-prev) > span/2) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        prev = x;
      }
      ctx.strokeStyle = '#102033';ctx.lineWidth = 5;ctx.stroke();
      ctx.strokeStyle = '#ffad76';ctx.lineWidth = 2.5;ctx.stroke();
    }
    marker(pair[0],pair[0].id,'#89e5d4',true);
    if (pair[1]) marker(pair[1],pair[1].id,'#ffad76',true);
    for (const town of towns) { if (town.rank > 1 + Math.floor(Math.log2(zoom))) break; marker(town,town.shown,'#fff',false); }
  }
  function magnify(factor, x=canvas.clientWidth/2, y=canvas.clientHeight/2) {
    const p = frame.point(x,y);
    zoom = clamp(zoom * factor,1,32);
    const after = chartFrame(canvas.clientWidth, canvas.clientHeight, zoom, center).point(x,y);
    center.lon = deltaLon(center.lon+p.lon-after.lon,0); center.lat += p.lat-after.lat; paint();
  }
  canvas.onwheel = e => { e.preventDefault(); magnify(e.deltaY<0?1.35:1/1.35,e.offsetX,e.offsetY); };
  let drag;
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x:e.clientX, y:e.clientY, ...center };
  };
  canvas.onpointermove = e => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved = true; center.lon = deltaLon(drag.lon-dx/frame.scale,0); center.lat = drag.lat+dy/frame.scale; paint();
  };
  canvas.onpointercancel = () => { drag = null; };
  canvas.onpointerup = e => {
    if (!drag || !e.isPrimary) return;
    if (!drag.moved) { reset(); lookup(frame.point(e.offsetX,e.offsetY)); }
    drag = null;
  };
  return new Promise(resolve => {
    const resize = new ResizeObserver(paint);
    sheet.onclose = () => { reset(); resize.disconnect(); sheet.remove(); resolve(answer); };
    sheet.showModal(); select(0); resize.observe(canvas);
    image.onload = paint; image.src = globalThis.irtifaEarth || '/js/dunya-2712-v1/earth.webp';
    loadCode(() => import('../maps/world/chart-cities.js')).then(({townsNear}) => {
      const degrees = { inv: () => ({lat:0,lon:0}), fwd:(lon,lat)=>[lon,lat] };
      towns = townsNear(degrees,0,0,21000000,6).map(t=>({ ...t, lon:t.x, lat:-t.z }));
      paint();
    }).catch(() => {});
  });
}

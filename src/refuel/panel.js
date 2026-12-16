import { Vector3, Quaternion } from 'three';
import { HOLD_TIME } from './meeting.js';

const CSS = `
.gkrf { position:absolute; inset:0; pointer-events:none; font-family:var(--gk-sans,system-ui,sans-serif);
  color:#f5fbff; --rf-accent:#68dfec; --rf-safe:env(safe-area-inset-right,0px); }
.gkrf[hidden], .gkrf [hidden] { display:none!important }
.gkrf button { position:absolute; top:calc(250px * var(--ps,1)); right:calc(14px * var(--ps,1));
  display:flex; align-items:center; gap:9px; border-radius:12px; padding:9px 11px;
  color:inherit; border:1px solid #a9def04f; background:linear-gradient(116deg,#122b3ce8,#071422eb);
  box-shadow:0 3px 12px #00102642,inset 0 1px #fff1; font:650 13px/1.3 var(--gk-sans,system-ui,sans-serif);
  pointer-events:auto; cursor:pointer; touch-action:none; user-select:none; -webkit-tap-highlight-color:transparent }
.gkrf button:hover, .gkrf button:focus-visible { border-color:var(--rf-accent); outline:none }
.gkrf button svg { flex:none; width:18px; height:18px; color:var(--rf-accent) }
.gkrf kbd { font:700 10.5px/1.45 var(--gk-mono,monospace); padding:1px 5px; border-radius:5px;
  color:#d8ebf6; background:#47607150; border:1px solid #dceaff36 }
.gkrf .rf-hit { display:none }
.gkrf.active button { padding:11px 12px 13px; min-width:195px; text-align:left; gap:10px; overflow:hidden }
.gkrf.active button svg { display:none }
.gkrf.active button .rf-hit { display:block; font-size:19px; font-weight:400; color:#d5e1ed; margin-left:auto }
.gkrf.active .rf-title { color:var(--rf-accent); font-size:11px; letter-spacing:.065em; font-variant-numeric:tabular-nums }
.gkrf .rf-detail { font-size:12px; font-weight:550; display:block; margin-top:3px; color:#edf7ff }
.gkrf .rf-meter { position:absolute; inset:auto 0 0; height:4px; background:#e0fcff19 }
.gkrf .rf-meter i { display:block; height:100%; background:var(--rf-accent); transform-origin:left }
.gkrf.locked { --rf-accent:#77ffd2 }
.gkrf .rf-pin { position:absolute; left:0; top:0; width:0; height:0; color:var(--rf-accent); will-change:transform }
.gkrf .rf-arrow { display:block; width:16px; height:16px; position:absolute; top:-8px; left:-8px;
  border:2px solid currentColor; box-shadow:0 0 4px #02182b, inset 0 0 3px #02182b;
  border-radius:4px; transform:rotate(45deg) }
.gkrf .rf-pin.lost .rf-arrow { border-radius:1px;
  border-left:0; border-bottom:0; width:13px; height:13px; background:#0a213455 }
.gkrf .rf-marker { position:absolute; top:-36px; left:0; transform:translateX(-50%);
  width:max-content; padding:3px 7px; background:#07182cd9; color:inherit; border:1px solid #70bfe761;
  border-radius:6px; font:700 11px/1.3 var(--gk-mono,monospace); letter-spacing:.02em; white-space:nowrap }
.gkrf .rf-pin.above .rf-marker { top:15px }
.gkrf .rf-pin.hold .rf-marker { padding:3px 8px 6px; overflow:hidden; border-color:#80ffd6a6;
  background:#071a24dc; letter-spacing:.04em; font-variant-numeric:tabular-nums }
.gkrf .rf-pin.hold .rf-marker::after { content:''; position:absolute; bottom:0; left:0;
  background:var(--rf-accent); height:3px; width:var(--rf-fill) }
html.gk-touch .gkrf button, .gkrf.small button {
  --bs:var(--gkx-slot-s,44px); width:var(--bs); min-width:0; height:var(--bs);
  top:calc(env(safe-area-inset-top,0px) + var(--bs) + 18px);
  right:calc(var(--rf-safe) + var(--bs)*1.48 + 9px); padding:1px 2px; gap:2px;
  flex-direction:column; justify-content:center; border-radius:12px; text-align:center; font-size:9px; letter-spacing:.04em }
html.gk-touch .gkrf kbd, .gkrf.small kbd { display:none }
html.gk-touch .gkrf.active button, .gkrf.small.active button { padding:3px 1px 5px; height:var(--bs); }
html.gk-touch .gkrf.active button .rf-hit, .gkrf.small.active button .rf-hit { display:none }
html.gk-touch .gkrf.active .rf-title, .gkrf.small.active .rf-title { font-size:8.5px; letter-spacing:0 }
html.gk-touch .gkrf.active .rf-detail, .gkrf.small.active .rf-detail { font-size:10px; margin-top:1px; font-variant-numeric:tabular-nums }
html.gk-touch .gkrf .rf-marker { font-size:10px }
html.gk-touch .gkrf button { right:auto; left:var(--rf-left); top:var(--rf-top); }
`;

const clock = s => {
  const seconds = Math.max(0,Math.ceil(HOLD_TIME - (s?.held || 0)));
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
};
const formatDistance = d => d < 1000 ? Math.round(d)+' m' : (d/1000).toFixed(1).replace('.',',')+' km';
const write = (el,text) => { if (el.textContent !== text) el.textContent = text; };

export function createPanel(hud, request, hotkey) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'gkrf';
  root.hidden = true;
  root.innerHTML = `
    <button type="button" data-qa="refuel">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
        <path d="M2 21h13M4 20V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15M7 7h3m-3 3h3m3 4h2a2 2 0 0 1 2 2v1a2 2 0 0 0 4 0V8l-4-4m1 2v3l3 2"/>
      </svg>
      <span><span class="rf-title"></span><span class="rf-detail" hidden></span></span>
      <kbd></kbd><span aria-hidden="true" class="rf-hit">×</span>
      <span aria-hidden="true" class="rf-meter" hidden><i></i></span>
    </button>
    <div class="rf-pin" hidden><i class="rf-arrow"></i><span class="rf-marker"></span></div>`;
  const el = name => root.querySelector(name);
  const button=el('button'), title=el('.rf-title'), detail=el('.rf-detail');
  el('kbd').textContent=hotkey;
  const track=el('.rf-meter'), bar=el('.rf-meter i'), pin=el('.rf-pin'), arrow=el('.rf-arrow'), label=el('.rf-marker');
  hud.mountLayer(root);
  button.addEventListener('pointerdown', e => e.stopPropagation());
  button.addEventListener('click', e => { e.stopPropagation(); button.blur(); request(); });
  const target=new Vector3(), inverse=new Quaternion();
  let small=false, lastKey=-1, lastLayout='', nextLayout=0;
  function placeTouch(tab) {
    const ap = document.querySelector('.gkx-btn[data-id="ap"]')?.getBoundingClientRect();
    if (!ap?.width) return;
    const w=ap.width, gap=Math.round(Math.max(5,w*.14));
    const tape = document.querySelectorAll('.gkh-tape')[1]?.getBoundingClientRect();
    const hits = [tab,...Array.from(document.querySelectorAll(
      '.gkx-btn,.gkh-tape,.gka-chip,.gkt-card,.gkx-thr,.gkh-fma.on'), e => e.getBoundingClientRect())]
      .filter(r => r && r.width > 0);
    const free = (x,y) => x>1 && y>0 && x+w<innerWidth && y+w<innerHeight &&
      hits.every(r => r.right+2<=x || r.left-2>=x+w || r.bottom+2<=y || r.top-2>=y+w);
    // Follow the row of AP, airbrake and optional show controls. The
    // challenge tab and tutorial may occupy the only remaining first-row cell.
    let x=ap.left, y=ap.top;
    for (let n=1;n<=6;n++) {
      x=ap.left-n*(w+gap);
      if (x<=innerWidth/2) break;
      if (free(x,y)) return move(x,y);
    }
    x=(tape?.width?tape.left:ap.left-w)-gap-w;
    for (let n=1;n<=3;n++) {
      y=ap.top+n*(w+gap);
      for (const left of [x,x-w-gap]) if (free(left,y)) return move(left,y);
    }
    move(x,y);
    function move(left,top) {
      const position=Math.round(left)+'/'+Math.round(top);
      if (position===lastLayout) return;
      lastLayout=position;
      button.style.setProperty('--rf-left',Math.round(left)+'px');
      button.style.setProperty('--rf-top',Math.round(top)+'px');
    }
  }
  function layout() {
    const now = performance.now();
    if (now < nextLayout) return;
    nextLayout = now+650;
    const touch = document.documentElement.classList.contains('gk-touch');
    small = touch || innerWidth<700 || innerHeight<480;
    root.classList.toggle('small',small);
    const tab = document.querySelector('.gkf-tab')?.getBoundingClientRect();
    if (touch) return placeTouch(tab);
    if (tab?.width>0 && !small) button.style.top=Math.round(tab.bottom+9)+'px';
    else button.style.removeProperty('top');
  }
  function aim(s, camera, pct, practice) {
    const p = s.distance<200 ? s.tank : s.zone;
    target.set(p.x,p.y,p.z).sub(camera.position).applyQuaternion(inverse.copy(camera.quaternion).invert());
    const behind=target.z>=0;
    if (behind) target.z = -Math.max(1,Math.abs(target.z));
    target.applyMatrix4(camera.projectionMatrix);
    let x = target.x*innerWidth/2, y = -target.y*innerHeight/2;
    if (!Number.isFinite(x+y)) { pin.hidden=true; return; }
    if (behind && Math.abs(x)<2) x=1;
    const w = Math.max(1,innerWidth/2-(small?96:82)), h=Math.max(1,innerHeight/2-(small?91:105));
    const edge = Math.max(Math.abs(x)/w, Math.abs(y)/h, .0001);
    const lost = behind || edge>1;
    if (lost) { x/=edge; y/=edge; }
    // The actual opening is in 3D. Move the label off its centre when close.
    const hold = !lost && s.captured;
    if (hold) {
      // Keep the countdown away from the silhouette and the live tether.
      y-=Math.min(78,innerHeight*.092);
    } else if (!lost && s.distance < 610) {
      // Keep the label beside the opening when looking through the HUD.
      // In the centre it would also mask the assisted-landing control.
      x += x>0 ? -Math.min(130,w*.44) : Math.min(130,w*.44);
    }
    y = Math.max(-h,Math.min(h,y));
    pin.hidden=false;
    pin.classList.toggle('lost',lost);
    pin.classList.toggle('hold',hold);
    if (hold) pin.style.setProperty('--rf-fill',pct+'%');
    pin.classList.toggle('above',y<(-h+32));
    pin.style.transform='translate3d('+Math.round(x+innerWidth/2)+'px,'+Math.round(y+innerHeight/2)+'px,0)';
    arrow.hidden=!lost && s.distance < 610;
    arrow.style.transform=lost?'rotate('+(Math.atan2(y,x)+Math.PI/4)+'rad)':'';
    write(label, hold ? (practice ? 'PROVA  ' : 'İKMAL  ')+clock(s)+'  ·  %'+pct :
      lost && behind ? 'GERİDE · '+formatDistance(s.range) :
      s.latching ? 'Bağlantı kuruluyor' : s.held>0 ? 'Aktarım durdu · '+clock(s) :
      s.distance < 750 && !lost ? 'Turkuaz hedefte kal' : 'GÖK-01 · '+formatDistance(s.range));
  }
  function update(s,loading,visible,camera,practice,delivered) {
    if (root.hidden === visible) { root.hidden = !visible; nextLayout=0; }
    if (!visible) return;
    layout();
    const active = !!s || loading, pending=delivered===null, done=!!s && s.status!=='flying' && !pending;
    const key = +active + 2*Number(done) + 4*Number(small) + 8*Number(!!practice) + 16*Number(pending);
    if (!active && lastKey===key) return;
    if (lastKey !== key) {
      lastKey=key;
      root.classList.toggle('active',active);
      detail.hidden = track.hidden = !active;
      button.disabled=pending;
      button.setAttribute('aria-label',pending ? 'Depo kontrol ediliyor' : done ? 'İkmal bilgisini kapat' : active ? 'İkmal talebini iptal et' : 'Havada ikmal iste');
      button.title=active ? button.getAttribute('aria-label') : 'GÖK-01 çağır · '+hotkey+' · '+
        (practice ? 'İkmal provası' : 'İkmal sonrası skor kaydedilmez');
    }
    root.classList.toggle('locked',!!s?.captured || done);
    if (!active) {
      write(title,small?'İKMAL':'İkmal iste');
      pin.hidden=true;
      return;
    }
    const pct = Math.floor((s?.progress || 0)*100);
    const ratio = s?.progress || 0;
    bar.style.transform='scaleX('+ratio.toFixed(4)+')';
    if (small) {
      write(title,pending ? 'İKMAL' : done ? (practice ? 'PROVA' : 'DOLU') : 'İPTAL');
      write(detail,loading ? '···' : done && delivered>0 ? '+'+delivered : s?.captured ? clock(s) : '%'+pct);
    } else {
      write(title,loading || pending ? 'GÖK-01' : done ? 'İKMAL TAMAM' :
        s.captured ? 'GÖK-01 · '+clock(s) : 'GÖK-01 · '+formatDistance(s.range));
      write(detail,loading ? 'Çağrı iletiliyor…' : pending ? 'Depo kontrol ediliyor' : done ?
        (practice?'Prova tamamlandı':delivered>0?'+'+delivered.toLocaleString('tr-TR')+' kg · Depo doldu':'Depo doldu') :
        s.captured ? (practice ? 'Prova' : 'Aktarım')+' · %'+pct+(delivered>0 ? ' · +'+delivered+' kg' : '') :
        s.latching ? 'Bağlantı kuruluyor' : s.held>0 ? 'Durakladı · '+clock(s)+' kaldı' :
        (practice ? 'Prova · ' : 'Buluşma · ')+clock(s));
    }
    if (s && !done && !pending) aim(s,camera,pct,practice);
    else pin.hidden=true;
  }
  return {update, root};
}

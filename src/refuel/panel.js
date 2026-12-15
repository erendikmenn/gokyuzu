import { Vector3, Quaternion } from 'three';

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
html.gk-touch .gkrf.below button { top:calc(env(safe-area-inset-top,0px) + var(--bs)*2 + 24px) }
`;

const formatDistance = d => d < 1000 ? Math.round(d)+' m' : (d/1000).toFixed(1).replace('.',',')+' km';
const write = (el,text) => { if (el.textContent !== text) el.textContent = text; };

export function createPanel(hud, request) {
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
      <kbd>F2</kbd><span aria-hidden="true" class="rf-hit">×</span>
      <span aria-hidden="true" class="rf-meter" hidden><i></i></span>
    </button>
    <div class="rf-pin" hidden><i class="rf-arrow"></i><span class="rf-marker"></span></div>`;
  const el = name => root.querySelector(name);
  const button=el('button'), title=el('.rf-title'), detail=el('.rf-detail');
  const track=el('.rf-meter'), bar=el('.rf-meter i'), pin=el('.rf-pin'), arrow=el('.rf-arrow'), label=el('.rf-marker');
  hud.mountLayer(root);
  button.addEventListener('pointerdown', e => e.stopPropagation());
  button.addEventListener('click', e => { e.stopPropagation(); button.blur(); request(); });
  const target=new Vector3(), inverse=new Quaternion();
  let small=false, lastKey='', lastLayout=-1, nextLayout=0;
  function layout() {
    const now = performance.now();
    if (now < nextLayout) return;
    nextLayout = now+650;
    const touch = document.documentElement.classList.contains('gk-touch');
    small = touch || innerWidth<700 || innerHeight<480;
    root.classList.toggle('small',small);
    const tab = document.querySelector('.gkf-tab')?.getBoundingClientRect();
    const screen = innerWidth*10000+innerHeight+(tab?.bottom || 0)*.0001;
    if (screen === lastLayout) return;
    lastLayout=screen;
    root.classList.remove('below');
    button.style.removeProperty('top');
    if (tab?.width>0) {
      if (!small) button.style.top=Math.round(tab.bottom+9)+'px';
      else {
        const own = button.getBoundingClientRect();
        root.classList.toggle('below',tab.right>own.left && tab.left<own.right && tab.bottom>own.top && tab.top<own.bottom);
      }
    }
  }
  function aim(s, camera) {
    const p = s.zone;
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
    if (!lost && s.distance < 610) y -= Math.min(h*.64, 33000/Math.max(1,s.distance));
    y = Math.max(-h,Math.min(h,y));
    pin.hidden=false;
    pin.classList.toggle('lost',lost);
    pin.classList.toggle('above',y<(-h+32));
    pin.style.transform='translate3d('+Math.round(x+innerWidth/2)+'px,'+Math.round(y+innerHeight/2)+'px,0)';
    arrow.hidden=!lost && s.distance < 610;
    arrow.style.transform=lost?'rotate('+(Math.atan2(y,x)+Math.PI/4)+'rad)':'';
    write(label, s.captured ? 'İKMAL  '+Math.floor(s.progress*100)+'%' :
      (lost && behind ? 'GERİDE' : 'GÖK-01')+' · '+ formatDistance(s.distance));
  }
  function update(s,loading,visible,camera,practice) {
    if (root.hidden === visible) { root.hidden = !visible; nextLayout=0; }
    if (!visible) return;
    layout();
    const active = !!s || loading, done=s?.status==='complete';
    const key = [active,done,small,practice].join('/');
    if (lastKey !== key) {
      lastKey=key;
      root.classList.toggle('active',active);
      detail.hidden = track.hidden = !active;
      button.setAttribute('aria-label',done ? 'İkmal bilgisini kapat' : active ? 'İkmal talebini iptal et' : 'Havada ikmal iste');
      button.title=active ? button.getAttribute('aria-label') : 'GÖK-01 çağır · F2 · İkmal sonrası skor kaydedilmez';
    }
    root.classList.toggle('locked',!!s?.captured || done);
    if (!active) {
      write(title,small?'İKMAL':'İkmal iste');
      pin.hidden=true;
      return;
    }
    const pct = Math.floor((s?.progress || 0)*100);
    bar.style.transform='scaleX('+(pct/100)+')';
    if (small) {
      write(title,done ? 'BİTTİ' : 'İPTAL');
      write(detail,loading ? '···' : pct+'%');
    } else {
      write(title,loading ? 'GÖK-01' : done ? 'İKMAL TAMAM' : 'GÖK-01 · '+formatDistance(s.distance));
      write(detail,loading ? 'Tanker hazırlanıyor' : done ? (practice?'Prova tamamlandı':'Depo doldu') :
        s.captured ? 'Halkada kal · %'+pct : (practice ? 'Prova · Halkaya gir' : 'Turkuaz halkaya gir'));
    }
    if (s && !done) aim(s,camera);
    else pin.hidden=true;
  }
  return {update, root};
}

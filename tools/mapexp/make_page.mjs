#!/usr/bin/env node
// Local comparison page of the İstanbul map experiment: before/after slider (A ↔ variant) per region and shot, cost
// tables per variant and device profile, commentary. Output outside git: .cache/mapexp/compare/index.html (+ JPEGs).
// usage: node tools/mapexp/make_page.mjs [--run .cache/mapexp/run] [--notes .cache/mapexp/notes.json] [--out .cache/mapexp/compare]
//          [--set v2]   (map v2 sample: A / G0 / G1 / G2, both slider sides selectable)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const run = path.resolve(arg('--run', '.cache/mapexp/run'));
const out = path.resolve(arg('--out', '.cache/mapexp/compare'));
const notesPath = path.resolve(arg('--notes', '.cache/mapexp/notes.json'));
const notes = fs.existsSync(notesPath) ? JSON.parse(fs.readFileSync(notesPath, 'utf8')) : {};
fs.mkdirSync(out, { recursive: true });

const SET = arg('--set', 'be');
const VARIANTS = SET === 'v2'
  ? { a: 'A · mevcut', a2: 'A2 · mevcut, tekrar (gürültü tabanı)', g0: 'G0 · kural taslağı, AI yok (kontrol)', g1: 'G1 · stilize, GPT Image zemin', g2: 'G2 · foto-gerçekçi, GPT Image zemin', g1z: 'G1z · stilize, Z-Image zemin (yerel)', g2z: 'G2z · foto-gerçekçi, Z-Image zemin (yerel)', g3: 'G3 · Google Photorealistic 3D Tiles (yalnız Google)' }
  : { a: 'A · mevcut', a2: 'A2 · mevcut, tekrar (gürültü tabanı)', b: 'B · OSM zemin + yollar', c: 'C · B + 2 m kıyı', d: 'D · C + İstanbul atlası + yarımada 2–4 kat', e: 'E · D + yeni Galata Kulesi' };
const data = { profiles: {}, regions: {}, shots: SET === 'v2' ? ['150', '300', '1000', '3000', 'cockpit'] : ['300', '1000', '3000', 'cockpit'] };
const toJpg = [];
for (const profile of fs.existsSync(run) ? fs.readdirSync(run) : []) {
  const pdir = path.join(run, profile);
  if (!fs.statSync(pdir).isDirectory()) continue;
  data.profiles[profile] = {};
  for (const v of Object.keys(VARIANTS)) {
    const f = path.join(pdir, v, 'result.json');
    if (!fs.existsSync(f)) continue;
    const r = JSON.parse(fs.readFileSync(f, 'utf8'));
    data.profiles[profile][v] = r;
    for (const pose of Object.keys(r.poses)) {
      const src = path.join(pdir, v, `${pose}.png`);
      const dst = path.join(out, 'img', profile, v, `${pose}.jpg`);
      if (fs.existsSync(src) && (!fs.existsSync(dst) || fs.statSync(dst).mtimeMs < fs.statSync(src).mtimeMs)) toJpg.push([src, dst]);
      data.regions[pose.split('-')[0]] = true;
    }
  }
}
// only the shots some run actually has (150 m: G3 runs)
data.shots = data.shots.filter((sh) => Object.values(data.profiles).some((pv) => Object.values(pv).some((r) => Object.keys(r.poses).some((k) => k.endsWith('-' + sh)))));
if (toJpg.length) {
  const py = path.resolve('.venv/bin/python');
  const script = 'import sys,os\nfrom PIL import Image\nfor i in range(1,len(sys.argv),2):\n  os.makedirs(os.path.dirname(sys.argv[i+1]),exist_ok=True); Image.open(sys.argv[i]).convert("RGB").save(sys.argv[i+1],quality=90)';
  for (let i = 0; i < toJpg.length; i += 40) execFileSync(py, ['-c', script, ...toJpg.slice(i, i + 40).flat()]);
}
const REGION_LABEL = { sultanahmet: 'Tarihi Yarımada / Sultanahmet', galata: 'Galata – Karaköy – Haliç ağzı', ortakoy: 'Ortaköy / 15 Temmuz Köprüsü', ltfm: 'LTFM 35L son yaklaşma' };
const SHOT_LABEL = { 150: '150 m', 300: '300 m', 1000: '1.000 m', 3000: '3.000 m', cockpit: 'Kokpit (A320)' };
// extra images (atlas / landmark previews) copied next to the page
for (const [k, rel] of Object.entries(notes.images || {})) {
  const src = path.resolve(rel);
  if (fs.existsSync(src)) { fs.mkdirSync(path.join(out, 'extra'), { recursive: true }); fs.copyFileSync(src, path.join(out, 'extra', k + path.extname(src))); notes.images[k] = `extra/${k}${path.extname(src)}`; }
  else delete notes.images[k];
}

// other files referenced from the notes' html (videos, 2D crops): copied to files/<name>
for (const [k, rel] of Object.entries(notes.files || {})) {
  const src = path.resolve(rel);
  if (fs.existsSync(src)) { fs.mkdirSync(path.join(out, 'files'), { recursive: true }); fs.copyFileSync(src, path.join(out, 'files', k)); }
  else console.warn('missing', rel);
}

const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${SET === 'v2' ? 'Harita v2 örneği' : 'İstanbul harita kıyası'}</title>
<style>
:root{--bg:#f6f5f2;--fg:#1d1d1f;--mut:#6b6b70;--card:#fff;--line:#e2e0db;--acc:#0b6bcb;--good:#1a7f37;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#141416;--fg:#ececef;--mut:#9a9aa2;--card:#1d1d21;--line:#2e2e34;--acc:#5aa3f0;--good:#4cc36b;--bad:#f2796f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:1500px;margin:0 auto;padding:20px 16px 60px}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 8px}h3{font-size:15px;margin:16px 0 6px}
.mut{color:var(--mut)}.bar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:14px 0}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card)}
.seg button{border:0;background:transparent;color:var(--fg);padding:6px 11px;font:inherit;font-size:13px;cursor:pointer}
.seg button.on{background:var(--acc);color:#fff}
.cmp{position:relative;width:100%;aspect-ratio:16/9;background:#000;border-radius:10px;overflow:hidden;user-select:none;touch-action:none;cursor:ew-resize}
.cmp.phone{aspect-ratio:915/412;max-width:920px}
.cmp img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}
.cmp .top{clip-path:inset(0 calc(100% - var(--x)) 0 0)}
.cmp .line{position:absolute;top:0;bottom:0;left:var(--x);width:2px;background:#fff;box-shadow:0 0 4px #000}
.cmp .tag{position:absolute;top:8px;padding:2px 8px;border-radius:6px;background:#000a;color:#fff;font-size:12px}
.cmp .tl{left:8px}.cmp .tr{right:8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:12px 0}
table{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}th,td{padding:5px 8px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left}.wrap{overflow-x:auto}.up{color:var(--bad)}.dn{color:var(--good)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}.grid img{width:100%;border-radius:8px}
ul{margin:6px 0;padding-left:20px}code{font-size:12px}
</style></head><body><main>
<h1>${SET === 'v2' ? 'Harita v2 örneği: 2×2 km Sultanahmet / Tarihi Yarımada' : 'İstanbul haritası: karşılaştırmalı prototip'}</h1>
<div class="mut">Dal <code>exp/harita-kiyas</code> · varyantlar yalnız <code>?map=ist&amp;mapexp=${SET === 'v2' ? 'g0|g1|g2' : 'b…e'}</code> bayrağıyla açılır, canlı oyun değişmez · sabit kadraj, donmuş saat/güneş, <code>?telemetry=0</code></div>
<div class="bar">
 <div><span class="mut">Profil </span><span class="seg" id="sProfile"></span></div>
 <div><span class="mut">Bölge </span><span class="seg" id="sRegion"></span></div>
 <div><span class="mut">Kadraj </span><span class="seg" id="sShot"></span></div>
 <div><span class="mut">Sol </span><span class="seg" id="sLeft"></span></div>
 <div><span class="mut">Sağ </span><span class="seg" id="sVar"></span></div>
</div>
<div class="cmp" id="cmp" style="--x:50%"><img id="iB" alt=""><img id="iA" class="top" alt=""><div class="line"></div><span class="tag tl" id="tA">A</span><span class="tag tr" id="tB"></span></div>
<div class="mut" style="margin-top:6px">Sürükle: sol taraf ve sağ taraf yukarıdaki seçimler. Klavye ←/→.</div>
<div class="card"><h3 id="poseTitle"></h3><div class="wrap"><table id="tPose"></table></div></div>
<h2>Varyant başına maliyet (tüm kadrajların ortalaması)</h2>
<div class="card"><div class="wrap"><table id="tSum"></table></div><div class="mut" id="sumNote"></div></div>
<div id="notes"></div>
</main>
<script>
const D=${JSON.stringify(data)};const N=${JSON.stringify(notes)};const V=${JSON.stringify(VARIANTS)};const RL=${JSON.stringify(REGION_LABEL)};const SL=${JSON.stringify(SHOT_LABEL)};
const SKEY='mapexp.st.${SET}';
let st={profile:Object.keys(D.profiles)[0]||'desktop',region:'${SET === 'v2' ? 'sultanahmet' : 'galata'}',shot:'300',v:'${SET === 'v2' ? 'g2' : 'c'}',l:'a'};
try{Object.assign(st,JSON.parse(localStorage.getItem(SKEY)||'{}'))}catch(e){}
const regions=Object.keys(RL).filter(r=>D.regions[r]);
function seg(id,items,key){const el=document.getElementById(id);el.innerHTML='';for(const [k,l] of items){const b=document.createElement('button');b.textContent=l;b.className=st[key]===k?'on':'';b.onclick=()=>{st[key]=k;render()};el.appendChild(b)}}
const f=(x,d=1)=>x==null||Number.isNaN(x)?'–':(+x).toFixed(d);
function delta(x,a,d=1,unit=''){if(x==null||a==null)return'';const dd=x-a;if(Math.abs(dd)<Math.pow(10,-d)/2)return'';const p=a?(' / '+(dd>0?'+':'')+Math.round(100*dd/a)+'%'):'';return' <span class="'+(dd>0?'up':'dn')+'">('+(dd>0?'+':'')+dd.toFixed(d)+unit+p+')</span>'}
function render(){
 try{localStorage.setItem(SKEY,JSON.stringify(st))}catch(e){}
 const P=D.profiles[st.profile]||{};const vs=Object.keys(V).filter(v=>P[v]);
 if(!P[st.v])st.v=vs.find(v=>v!=='a')||'a';if(!P[st.l])st.l='a';
 seg('sProfile',Object.keys(D.profiles).map(p=>[p,p==='phone'?'Telefon (low, 915×412@2, yatay)':'Masaüstü (high, 1920×1080)']),'profile');
 seg('sRegion',regions.map(r=>[r,RL[r]]),'region');seg('sShot',D.shots.map(s=>[s,SL[s]]),'shot');seg('sLeft',vs.map(v=>[v,V[v].split(' · ')[0]]),'l');seg('sVar',vs.map(v=>[v,V[v].split(' · ')[0]]),'v');
 const pose=st.region+'-'+st.shot;const cmp=document.getElementById('cmp');cmp.className='cmp'+(st.profile==='phone'?' phone':'');
 document.getElementById('iA').src='img/'+st.profile+'/'+st.l+'/'+pose+'.jpg';document.getElementById('iB').src='img/'+st.profile+'/'+st.v+'/'+pose+'.jpg';
 document.getElementById('tB').textContent=V[st.v];document.getElementById('tA').textContent=V[st.l];
 document.getElementById('poseTitle').textContent=RL[st.region]+' · '+SL[st.shot]+' · '+(st.profile==='phone'?'telefon profili':'masaüstü');
 const a=P.a&&P.a.poses[pose];let h='<tr><th>Varyant</th><th>GPU ms</th><th>GPU p10</th><th>CPU ms/kare</th><th>renderer.render ms</th><th>Çizim çağrısı</th><th>Üçgen (M)</th><th>GPU bellek MB</th><th>Doku MB</th></tr>';
 for(const v of vs){const r=P[v].poses[pose];if(!r)continue;h+='<tr><td>'+V[v]+'</td><td>'+f(r.gpuMs,2)+delta(r.gpuMs,a&&a.gpuMs,2)+'</td><td>'+f(r.gpuP10,2)+'</td><td>'+f(r.cpuMs,2)+delta(r.cpuMs,a&&a.cpuMs,2)+'</td><td>'+f(r.renderMs,2)+'</td><td>'+f(r.calls,0)+delta(r.calls,a&&a.calls,0)+'</td><td>'+f(r.tris/1e6,2)+'</td><td>'+f(r.gpuMB,0)+delta(r.gpuMB,a&&a.gpuMB,0)+'</td><td>'+f(r.texMB,0)+'</td></tr>'}
 document.getElementById('tPose').innerHTML=h;
 const avg=(r,k)=>{const xs=Object.values(r.poses).map(p=>p[k]).filter(x=>x!=null);return xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:null};
 const A=P.a;let s='<tr><th>Varyant</th><th>Ort. GPU ms</th><th>Ort. CPU ms</th><th>Ort. çağrı</th><th>Ort. GPU MB</th><th>İlk kareye kadar MB</th><th>…bunun deney payı</th><th>Kadraj turu MB/dk</th></tr>';
 for(const v of vs){const r=P[v];const g=avg(r,'gpuMs'),c=avg(r,'cpuMs'),k=avg(r,'calls'),m=avg(r,'gpuMB');s+='<tr><td>'+V[v]+'</td><td>'+f(g,2)+delta(g,A&&avg(A,'gpuMs'),2)+'</td><td>'+f(c,2)+delta(c,A&&avg(A,'cpuMs'),2)+'</td><td>'+f(k,0)+delta(k,A&&avg(A,'calls'),0)+'</td><td>'+f(m,0)+delta(m,A&&avg(A,'gpuMB'),0)+'</td><td>'+f(r.startBytes.mb,1)+'</td><td>'+f(r.startBytes.expMb,1)+'</td><td>'+f(r.tour&&r.tour.mbPerMin,1)+'</td></tr>'}
 document.getElementById('tSum').innerHTML=s;document.getElementById('sumNote').innerHTML=N.sumNote||'';
}
document.getElementById('notes').innerHTML=(N.sections||[]).map(x=>'<h2>'+x.title+'</h2><div class="card">'+x.html+'</div>').join('')+(N.images&&Object.keys(N.images).length?'<h2>Ek görseller</h2><div class="grid">'+Object.entries(N.images).map(([k,u])=>'<figure style="margin:0"><img src="'+u+'" alt="'+k+'"><figcaption class="mut">'+((N.captions||{})[k]||k)+'</figcaption></figure>').join('')+'</div>':'');
const cmp=document.getElementById('cmp');let drag=false;const setX=e=>{const r=cmp.getBoundingClientRect();const x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));cmp.style.setProperty('--x',(x*100)+'%')};
cmp.addEventListener('pointerdown',e=>{drag=true;cmp.setPointerCapture(e.pointerId);setX(e)});cmp.addEventListener('pointermove',e=>{if(drag)setX(e)});cmp.addEventListener('pointerup',()=>drag=false);
addEventListener('keydown',e=>{const c=parseFloat(getComputedStyle(cmp).getPropertyValue('--x'))||50;if(e.key==='ArrowLeft')cmp.style.setProperty('--x',Math.max(0,c-5)+'%');if(e.key==='ArrowRight')cmp.style.setProperty('--x',Math.min(100,c+5)+'%')});
render();
</script></body></html>`;
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('saved', path.join(out, 'index.html'), `(${toJpg.length} images converted)`);

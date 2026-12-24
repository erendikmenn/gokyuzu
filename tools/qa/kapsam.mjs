#!/usr/bin/env node
// The coverage list of the "look at everything" job: one row per thing to look at, produced from the repository itself, so a
// new file, model, mission or paint gets its row by the next run. Rows keep their state; sessions work on the file at the
// same time, so every write goes through a lock and a rename: change rows with `yaz`, never in an editor.
//
//   node tools/qa/kapsam.mjs uret                      make or refresh the list (states are kept)
//   node tools/qa/kapsam.mjs say [--alan kod]          counts: total / looked at / problem / fixed / cannot be tried
//   node tools/qa/kapsam.mjs liste [--alan --ad --durum --makine --sahip]      matching rows
//   node tools/qa/kapsam.mjs yaz --alan kod --ad 'src/core/*' --durum temiz --kanit '…' [--not '…']    set the state of matching rows
//   node tools/qa/kapsam.mjs yaz --toplu rows.jsonl    many at once: one {alan, ad, senaryo?, makine?, durum, kanit, not} per line
//   node tools/qa/kapsam.mjs ekle --alan … --ad … --senaryo … --makine … --sahip …      a row the repository cannot produce
//   node tools/qa/kapsam.mjs eski                      files that changed after the commit they were looked at
//
// States: bakılmadı · bakıldı, temiz · sorun var · düzeltildi · denenemez (reason). "temiz" needs evidence.
// The list: $KAPSAM_CSV, or ~/isler/ortak/KAPSAM.csv. en-cok-30.json beside it (optional, not in git: it comes from the
// players' logs) gives the most played combinations.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const COLUMNS = ['alan', 'ad', 'senaryo', 'makine', 'sahip', 'durum', 'tarih', 'commit', 'kanıt', 'not'];
export const NEW = 'bakılmadı', CLEAN = 'bakıldı, temiz', BAD = 'sorun var', FIXED = 'düzeltildi';
const SHORT = { temiz: CLEAN, sorun: BAD, 'düzeltildi': FIXED, duzeltildi: FIXED, 'bakılmadı': NEW, bakilmadi: NEW };
export const stateOf = (s) => SHORT[s] || (s === CLEAN || s === BAD || /^denenemez \(.+\)$/.test(s || '') ? s : null);
export const keyOf = (r) => [r.alan, r.ad, r.senaryo, r.makine].join('\u0001');

// ---- CSV ----
const cell = (v) => { const s = String(v ?? '').replace(/\r?\n/g, ' '); return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCSV = (rows) => [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
export function fromCSV(text) {
  const lines = []; let row = [], cur = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cur += c; else if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); lines.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); lines.push(row); }
  const head = lines.shift() || [];
  return lines.filter((l) => l.length > 1).map((l) => Object.fromEntries(COLUMNS.map((c) => [c, l[head.indexOf(c)] ?? ''])));
}

/** Fresh rows with the states of the old list. An old row the repository no longer produces stays only if someone worked on it or added it. */
export function merge(fresh, old) {
  const was = new Map(old.map((r) => [keyOf(r), r])), out = [], seen = new Set();
  for (const f of fresh) {
    const k = keyOf(f);
    if (seen.has(k)) continue;
    seen.add(k);
    const o = was.get(k);
    out.push(o ? { ...f, sahip: o.sahip || f.sahip, durum: o.durum || NEW, tarih: o.tarih, commit: o.commit, 'kanıt': o['kanıt'], not: (o.not || f.not).replace(/ ?\[kaynağı kalktı\]/, '') } : f);
  }
  for (const o of old) {
    if (seen.has(keyOf(o))) continue;
    if (/\[elle\]/.test(o.not)) out.push(o);
    else if (o.durum !== NEW) out.push({ ...o, not: /\[kaynağı kalktı\]/.test(o.not) ? o.not : `${o.not} [kaynağı kalktı]`.trim() });
  }
  return out;
}

// ---- every pair of values at least once (greedy, seeded: the same table every time) ----
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** dims: { name: [values] }; allowed(partial) → false when the values set so far cannot go together. → [{ name: value }] */
export function pairs(dims, allowed = () => true, seed = 1) {
  const names = Object.keys(dims), rnd = rng(seed), left = new Set();
  const id = (a, x, b, y) => (names.indexOf(a) < names.indexOf(b) ? `${a}=${x}|${b}=${y}` : `${b}=${y}|${a}=${x}`);
  // a pair counts only when a whole row can be built around it
  const fill = (start) => {
    const go = (row, i) => {
      if (!allowed(row)) return null;
      while (i < names.length && names[i] in row) i++;
      if (i === names.length) return row;
      const vs = dims[names[i]].map((v) => [v, names.reduce((n, o) => n + (o in row && left.has(id(o, row[o], names[i], v)) ? 1 : 0), 0) + rnd() * 0.5]).sort((p, q) => q[1] - p[1]);
      for (const [v] of vs) { const r = go({ ...row, [names[i]]: v }, i + 1); if (r) return r; }
      return null;
    };
    return go(start, 0);
  };
  const all = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) for (const x of dims[names[i]]) for (const y of dims[names[j]]) {
    if (fill({ [names[i]]: x, [names[j]]: y })) { left.add(id(names[i], x, names[j], y)); all.push([names[i], x, names[j], y]); }
  }
  const rows = [];
  while (left.size) {
    const open = all.filter(([a, x, b, y]) => left.has(id(a, x, b, y)));
    let best = null, most = -1;
    for (let n = 0; n < 12; n++) {
      const [a, x, b, y] = open[Math.floor(rnd() * open.length)], r = fill({ [a]: x, [b]: y });
      let c = 0;
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (left.has(id(names[i], r[names[i]], names[j], r[names[j]]))) c++;
      if (c > most) { most = c; best = r; }
    }
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) left.delete(id(names[i], best[names[i]], names[j], best[names[j]]));
    rows.push(Object.fromEntries(names.map((n) => [n, best[n]])));
  }
  return rows;
}

// ---- what there is to look at ----
const row = (alan, ad, senaryo = '', makine = '', sahip = '', not = '') => ({ alan, ad, senaryo, makine, sahip, durum: NEW, tarih: '', commit: '', 'kanıt': '', not });
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
const head = () => { try { return execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return git('rev-parse', '--short=8', 'HEAD').trim(); } };   // (of the worktree it is called from)
const list = (d) => { try { return fs.readdirSync(path.join(root, d)).filter((f) => !/^[._]/.test(f)).sort(); } catch { return []; } };
const json = (f) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch { return null; } };
const load = (f) => import(pathToFileURL(path.join(root, f)).href);

const CODE = /\.(m?js|css|html|rs|py|sh|ya?ml|toml|json)$/, SKIP = /package-lock|Cargo\.lock|\/ref\//;
export const SHADER = /ShaderMaterial|onBeforeCompile|gl_FragColor|gl_Position|wgslFn/;
function code() {
  const files = git('ls-files', '--', 'src', 'rust', 'infra', 'tools/deploy', 'tools/build', 'index.html', 'ada.html', 'manifest.json').split('\n').filter((f) => CODE.test(f) && !SKIP.test(f));
  const out = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), 'utf8'), n = text.split('\n').length;
    out.push(row('kod', f, 'satır satır', '', 'kod', `${n} satır`));
    if (/\.js$/.test(f) && SHADER.test(text)) out.push(row('gölgelendirici', f, 'derleme, uyarı, sınır değerler, yüksek ve düşük kalitede resim', '', 'motor'));
  }
  return out;
}

const SHIP = /gemi|ships|boat|vapur/i, BRIDGE = /bridge|kopru|köprü|golden_gate|bogazici|fsm|yss|smb_|canakkale|osmangazi|halic_metro/i;
const PARTS = (f) => (/_cockpit/.test(f) ? 'kokpit' : /_livery_(.+?)(\.phone)?\.glb/.test(f) ? `boya: ${f.match(/_livery_(.+?)(\.phone)?\.glb/)[1]}` : /_lod/.test(f) ? 'uzak kopya' : /operator/.test(f) ? 'operatör' : 'gövde') + (/\.phone\./.test(f) ? ' (telefon kopyası)' : '');
function models(maps) {
  const out = [];
  for (const id of list('assets/aircraft')) for (const f of list(`assets/aircraft/${id}`)) if (/\.glb$/.test(f)) out.push(row('model', `assets/aircraft/${id}/${f}`, PARTS(f), '', 'motor'));
  for (const f of list('assets/refuel')) if (/\.glb$/.test(f)) out.push(row('model', `assets/refuel/${f}`, `tanker, ${PARTS(f)}`, '', 'motor'));
  for (const f of list('assets/tr/support')) if (/\.glb$/.test(f)) out.push(row('model', `assets/tr/support/${f}`, 'yardımcı parça', '', 'motor'));
  for (const m of maps) {
    // a landmark is one row with all its copies (near, far, phone)
    const at = new Map();
    for (const f of list(`assets/${m}/landmarks`)) if (/\.glb$/.test(f)) { const b = f.replace(/(_lod\d)?(\.phone)?\.glb$/, ''); at.set(b, [...(at.get(b) || []), f.slice(b.length + 1).replace(/\.?glb$/, '') || 'yakın']); }
    for (const [b, parts] of at) out.push(row('model', `assets/${m}/landmarks/${b}.glb`, `${SHIP.test(b) ? 'gemi' : BRIDGE.test(b) ? 'köprü' : 'yapı'}: ${parts.join(', ')}`, '', 'motor'));
    for (const f of list(`assets/${m}/airports`)) if (/\.glb$/.test(f)) out.push(row('model', `assets/${m}/airports/${f}`, 'havalimanı binaları / eşyası', '', 'motor'));
    for (const l of list(`assets/${m}/city`).filter((d) => /^l\d$/.test(d))) out.push(row('model', `assets/${m}/city/${l}/`, 'şehir karoları: delik, havada ya da gömülü bina, geçiş', '', 'motor'));
    if (fs.existsSync(path.join(root, `assets/${m}/city/trees`))) out.push(row('model', `assets/${m}/city/trees/`, 'ağaçlar: yer, yoğunluk, geçiş', '', 'motor'));
    out.push(row('kaplama', `assets/${m}/city/atlas/`, 'şehir cepheleri: boy, sıkıştırma, tekrar', '', 'motor'), row('kaplama', `assets/${m}/terrain/img/`, 'uydu görüntüsü: dikiş, renk, eksik karo', '', 'motor'), row('kaplama', `assets/${m}/terrain/hz/`, 'yükseklik: çatlak, basamak, su kıyısı', '', 'motor'), row('kaplama', `assets/${m}/terrain/night_lights.png`, 'gece yer ışıkları', '', 'motor'));
    for (const d of ['tex', 'shared']) for (const f of list(`assets/${m}/airports/${d}`)) if (/\.(ktx2|jpg|png)$/.test(f)) out.push(row('kaplama', `assets/${m}/airports/${d}/${f}`, 'havalimanı kaplaması', '', 'motor'));
  }
  return out;
}

async function airports(maps) {
  const out = [];
  for (const m of maps) for (const a of json(`data/${m}/runways.json`)?.airports || []) out.push(row('havalimanı', `${m}/${a.icao || a.id}`, 'pist, boya, ışık, bina, çit, gece; kalkış ve iniş; yer ile teker arası', '', 'motor'));
  return out;
}

// Screens and features without a table of their own in the code. The file beside each one keeps the list honest: when it
// goes, the row goes with it.
const FEATURES = [
  ['menü', 'src/ui/menu.js', ['harita seçimi', 'uçak ve boya seçimi', 'başlangıç noktası', 'gece', 'yakıt ve flare', 'dikey telefon', 'yatay telefon', 'dikey tablet', 'klavye ile gezinme', 'geri tuşu']],
  ['başlangıç haritası', 'src/ui/baymap.js', ['seçim, kaydırma, 81 meydan']], ['rota seçici', 'src/ui/route-picker.js', ['rota kurma, silme, bozuk rota']],
  ['yükleme ekranı', 'src/ui/loading.js', ['ilerleme', 'hata ve yeniden dene']],
  ['ayarlar', 'src/ui/panels.js', ['kalite', 'ses', 'uyarılar', 'destek', 'kare sınırı', 'arızalar', 'varsayılana dön', 'eski sürümün kayıtlı ayarı', 'site verisi kapalı']],
  ['duraklat menüsü', 'src/ui/panels.js', ['duraklat, devam, yeniden başlat, ana menü']], ['harita', 'src/ui/map.js', ['aç, kaydır, yakınlaştır, uçarken açık']], ['küçük harita', 'src/ui/minimap.js', ['uçuş boyunca']],
  ['HUD', 'src/ui/hud.js', ['tam, sade, kapalı', 'dar ekran', 'uyarılar']], ['kamera çubuğu', 'src/ui/camera-bar.js', ['yedi kamera']], ['dokunmatik', 'src/ui/touch.js', ['kol, gaz, düğmeler', 'çok parmak', 'eğme ile uçuş', 'yön değişince']],
  ['uygulama içi tarayıcı kapısı', 'src/ui/touch-gate.js', ['uyarı ve bağlantı']], ['eğitim', 'src/ui/tutorial.js', ['savaş uçağı', 'yolcu uçağı', 'helikopter', 'havada başlama', 'son yaklaşma', 'geçme']], ['ipuçları', 'src/ui/hints.js', ['sıra ve tekrar']],
  ['destekli uçuş', 'src/flight/assist.js', ['kalkış', 'seyir', 'iniş', 'kapatma']], ['otopilot', 'src/flight/fixedwing-autopilot.js', ['yön, irtifa, hız', 'rota', 'otomatik iniş', 'bırakma']],
  ['arızalar', 'src/flight/failures.js', ['nadir', 'gerçekçi']], ['iniş puanı', 'src/missions/landing-score.js', ['yumuşak, sert, pist dışı, yan rüzgâr']], ['iniş paneli', 'src/ui/landing.js', ['puan ve paylaşım']],
  ['havada ikmal', 'src/refuel/runtime.js', ['birleşme', 'bağlanma ve aktarma', 'kopma ve çarpma', 'vazgeçme']], ['düello', 'src/duel/runtime.js', ['başla, kazan, kaybet, vazgeç']],
  ['flare', 'src/app/flares.js', ['at, bitir, gece']], ['duman', 'src/app/smoke.js', ['aç, kapat, uzun uçuş']], ['kaza', 'src/app/main.js', ['yere, suya, binaya; yeniden başlat']], ['kayıptan dönüş', 'src/core/gpu-guard.js', ['uçuşta', 'yüklerken', 'menüde', 'arka planda', 'yineleyen']],
  ['paylaşım', 'src/ui/share.js', ['bağlantı ve resim']], ['sıralama', 'src/net/leaderboard.js', ['gönder, listele, çevrimdışı, ad']], ['haftalık meydan okuma', 'src/retention/weekly.js', ['hafta değişimi']], ['seri', 'src/retention/streak.js', ['gün değişimi, saat dilimi']],
  ['yenilikler', 'src/retention/whatsnew.js', ['bir kez göster']], ['ana ekrana ekle', 'src/retention/install.js', ['teklif ve reddetme']], ['meydan okuma bağlantısı', 'src/retention/challenge-link.js', ['geçerli, bozuk, eski bağlantı']],
  ['oyuncu ölçümü', 'src/core/telemetry.js', ['alanlar, gizlilik, sınırlar']], ['ses', 'src/audio/index.js', ['motor, kokpit, uyarı', 'duraklat, arka plan, sessiz']], ['klavye ve oyun kolu', 'src/flight/input.js', ['bütün tuşlar', 'oyun kolu tak, çıkar', 'aynı anda çok tuş']],
  ['ada sürümü', 'src/ada/main.js', ['açılış ve uçuş']],
];
async function features(maps) {
  const out = [];
  for (const [ad, file, cases] of FEATURES) if (fs.existsSync(path.join(root, file))) for (const s of cases) out.push(row('özellik', ad, s, '', 'yonetici', file));
  const { AIRCRAFT } = await load('src/aircraft/registry.js'), { CAMERA_ORDER, CAMERA_NAMES } = await load('src/ui/camera-modes.js'), { CLOUD_KINDS } = await load('src/flight/weather.js');
  for (const a of AIRCRAFT) {
    out.push(row('uçak', a.id, 'göstergeler: değer, birim, gece', '', 'motor'), row('uçak', a.id, 'iniş takımı, flap, kanopi hareketi; dıştan 8 yön; en geniş kokpit açısı', '', 'motor'), row('uçak', a.id, 'uçuş modeli yayımlanmış sayılara göre; JS ve WASM aynı', '', 'kod'), row('uçak', a.id, 'sesler', '', 'yonetici'));
    for (const l of Object.keys(json(`assets/aircraft/${a.id}/liveries.json`) || {})) out.push(row('uçak', a.id, `boya ${l}: menü resmi, uçuş, uzak kopya, telefon`, '', 'motor'));
  }
  for (const c of CAMERA_ORDER) out.push(row('özellik', 'kamera', CAMERA_NAMES[c], '', 'yonetici'));
  for (const w of ['açık', ...CLOUD_KINDS]) out.push(row('özellik', 'hava', w, '', 'yonetici'));
  const mis = { sf: (await load('src/missions/catalog.js')).MISSIONS, ist: (await load('src/missions/ist/catalog.js')).ALL_MISSIONS }, cha = { sf: (await load('src/missions/challenges.js')).CHALLENGES, ist: (await load('src/missions/ist/challenges.js')).CHALLENGES };
  const { landingChallenges } = await load('src/missions/landing-challenges.js');
  for (const m of maps) {
    for (const x of mis[m] || []) out.push(row('görev', `${m}/${x.id}`, 'başla, başar, başarısız ol, vazgeç', '', 'yonetici', x.title || ''));
    for (const x of [...(cha[m] || []), ...(m === 'tr' ? [] : landingChallenges(m))]) out.push(row('meydan okuma', `${m}/${x.id}`, 'başla, başar, başarısız ol, vazgeç, puan sınırı', '', 'yonetici', x.title || ''));
  }
  return out;
}

// ---- the test matrix ----
const DESK = ['1080p', '1440p', '4K'], PHONE = ['telefon dikey', 'telefon yatay'], TAB = ['tablet dikey', 'tablet yatay'];
export const MACHINES = {
  'Windows RTX 3060 · Chrome': [DESK, [60, 120, 144]], 'Windows RTX 3060 · Edge': [DESK, [60, 120, 144]], 'Windows AMD tümleşik · Chrome': [DESK, [60, 120, 144]], 'Windows AMD tümleşik · Edge': [DESK, [60, 120, 144]],
  'Mac mini M4 · Chrome': [DESK, [60, 120]], 'Mac mini M4 · Safari motoru': [DESK, [60]],
  'iPad A16 (simülatör)': [TAB, [60]], 'iPad mini (simülatör)': [TAB, [60]], 'iPad Air 11 (simülatör)': [TAB, [60]], 'iPad Air 13 (simülatör)': [TAB, [60]], 'iPad Pro 11 (simülatör)': [TAB, [60, 120]], 'iPad Pro 13 (simülatör)': [TAB, [60, 120]],
  'iPhone küçük ekran (simülatör)': [PHONE, [60]], 'iPhone büyük ekran (simülatör)': [PHONE, [60, 120]], 'Android profili 4× yavaş': [[...PHONE, ...TAB], [60, 120]], 'Android profili 6× yavaş': [[...PHONE, ...TAB], [60]],
};
const GROUPS = ['Windows RTX 3060', 'Windows AMD tümleşik', 'Mac mini · Chrome', 'Mac mini · Safari motoru', 'iPad simülatörü', 'iPhone simülatörü', 'Android profili'];
const SCENARIOS = ['soğuk açılış', 'sıcak açılış', 'yavaş ağ: 3G', 'yavaş ağ: 4G', 'bağlantı kopar ve geri gelir', 'engellenen dosya', 'dolu önbellek', 'site verisi kapalı',
  'kalkış ve tırmanış', 'alçak şehir uçuşu', 'köprü altı', 'iniş', 'pas geçme', 'stall', 'taklalı düşüş', 'suya iniş', 'yakıt bitmesi', 'otopilot ve otomatik iniş', 'havada ikmal', 'düello', 'flare ve duman',
  'kamera değiştirme', 'harita açık uçma', 'duraklat ve devam', 'sekme değiştir', 'arkaya al', 'kilitle', 'pencere boyutu değiştir', 'ekranı döndür', 'tam ekran', 'ikinci ekran', 'güç tasarrufu',
  'uçuş → menü → uçuş, 10 kez', '60 dakikalık uçuş', 'grafik bağlamı kaybı: menüde', 'grafik bağlamı kaybı: yüklerken', 'grafik bağlamı kaybı: uçuşta', 'grafik bağlamı kaybı: arka planda',
  'klavye', 'fare', 'oyun kolu', 'dokunmatik', 'aynı anda çok tuş', 'iki sekmede oyun', 'eski sürümün kayıtlı ayarlarıyla açılış', 'farklı dil', 'farklı saat dilimi', 'büyük yazı', 'azaltılmış hareket', 'rastgele pilot, uzun koşu'];
const TOUCH = /iPad|iPhone|Android/, NOT_THERE = [[/dokunmatik|ekranı döndür|kilitle/, (g) => !TOUCH.test(g)], [/pencere boyutu|ikinci ekran|^fare$/, (g) => TOUCH.test(g) && !/iPad/.test(g)]];
async function matrix(maps) {
  const { AIRCRAFT } = await load('src/aircraft/registry.js'), { QUALITY_ORDER, QUALITY } = await load('src/core/quality.js'), out = [];
  const dims = { makine: Object.keys(MACHINES), 'uçak': AIRCRAFT.map((a) => a.id), boyut: [...DESK, ...PHONE, ...TAB], hava: ['açık', 'parçalı', 'kapalı', 'yağmur', 'fırtına'], kalite: QUALITY_ORDER.map((q) => QUALITY[q].label), harita: maps, kamera: ['kokpit', 'dış', 'kule'], zaman: ['gündüz', 'gece', 'alacakaranlık'], Hz: [60, 120, 144] };
  const ok = (r) => { const m = r.makine && MACHINES[r.makine]; return !(m && r.boyut && !m[0].includes(r.boyut)) && !(m && r.Hz && !m[1].includes(r.Hz)) && !(r.Hz === 144 && r.boyut && !DESK.includes(r.boyut)); };
  pairs(dims, ok, 23).forEach((r, i) => { const { makine, ...rest } = r; out.push(row('matris: ikili', `ikili-${String(i + 1).padStart(3, '0')}`, Object.entries(rest).map(([k, v]) => (k === 'Hz' ? `${v} Hz` : v)).join(' · '), makine, 'yonetici')); });
  const top = (() => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(CSV), 'en-cok-30.json'), 'utf8')); } catch { return []; } })();
  top.forEach((t, i) => out.push(row('matris: en çok oynanan', `oynanan-${String(i + 1).padStart(2, '0')}`, t.senaryo, t.makine, 'yonetici', t.not || '')));
  for (let i = 1; i <= 10; i++) out.push(row('matris: en ağır', `ağır-${String(i).padStart(2, '0')}`, 'en ağır birleşim, uzun uçuş (ikili tablonun sonucundan seçilir)', '', 'yonetici'));
  for (const s of SCENARIOS) for (const g of GROUPS) if (!NOT_THERE.some(([re, no]) => re.test(s) && no(g))) out.push(row('matris: senaryo', s, 'baştan sona', g, 'yonetici'));
  for (const [m, why] of [['Firefox', 'kurulum bekliyor'], ['Android emülatörü', 'kurulum bekliyor'], ['Intel ekran kartı', 'makine yok, kayıtlardan izlenir']]) out.push({ ...row('matris: makine', m, 'açılış, uçuş, bağlam kaybı', m, 'yonetici'), durum: `denenemez (${why})` });
  return out;
}

export async function produce() {
  const maps = list('data').filter((m) => fs.existsSync(path.join(root, 'data', m, 'region.json')));
  return [...code(), ...models(maps), ...await airports(maps), ...await features(maps), ...await matrix(maps)];
}

// ---- the file ----
const CSV = process.env.KAPSAM_CSV || path.join(os.homedir(), 'isler', 'ortak', 'KAPSAM.csv');
const read = () => { try { return fromCSV(fs.readFileSync(CSV, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };
async function change(fn) {
  const lock = CSV + '.kilit';
  for (let n = 0; ; n++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 60000) { fs.rmdirSync(lock); continue; } } catch { /* the other one just let go */ }
      if (n > 300) throw new Error(`${lock}: kilit açılmadı`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  try { const rows = await fn(read()); const tmp = `${CSV}.${process.pid}`; fs.writeFileSync(tmp, toCSV(rows)); fs.renameSync(tmp, CSV); return rows; } finally { try { fs.rmdirSync(lock); } catch { /* */ } }
}
const like = (pat) => { const re = new RegExp('^' + String(pat).split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$'); return (v) => re.test(v); };
export const match = (rows, q) => { const fs_ = Object.entries(q).filter(([k, v]) => v !== undefined && ['alan', 'ad', 'senaryo', 'makine', 'sahip', 'durum'].includes(k)).map(([k, v]) => [k, like(k === 'durum' ? stateOf(v) || v : v)]); return rows.filter((r) => fs_.every(([k, f]) => f(r[k]))); };
export function counts(rows) {
  const n = { toplam: rows.length, bakıldı: 0, temiz: 0, sorun: 0, düzeltildi: 0, denenemez: 0 };
  for (const r of rows) { if (r.durum === CLEAN) n.temiz++; else if (r.durum === BAD) n.sorun++; else if (r.durum === FIXED) n.düzeltildi++; else if (r.durum.startsWith('denenemez')) n.denenemez++; }
  n.bakıldı = n.temiz + n.sorun + n.düzeltildi;
  return n;
}
/** Applies one { alan, ad, senaryo?, makine?, durum, kanit, not? } to the rows; → how many it changed. */
export function apply(rows, q, stamp) {
  const durum = stateOf(q.durum), kanit = q.kanit ?? q['kanıt'];
  if (!durum) throw new Error(`durum bilinmiyor: ${q.durum}`);
  if (!q.alan || !q.ad) throw new Error('alan ve ad gerekli');
  if (durum !== NEW && !durum.startsWith('denenemez') && !kanit) throw new Error(`"${durum}" için kanıt gerekli: ${q.ad}`);
  const { alan, ad, senaryo, makine } = q, hit = match(rows, { alan, ad, senaryo, makine });
  for (const r of hit) { Object.assign(r, { durum, tarih: stamp.tarih, commit: q.commit || stamp.commit, 'kanıt': kanit || '' }); if (q.not !== undefined) r.not = [r.not.match(/^\d+ satır/)?.[0], q.not].filter(Boolean).join('; '); }
  return hit.length;
}

async function main() {
  const [cmd = 'say', ...rest] = process.argv.slice(2), o = {};
  for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) o[rest[i].slice(2)] = rest[++i];
  const line = (n) => `toplam ${n.toplam} / bakıldı ${n.bakıldı} (temiz ${n.temiz}) / sorun ${n.sorun} / düzeltildi ${n.düzeltildi} / denenemez ${n.denenemez}`;
  const say = (rows) => { console.log(line(counts(rows))); for (const a of new Set(rows.map((r) => r.alan))) console.log(`  ${a}: ${line(counts(rows.filter((r) => r.alan === a)))}`); };
  const stamp = () => ({ tarih: new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Istanbul' }).slice(0, 16), commit: head() });
  if (cmd === 'uret') { const fresh = await produce(); say(await change((old) => merge(fresh, old))); console.log(CSV); }
  else if (cmd === 'say') say(match(read(), o));
  else if (cmd === 'liste') for (const r of match(read(), o)) console.log(COLUMNS.map((c) => r[c]).join(' | '));
  else if (cmd === 'yaz') {
    const qs = o.toplu ? fs.readFileSync(o.toplu, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [o], s = stamp();
    await change((rows) => { for (const q of qs) { const n = apply(rows, q, s); if (!n) console.log(`eşleşen satır yok: ${q.alan} ${q.ad}`); else if (!o.toplu) console.log(`${n} satır`); } return rows; });
    say(read());
  } else if (cmd === 'ekle') {
    if (!o.alan || !o.ad) throw new Error('--alan ve --ad gerekli');
    await change((rows) => { const r = row(o.alan, o.ad, o.senaryo, o.makine, o.sahip, `${o.not || ''} [elle]`.trim()); return rows.some((x) => keyOf(x) === keyOf(r)) ? rows : [...rows, r]; });
  } else if (cmd === 'eski') {
    const by = new Map();
    for (const r of read()) if (r.alan === 'kod' && r.commit && (r.durum === CLEAN || r.durum === FIXED)) by.set(r.commit, [...(by.get(r.commit) || []), r.ad]);
    for (const [c, files] of by) { let ch; try { ch = git('diff', '--name-only', c, 'HEAD', '--', ...files); } catch { console.log(`${c}: kayıt bu depoda yok`); continue; } for (const f of ch.split('\n').filter(Boolean)) console.log(`${f}  (${c} sonrası değişti)`); }
  } else throw new Error(`komut bilinmiyor: ${cmd}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });

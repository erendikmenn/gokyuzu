// What the online rooms measured (infra/online/metrics.mjs), as a page that stands on its own: every player's line, how late the
// others were drawn there, how smooth it ran, and how the server did.
//
//   node tools/online/report.mjs <dir of the log> [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out <file.html>] [--text]
//
// It holds names: for the owner only, not to be published.
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { at, readLines } from '../../infra/online/metrics.mjs';

const most = (list) => list.reduce((a, b) => (a === null || b > a ? b : a), null), sum = (list) => list.reduce((a, b) => a + b, 0);
const LOST = { 1000: 'çıktı', 1001: 'sayfa kapandı', 1005: 'çıktı', 1006: 'hat koptu', 1008: 'sınır aşımı', 1009: 'büyük mesaj', 1011: 'sunucu hatası', 1012: 'sunucu kapandı', 4001: 'başka sekme', 4002: 'odadan çıkarıldı', 4003: 'uzun süre kıpırdamadı' };

/** One row for each line a player had, one for each ten seconds of the server. */
export function digest(lines) {
  const sessions = new Map(), server = lines.filter((l) => l.type === 'server'), refused = lines.filter((l) => l.type === 'refused'), full = lines.filter((l) => l.type === 'full').map((l) => l.at);
  for (const l of lines) {
    if (l.type === 'enter') { const s = sessions.get(l.session); if (!s) sessions.set(l.session, { ...l, from: l.at, line: [], report: [], closed: null }); continue; }
    const s = sessions.get(l.session); if (!s) continue;
    if (l.type === 'line' || l.type === 'report') s[l.type].push(l); else if (l.type === 'closed') s.closed = l;
  }
  const entered = new Map();
  const rows = [...sessions.values()].map((s) => {
    const line = (k) => s.line.map((l) => l[k]).filter(Number.isFinite), page = (k) => s.report.map((l) => l[k]).filter(Number.isFinite);
    const share = (k) => { const l = s.report.filter((r) => Number.isFinite(r[k])), all = sum(l.map((r) => r.secs || 10)); return all ? Math.round(sum(l.map((r) => r[k] * (r.secs || 10))) / all) : null; };      // (a long time at the back is one report)
    const again = entered.get(s.player) || 0; entered.set(s.player, again + 1);
    return {
      at: s.from, room: s.room, name: s.name, again, city: s.city, country: s.country, net: s.net, browser: s.browser, system: s.system, aircraft: s.aircraft, map: s.map, secs: s.closed?.secs ?? null,
      rttMin: line('rtt').length ? line('rtt').reduce((a, b) => Math.min(a, b)) : null, rtt50: at(line('rtt50'), 0.5), rtt95: at(line('rtt95'), 0.95), rttMax: most(line('rttMax')), jitter: at(line('jitter'), 0.5),
      behind50: at(page('behind50'), 0.5), behind95: at(page('behind95'), 0.95), off50: at(page('off50'), 0.5), off95: at(page('off95'), 0.95), uneven: at(page('uneven95'), 0.95), missing: at(page('missing'), 0.5), weak: sum(page('weak')), lost: sum(page('lost')), cuts: sum(page('cuts')),
      fps: at(page('fps'), 0.5), frame95: at(page('frame95'), 0.95), frameMax: most(page('frameMax')), slow: sum(page('slow')), hidden: share('hidden'), paced: share('paced'),
      outMB: Math.round(sum(line('outKB')) / 100) / 10, end: s.closed ? LOST[s.closed.code] || String(s.closed.code) : 'sürüyor',
    };
  });
  return { rows, server, refused, full };
}

const COLS = [['at', 'Zaman (UTC)'], ['room', 'Oda'], ['name', 'Oyuncu'], ['again', 'Geri dönüş'], ['city', 'Şehir'], ['net', 'Sağlayıcı'], ['system', 'Cihaz'], ['browser', 'Tarayıcı'], ['aircraft', 'Uçak'], ['secs', 'Süre, sn'],
  ['rttMin', 'Ping en iyi'], ['rtt50', 'Ping orta'], ['rtt95', 'Ping %95'], ['rttMax', 'Ping en kötü'], ['jitter', 'Dalgalanma'], ['behind50', 'Geriden orta'], ['behind95', 'Geriden %95'], ['off50', 'Düzeltme orta, m'], ['off95', 'Düzeltme %95, m'], ['uneven', 'Geciken konum'], ['missing', 'Eksik %'], ['weak', 'Dondu'], ['lost', 'Kayboldu'], ['cuts', 'Koptu'],
  ['fps', 'FPS'], ['frame95', 'Kare %95'], ['frameMax', 'En uzun kare'], ['slow', '50 ms üstü kare'], ['hidden', 'Sekme arkada %'], ['paced', 'Bilerek yavaş %'], ['outMB', 'İnen, MB'], ['end', 'Bitiş']];
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const show = (k, v) => (k === 'at' ? String(v).slice(0, 19).replace('T', ' ') : v ?? '');

const cutAt = (full) => full.map((t) => `Kayıt ${show('at', t)} (UTC) saatinde doldu, o günün devamı yazılmadı.`);

export function page({ rows, server, refused, full = [] }, title) {
  const num = (k) => server.map((l) => l[k]).filter(Number.isFinite), cell = (k, v) => `<td${typeof v === 'number' ? ' class="n"' : ''}>${esc(show(k, v))}</td>`;
  const facts = [['Giriş', rows.length], ['Oyuncu', new Set(rows.map((r) => r.name)).size], ['Oda', new Set(rows.map((r) => r.room)).size], ['Ping, orta', at(rows.map((r) => r.rtt50).filter(Number.isFinite), 0.5)], ['Geriden, orta', at(rows.map((r) => r.behind50).filter(Number.isFinite), 0.5)], ['Aynı anda en çok bağlantı', most(num('connections'))], ['İşlemci %95', at(num('cpu'), 0.95)], ['Bellek, MB', most(num('memMB'))], ['Adım %95, ms', at(num('step95'), 0.95)], ['En uzun adım, ms', most(num('stepMax'))], ['Giden, MB', Math.round(sum(num('outKB')) / 1000)], ['Geri çevrilen', refused.length]];
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#16202b;background:#fff}h1{font-size:22px}dl{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}dl div{border:1px solid #d5dde5;border-radius:8px;padding:8px 10px}dt{color:#556472;font-size:12px}dd{margin:0;font-size:20px;font-weight:650}
.w{overflow-x:auto}table{border-collapse:collapse;white-space:nowrap}th,td{padding:5px 9px;border-bottom:1px solid #e3e9ef;text-align:left}th{position:sticky;top:0;background:#f3f6f9;font-size:12px}.n{text-align:right;font-variant-numeric:tabular-nums}
</style><h1>${esc(title)}</h1><p>Süreler ms. “Geriden”: öbür uçakların ne kadar geç çizildiğinin tahmini, hattın iki yönü eşit sayılır, eksi değer önde çizildi demektir. “Düzeltme”: gelen her konumun ekrandaki uçağı kaç metre düzelttiği, ölçülen değerdir. Şehirler: <a href="https://db-ip.com">DB-IP</a>.</p>${cutAt(full).map((t) => `<p><b>${esc(t)}</b></p>`).join('')}<dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v ?? '–')}</dd></div>`).join('')}</dl><h2>Bağlantılar</h2><div class="w"><table><tr>${COLS.map(([, t]) => `<th>${t}</th>`).join('')}</tr>${rows.map((r) => `<tr>${COLS.map(([k]) => cell(k, r[k])).join('')}</tr>`).join('')}</table></div>
<h2>Sunucu</h2><div class="w"><table><tr>${['Zaman (UTC)', 'Oda', 'Bağlantı', 'İşlemci %', 'Bellek, MB', 'Adım %95', 'En uzun adım', 'En uzun bekleme', 'Gelen, KB', 'Giden, KB'].map((t) => `<th>${t}</th>`).join('')}</tr>${server.slice(-720).map((l) => `<tr>${['at', 'rooms', 'connections', 'cpu', 'memMB', 'step95', 'stepMax', 'loopMax', 'inKB', 'outKB'].map((k) => cell(k, l[k])).join('')}</tr>`).join('')}</table></div></html>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), value = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, dir = args[0];
  if (!dir || dir.startsWith('--')) { console.error('node tools/online/report.mjs <dir of the log> [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out <file.html>] [--text]'); process.exit(2); }
  const days = readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f) && f.slice(0, 10) >= value('from', '0') && f.slice(0, 10) <= value('to', '9')).sort();
  const d = digest(days.flatMap((f) => readLines(join(dir, f))));
  if (args.includes('--text')) console.table(d.rows.map(({ name, city, net, system, secs, rttMin, rtt50, rtt95, jitter, behind50, behind95, fps, frameMax, cuts, end }) => ({ name, city, net, system, secs, rttMin, rtt50, rtt95, jitter, behind50, behind95, fps, frameMax, cuts, end })));
  for (const t of cutAt(d.full)) console.log(t);
  const out = value('out'); if (out) { writeFileSync(out, page(d, `Online ölçümler, ${days[0]?.slice(0, 10) ?? '-'} – ${days.at(-1)?.slice(0, 10) ?? '-'}`), { mode: 0o600 }); console.log(out); }
}

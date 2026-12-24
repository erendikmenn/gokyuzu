// The runs of fly.mjs in a folder as one table (Markdown).   node tools/missions/table.mjs <dir>
import fs from 'node:fs';
import path from 'node:path';
const spoilt = (r) => (r.errors?.length || Object.keys(r.over || {}).length ? 'KUSURLU: ' : '');   // (flown to the end, but not a success)
export function table(dir) {
  const by = new Map();
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) { let r; try { r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; } if (!r.id || !r.skill || r.scene) continue; if (!by.has(r.id)) by.set(r.id, {}); by.get(r.id)[r.skill] = r; }
  const cell = (r) => (!r ? '—' : r.error ? 'HATA' : r.gaveUp ? 'takıldı' : r.tribute ? `${spoilt(r)}tamam ${Math.round(r.last.t)} sn` : r.result?.ok ? `${spoilt(r)}${r.result.stars}★ ${r.result.score}, ${Math.round(r.result.time)} sn` : `başarısız: ${r.result?.reason || '?'} (${Math.round(r.result?.time || 0)} sn)`);
  const idle = [...by.values()].some((r) => r.idle);      // (the pilot that presses "Başla" and then touches nothing)
  const out = [`| Görev | İyi pilot | Acemi pilot |${idle ? ' Hiç dokunmayan |' : ''} Çizim farkı (ms) | Görev CPU ort./en çok (ms) | Kare CPU p99/en çok | >50 ms | Derleme | Konsol hatası | Ekranı örten | İnmeyen dosya |`, `|${'---|'.repeat(idle ? 12 : 11)}`];
  for (const [id, { good, clumsy, idle: still }] of by) { const r = good || clumsy || still, all = [good, clumsy, still].filter(Boolean), c = r.cost?.filter(Boolean) || []; out.push(`| ${id} | ${cell(good)} | ${cell(clumsy)} |${idle ? ` ${cell(still)} |` : ''} ${c.length ? Math.max(...c.map((x) => x.with - x.without)).toFixed(2) : '—'} | ${r.mission ? `${r.mission.cpu} / ${r.mission.max}` : '—'} | ${r.frames ? `${r.frames.cpu.p99} / ${r.frames.cpu.max}` : '—'} | ${r.frames?.over50 ?? '—'} | ${r.frames?.links ?? '—'} | ${all.reduce((s, x) => s + (x.errors?.length || 0), 0)} | ${[...new Set(all.flatMap((x) => Object.keys(x.over || {})))].join(', ') || '—'} | ${all.reduce((s, x) => s + (x.http?.length || 0), 0)} |`); }
  return `${out.join('\n')}\n`;
}
if (process.argv[1]?.endsWith('table.mjs')) console.log(table(process.argv[2]));

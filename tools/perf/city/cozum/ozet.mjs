// ozet.mjs <results folder> <machine>: one line per measured slice of every job (sonuc/<version>/<job>/survey.jsonl), for the record after the raw
// results are deleted. Numbers only: no pictures, no frame lists.
import fs from 'node:fs'; import path from 'node:path';
const [root, machine] = process.argv.slice(2), num = (v) => typeof v === 'number' ? +v.toFixed(2) : undefined;
for (const v of fs.readdirSync(root).sort()) { const dir = path.join(root, v); if (!fs.statSync(dir).isDirectory()) continue;
  for (const job of fs.readdirSync(dir).sort()) { const d = path.join(dir, job); let j = {}; try { j = JSON.parse(fs.readFileSync(path.join(d, 'job.json'), 'utf8')); } catch { /* older */ }
    const J = j.job || j; let lines = []; try { lines = fs.readFileSync(path.join(d, 'survey.jsonl'), 'utf8').split('\n').filter(Boolean); } catch { /* another kind */ }
    console.log(JSON.stringify({ machine, version: v, job, card: J.card, quality: J.quality, reps: J.reps, versions: j.versions && Object.fromEntries(Object.entries(j.versions).map(([k, x]) => [k, x.commit || x])), stages: J.stages, runs: j.runs, slices: lines.length, files: lines.length ? undefined : fs.readdirSync(d).slice(0, 20) }));
    for (const l of lines) { let r; try { r = JSON.parse(l); } catch { continue; } const p = r.play || {}, n = r.note || {}, s = n.stats || {};
      console.log(JSON.stringify({ job, v, key: r.key, at: r.at, failed: r.failed, fps: num(p.fps), low1: num(p.low1), p99: num(p.p99), max: num(p.max), over33: p.over33, over50: p.over50, over100: p.over100, cpu: num(p.cpu), gpu: num(r.gpuMs?.ms), burst: num(r.burst?.ms), draws: num(p.draws), tris: num(p.tris), links: p.links, loadMs: num(r.loadMs), readyMs: num(r.load?.readyMs), compileMs: num(n.prewarm?.compileMs), buildings: s.buildings ?? r.facts?.buildings, cls: n.cls })); } } }

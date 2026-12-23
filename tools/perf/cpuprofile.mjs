#!/usr/bin/env node
// Where the main thread's time goes: self time per function and per file of a .cpuprofile (survey.mjs `profile`, or DevTools), with the
// names of the source through the build's maps (dist/js/*.map).
//   node tools/perf/cpuprofile.mjs <file.cpuprofile> [--dist dist] [--top 40] [--frames <n>: ms per frame instead of percent] [--under <function>: only below it]
import fs from 'node:fs';
import path from 'node:path';
import { SourceMap } from 'node:module';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const P = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), dist = arg('--dist', 'dist'), top = +arg('--top', 40), frames = +arg('--frames', 0), under = arg('--under');
const maps = new Map(), lines = new Map();
const mapOf = (url) => { const f = path.join(dist, 'js', path.basename(url.split('?')[0])); if (!maps.has(url)) maps.set(url, fs.existsSync(`${f}.map`) ? { map: new SourceMap(JSON.parse(fs.readFileSync(`${f}.map`, 'utf8'))), raw: JSON.parse(fs.readFileSync(`${f}.map`, 'utf8')) } : null); return maps.get(url); };
const srcLine = (m, file, n) => { const k = file; if (!lines.has(k)) { const i = m.raw.sources.indexOf(file); lines.set(k, i < 0 || !m.raw.sourcesContent ? [] : m.raw.sourcesContent[i].split('\n')); } return lines.get(k)[n] || ''; };
function name(cf) {   // -> [function, file:line]
  if (!cf.url) return [cf.functionName || '(anonymous)', ''];
  const m = mapOf(cf.url), e = m && m.map.findEntry(cf.lineNumber, cf.columnNumber); if (!e || e.originalSource === undefined) return [cf.functionName || '(anonymous)', path.basename(cf.url)];
  const file = e.originalSource.replace(/^(\.\.\/)+/, ''), text = srcLine(m, e.originalSource, e.originalLine).slice(Math.max(0, e.originalColumn - 40), e.originalColumn + 60).trim();
  const f = e.name || (/(?:function\s+|^|\.|\s)([\w$]+)\s*(?:=\s*(?:async\s*)?(?:function|\()|\()/.exec(srcLine(m, e.originalSource, e.originalLine)) || [])[1] || cf.functionName || text; return [f, `${file.replace(/^.*node_modules\//, '')}:${e.originalLine + 1}`];
}
const byId = new Map(P.nodes.map((n) => [n.id, n])), self = new Map(), dt = P.timeDeltas; P.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + dt[i] / 1000));
const parent = new Map(); for (const n of P.nodes) for (const c of n.children || []) parent.set(c, n.id);
const named = new Map(P.nodes.map((n) => [n.id, name(n.callFrame)])), within = (id) => { if (!under) return true; for (let i = id; i; i = parent.get(i)) if (named.get(i)[0] === under) return true; return false; };
const F = new Map(), D = new Map(), T = new Map(); let all = 0, busy = 0;
for (const [id, ms] of self) {
  all += ms; const [f, at] = named.get(id); if (/^\((idle|program)\)$/.test(f) || !within(id)) continue; busy += ms;
  F.set(`${f}  ${at}`, (F.get(`${f}  ${at}`) || 0) + ms); D.set(at.replace(/:\d+$/, '') || f, (D.get(at.replace(/:\d+$/, '') || f) || 0) + ms);
  const seen = new Set(); for (let i = id; i; i = parent.get(i)) { const k = named.get(i).join('  '); if (!seen.has(k)) { seen.add(k); T.set(k, (T.get(k) || 0) + ms); } }
}
const unit = (ms) => (frames ? (ms / frames).toFixed(3) + ' ms' : (100 * ms / busy).toFixed(1) + ' %'), show = (M, n, t) => { console.log(`\n${t}`); for (const [k, v] of [...M].sort((a, b) => b[1] - a[1]).slice(0, n)) console.log(unit(v).padStart(9), k); };
console.log(`${path.basename(process.argv[2])}: ${(all / 1000).toFixed(1)} s, main thread busy ${(100 * busy / all).toFixed(0)} %${frames ? `, ${(busy / frames).toFixed(2)} ms per frame` : ''}`);
show(F, top, 'self time by function'); show(D, Math.min(top, 25), 'self time by file'); show(T, top, 'total time (with what it calls)');

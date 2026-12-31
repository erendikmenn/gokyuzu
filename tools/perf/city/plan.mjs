#!/usr/bin/env node
// plan.mjs <branch version> <cities.json> <win | mini> [--main <version>] [--stage <data folder>] [--out <dir>]: the jobs of one city branch, in the order they are to run (what decides about a merge
// first: the survey against main). cities.json: [ { id, from: ICAO of the start, lat, lon, hdg } ]. queue.sh hands them out.
import fs from 'node:fs';
import path from 'node:path';
const [B, file, where] = process.argv.slice(2), i = process.argv.indexOf('--out'), opt = (n, d) => { const k = process.argv.indexOf(n); return k > 0 ? process.argv[k + 1] : d; }, dir = i > 0 ? process.argv[i + 1] : path.join(process.env.KUYRUK || path.join(process.env.HOME, 'isler/sehir-kuyrugu'), 'is', where);
// ("compare": a city of another branch, only in the survey: does shared code change it?)
const every = JSON.parse(fs.readFileSync(file, 'utf8')), cities = every.filter((c) => !c.compare), jobs = [], versions = { A: opt('--main', 'main'), B }; fs.mkdirSync(dir, { recursive: true });
if (!/^(win|mini)$/.test(where) || !every.every((c) => /^[a-z-]+$/.test(c.id) && /^[A-Z]{4}$/.test(c.from) && Number.isFinite(c.lat) && Number.isFinite(c.lon))) throw new Error('plan.mjs <version> <cities.json> <win|mini>');
const add = (kind, list, o) => jobs.push({ kind, versions, cities: list, ...(kind === 'survey' && !o.phone ? { pin: 1 } : {}), ...(opt('--stage') ? { stages: { A: opt('--stage'), B: opt('--stage') } } : {}), ...o });
// Windows: the AMD card inside the processor with "low" and "medium", the NVIDIA one with "high". Mac mini: "high".
const cards = where === 'win' ? [['low', 'low'], ['low', 'medium'], ['high', 'high']] : [['', 'high']], [card, quality] = where === 'win' ? cards[1] : cards[0];
for (const [card, quality] of [...cards].reverse()) add('survey', quality === 'low' ? cities : every, { card, quality, reps: quality === 'low' ? 1 : 2 });
for (const c of cities) add('scenarios', [c], { card, quality });
for (const k of where === 'win' ? ['low', 'high'] : ['']) add('crossings', cities, { card: k, quality: 'high' });
if (where === 'win') { add('survey', cities, { card: 'low', quality: 'phone', phone: true, reps: 1 }); add('refshots', cities, { card: 'low', quality: 'high' }); add('matrix', cities, { card: 'low', quality: 'phone' }); }
for (const c of cities) for (const v of [versions, { B: versions.A }]) add('stutter', [c], { card, quality, versions: v });
for (const c of cities) add('soak', [c], { card, quality, minutes: 10 });
cities.forEach((c, n) => add('pilot', [c], { card, quality, minutes: 15, seed: 3100 + n }));
jobs.forEach((j, n) => { j.name = [String(n + 1).padStart(2, '0'), where, j.kind, ...(j.cities.length === 1 ? [j.cities[0].id] : []), ...(['survey', 'crossings'].includes(j.kind) && j.card ? [j.card === 'low' ? 'amd' : 'nvidia'] : []), j.quality, ...(j.versions.B === B ? [] : ['main'])].join('-');
  fs.writeFileSync(path.join(dir, `${B}--${j.name}.json`), JSON.stringify(j, null, 1)); console.log(j.name); });
